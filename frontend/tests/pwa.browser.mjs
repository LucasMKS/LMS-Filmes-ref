import { webSession } from './session.mjs';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { preview } from 'vite';

const { chromium, expect } = createRequire(import.meta.url)('@playwright/test');
const origin = 'http://127.0.0.1:4193';
const csp = readFileSync('nginx.conf','utf8').match(/add_header Content-Security-Policy "([^"]+)"/)?.[1];
assert.ok(csp?.includes("default-src 'self'"));
const sw=readFileSync('dist/sw.js','utf8');
const release=sw.match(/prefix \+ '([0-9a-f]{16})'/)?.[1];
assert.ok(release);
let revision=release;
const server = await preview({
  configFile:false,
  preview:{host:'127.0.0.1',port:4193,strictPort:true,headers:{'Content-Security-Policy':csp}},
  plugins:[{name:'api-local', configurePreviewServer({middlewares}){
    middlewares.use('/sw.js',(_req,res)=>{
      res.setHeader('Content-Type','application/javascript');
      res.setHeader('Cache-Control','no-cache');
      res.end(sw.replace(release,revision));
    });
    middlewares.use('/api', (req,res)=>{
      res.setHeader('Content-Type','application/json');
      if(req.url.startsWith('/private')) res.statusCode=401;
      const data=req.url==='/rate/preferences'?{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}:
        req.url.includes('/popular')?{total_pages:1,results:[]}:req.url.includes('recommendations')?
        {items:[],references:[],popular:true,partial:false,nextPage:null,settings:{genres:{},feedback:[]}}:[];
      res.end(JSON.stringify(data));
    });
  }}]
});
let context;
mkdirSync('test-results',{recursive:true});
try {
  // Um perfil temporário evita a restrição de instalação das janelas anônimas.
  context=await chromium.launchPersistentContext('',{
    channel:process.env.BROWSER_CHANNEL||'chrome',locale:'pt-BR',serviceWorkers:'allow'
  });
  const errors=[];
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console', m=>{if(m.type()==='error' && /content security policy/i.test(m.text()))errors.push(m.text());});
  // Nunca abrir uma solicitação de instalação real na máquina de teste.
  await page.addInitScript(()=>{
    window.addEventListener('beforeinstallprompt',event=>{
      if(event.isTrusted){ event.preventDefault(); event.stopImmediatePropagation(); }
    },true);
  });
  await page.goto(origin+'/offline.html');
  await page.evaluate(()=>Promise.all([caches.open('lms-filmes-offline-antigo'),caches.open('outra-aplicacao')]));
  await page.goto(origin+'/login');
  await page.waitForFunction(()=>navigator.serviceWorker?.controller);
  const worker=await page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.ready;
    return {active:reg.active.scriptURL,scope:reg.scope,cache:reg.updateViaCache};
  });
  assert.deepEqual(worker,{active:origin+'/sw.js',scope:origin+'/',cache:'none'});
  const checkCache=async()=>{
    const files=await page.evaluate(async()=>{
      const keys=await caches.keys();
      const files=await Promise.all(keys.map(async k=>(await (await caches.open(k)).keys()).map(r=>r.url)));
      return [keys.sort(),files.flat().sort()];
    });
    assert.deepEqual(files,[['lms-filmes-offline-'+revision,'outra-aplicacao'],[origin+'/offline.html',origin+'/offline.js']]);
  };
  await checkCache();
  const devtools=await context.newCDPSession(page);
  const manifest=await devtools.send('Page.getAppManifest');
  assert.equal(manifest.url,origin+'/app.webmanifest');
  assert.deepEqual(manifest.errors,[]);
  const app=JSON.parse(manifest.data);
  assert.equal(app.display,'standalone');
  assert.equal(app.start_url,'/');
  assert.equal(app.scope,'/');
  assert.equal(app.id,'/');
  assert.deepEqual(app.shortcuts.map(s=>s.url),['/para-voce','/watchlist','/series','/listas/atores']);
  for (const {src,sizes} of [...app.icons,{src:'/apple-icon.png',sizes:'180x180'}]) {
    const png=readFileSync('dist'+src);
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes);
    assert.ok(png.length<30000);
  }
  const {installabilityErrors}=await devtools.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors,[]);
  const install=page.getByRole('button',{name:'Instalar app',exact:true});
  const help=page.getByRole('dialog',{name:'Instalar LMS Filmes'});
  await install.click();
  await expect(help).toContainText('barra de endereço');
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await webSession(context,origin);
  await page.evaluate(()=>localStorage.setItem('user_data',JSON.stringify({id:7,name:'Teste',nickname:'Teste'})));
  // A escolha vale somente para o app instalado e a conta que fez a alteração.
  const device=page.getByRole('region',{name:'App neste dispositivo'});
  const launch=device.getByLabel('Tela inicial do app');
  const check=device.getByRole('button',{name:'Verificar atualizações'});
  await page.goto(origin+'/perfil');
  await expect(launch).toHaveValue('/');
  await launch.selectOption('/watchlist?aba=acompanhando');
  await page.reload();
  await expect(launch).toHaveValue('/watchlist?aba=acompanhando');
  await check.click();
  await expect(device.getByRole('status')).toContainText('Seu app está atualizado');
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('lms:app:inicio:'))throw new Error('Local indisponível');
      write.call(this,key,value);
    };
  });
  await launch.selectOption('/series');
  await expect(device.getByRole('alert')).toBeVisible();
  await expect(launch).toHaveValue('/watchlist?aba=acompanhando');
  await page.goto(origin+'/');
  await expect(page).toHaveURL(origin+'/');
  const target=origin+'/para-voce?tipo=series&nota=7';
  await page.goto(target);
  await page.getByRole('button',{name:'Menu da conta'}).click();
  await page.evaluate(()=>{
    window.promptCount=0;
    const event=new Event('beforeinstallprompt',{cancelable:true});
    event.prompt=async()=>{window.promptCount++;return {outcome:'dismissed'};};
    window.dispatchEvent(event);
    if(!event.defaultPrevented)throw new Error('O convite não foi guardado');
  });
  assert.equal(await page.evaluate(()=>window.promptCount),0);
  await install.click();
  assert.equal(await page.evaluate(()=>window.promptCount),1);
  await expect(help).toHaveCount(0);
  await page.setViewportSize({width:390,height:810});
  const more=page.getByRole('button',{name:'Mais',exact:true});
  await more.click();
  await install.click();
  await expect(help).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  assert.equal(await page.evaluate(()=>window.promptCount),1);
  await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
  await expect(help).toHaveCount(0);
  await more.click();
  await expect(install).toHaveCount(0);
  await page.keyboard.press('Escape');
  const forbidden=await page.evaluate(async()=> (await fetch('/api/private')).status);
  assert.equal(forbidden,401);
  await checkCache();
  await context.setOffline(true);
  await expect(page.locator('.lm-offline')).toBeVisible();
  const rejected=await page.evaluate(async()=>Promise.all(['/api/private','/rate/recommendations','/offline.html']
    .map(path=>fetch(path).then(()=>false,()=>true))));
  assert.deepEqual(rejected,[true,true,true]);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Você está sem conexão'})).toBeVisible();
  assert.equal(page.url(),target);
  await page.screenshot({path:'test-results/pwa-offline.png'});
  await checkCache();
  await page.evaluate(()=>window.offlineMarker=true);
  await page.getByRole('link',{name:'Tentar novamente'}).click();
  await expect(page.getByRole('status')).toContainText('Ainda sem acesso');
  assert.equal(await page.evaluate(()=>window.offlineMarker),true);
  await expect(page.getByRole('heading',{name:'Você está sem conexão'})).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('heading',{name:'Para você'})).toBeVisible();
  assert.equal(page.url(),target);
  await expect(page.locator('.lm-offline')).toHaveCount(0);
  await checkCache();

  // Uma atualização pode ser adiada. Só a aba que aceitou deve recarregar.
  const other=await context.newPage();
  await other.goto(origin+'/perfil');
  const second=other.getByRole('region',{name:'App neste dispositivo'});
  const apply=second.getByRole('button',{name:'Atualizar agora'});
  await expect(second).toBeVisible();
  await other.waitForLoadState('networkidle');
  await other.evaluate(()=>window.beforeUpdate='preservado');
  await page.waitForFunction(()=>navigator.serviceWorker.controller);
  revision=release+'-test';
  await second.getByRole('button',{name:'Verificar atualizações'}).click();
  const notice=page.getByRole('complementary',{name:'Atualização do aplicativo'});
  await expect(notice).toBeVisible();
  await expect(other.locator('.lm-version')).toBeVisible();
  await other.getByRole('button',{name:'Depois',exact:true}).click();
  await expect(other.locator('.lm-version')).toHaveCount(0);
  await expect(apply).toBeEnabled();
  const toggle=other.getByRole('switch',{name:'Reduzir animações'});
  await toggle.click();
  await expect(apply).toBeDisabled();
  await expect(second.getByRole('status')).toContainText('Salve ou desfaça');
  await toggle.click();
  await expect(apply).toBeEnabled();
  await expect(other.locator('.lm-version')).toHaveCount(0);
  await page.screenshot({path:'test-results/pwa-atualizar.png'});
  await Promise.all([page.waitForEvent('load'),notice.getByRole('button',{name:'Atualizar',exact:true}).click()]);
  await expect(page.getByRole('heading',{name:'Para você'})).toBeVisible();
  assert.equal(page.url(),target);
  await expect(notice).toHaveCount(0);
  assert.equal(await other.evaluate(()=>window.beforeUpdate),'preservado');
  await checkCache();
  await other.close();
  await page.goto(origin+'/perfil');
  await expect(device).toBeVisible();
  await context.setOffline(true);
  await expect(check).toBeDisabled();
  await expect(device.getByRole('status')).toContainText('Sem conexão');
  await context.setOffline(false);
  await expect(check).toBeEnabled();
  for(const width of [320,390,740,768,1000,1440]){
    await page.setViewportSize({width,height:850});
    assert.ok(await device.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(width===390||width===1440)await device.screenshot({path:'test-results/pwa-perfil'+width+'.png'});
  }
  await page.goto(target);

  await page.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{value:'iPhone Safari'}));
  await page.setViewportSize({width:320,height:640});
  await page.reload();
  await more.click();
  await install.click();
  await expect(help).toContainText('Adicionar à Tela de Início');
  assert.ok(await help.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.screenshot({path:'test-results/pwa-iphone.png'});
  await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  await page.reload();
  await more.click();
  await expect(install).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto(origin+'/');
  await expect(page).toHaveURL(origin+'/watchlist?aba=acompanhando');
  await page.goto(origin+'/listas/atores');
  await expect(page).toHaveURL(origin+'/listas/atores');
  await page.goto(origin+'/?origem=link');
  await expect(page).toHaveURL(origin+'/?origem=link');
  await page.goto(origin+'/perfil');
  await expect(device).toContainText('Instalado');
  await expect(launch).toHaveValue('/watchlist?aba=acompanhando');
  await page.evaluate(()=>localStorage.setItem('user_data',JSON.stringify({id:8,name:'Outra conta'})));
  await page.goto(origin+'/');
  await expect(page).toHaveURL(origin+'/');
  await page.evaluate(()=>localStorage.setItem('lms:app:inicio:8','//example.invalid'));
  await page.goto(origin+'/perfil');
  await expect(launch).toHaveValue('/');
  await page.goto(origin+'/');
  await expect(page).toHaveURL(origin+'/');
  await checkCache();
  assert.deepEqual(errors,[]);
  console.log('OK PWA, manifesto, ícones, instalação, atualização entre abas, reconexão e cache público');
} finally { await context?.close(); await server.close(); }
