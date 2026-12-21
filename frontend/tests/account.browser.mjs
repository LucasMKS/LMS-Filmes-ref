import { webSession } from './session.mjs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const { chromium, expect } = createRequire(import.meta.url)('@playwright/test');
const origin = 'http://127.0.0.1:4189';
const server = await preview({configFile:false, preview:{host:'127.0.0.1',port:4189,strictPort:true}});
let browser;
try {
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
  const page = await browser.newPage({viewport:{width:320,height:600},serviceWorkers:'block'});
  page.setDefaultTimeout(6000);
  const errors=[], codes=[], recoveryRequests=[];
  page.on('pageerror',e=>errors.push(e.message));
  let rejectLogin=true;
  await page.route('**/*',async route=>{
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req=route.request(),url=new URL(req.url()),path=url.pathname.replace(/^\/api/,'');
    if(req.resourceType()!=='document' && (req.headers().referer||'').includes('token=')) errors.push('Referência contém token');
    if(!['fetch','xhr'].includes(req.resourceType())){
      if(url.origin===origin && !url.pathname.startsWith('/api/') && req.resourceType()!=='eventsource') return route.continue();
      return route.abort();
    }
    if(path==='/auth/reset-password'){
      codes.push(req.postDataJSON().token);
      return route.fulfill({json:{success:true}});
    }
    if(path==='/auth/forgot-password'){
      recoveryRequests.push({method:req.method(),body:req.postDataJSON()});
      return route.fulfill({json:{success:true}});
    }
    if(path==='/auth/session/migrate'){
      assert.equal(req.headers()['x-lms-session'],'start');
      assert.deepEqual(req.postDataJSON(),{id:7});
      await webSession(page.context(),origin);
      return route.fulfill({json:{id:7,name:'Lucas',email:'pessoa@example.test'}});
    }
    if(path==='/auth/login'){
      if(rejectLogin) return route.fulfill({status:401,json:{message:'erro-interno'}});
      assert.equal(req.headers()['x-lms-session'],'start');
      await webSession(page.context(),origin);
      return route.fulfill({json:{id:7,name:'Lucas',email:'pessoa@example.test'}});
    }
    if(path==='/movies/popular') return route.fulfill({json:{page:1,total_pages:1,results:[]}});
    return route.fulfill({json:[]});
  });
  const submit=page.locator('main form button[type=submit]');
  const field=name=>page.locator('main input[name="'+name+'"]');
  for (const path of ['/reset-password?token=antigo','/recuperar-senha#token=novo']){
    await page.goto(origin+path);
    await expect(page.getByRole('heading',{name:'Defina uma nova senha'})).toBeVisible();
    await expect(page).toHaveURL(origin+path.split(/[?#]/)[0]);
    await field('password').fill('senha-simulada');
    await field('confirm').fill('senha-diferente');
    await submit.click();
    await expect(page.locator('form [role=alert]')).toContainText('não coincidem');
    await field('confirm').fill('senha-simulada');
    await submit.click();
    await expect(page).toHaveURL(origin+'/login');
  }
  assert.deepEqual(codes,['antigo','novo']);
  await page.getByRole('link',{name:'Esqueceu a senha?'}).click();
  // A URL pode mudar enquanto o formulário de login ainda está na tela.
  const recovery=page.locator('main section').filter({
    has:page.getByRole('heading',{name:'Recupere sua senha',exact:true})
  });
  await recovery.getByRole('textbox',{name:'E-mail',exact:true}).fill('pessoa@example.test');
  await recovery.getByRole('button',{name:'Enviar link',exact:true}).click();
  await expect(page.getByText(/Se o endereço estiver cadastrado/)).toBeVisible();
  assert.deepEqual(recoveryRequests,[{method:'POST',body:{email:'pessoa@example.test'}}]);
  await page.goto(origin+'/favoritos');
  await expect(page).toHaveURL(origin+'/login');
  await field('email').fill('pessoa@example.test');
  await field('password').fill('senha-simulada');
  await page.getByRole('button',{name:'Mostrar senha'}).click();
  await expect(field('password')).toHaveAttribute('type','text');
  await page.getByRole('button',{name:'Ocultar senha'}).click();
  await submit.click();
  await expect(page.locator('form [role=alert]')).toContainText('Confira o e-mail');
  rejectLogin=false;
  await submit.click();
  await expect(page).toHaveURL(origin+'/favoritos');
  await expect(page.locator('main h1').first()).toContainText(/favoritos/i);
  assert.equal(await page.evaluate(()=>localStorage.getItem('auth_token')), null);
  assert.equal(await page.evaluate(()=>document.cookie.includes('private.fixture')),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('user_data').includes('private.fixture')),false);
  await page.context().clearCookies();
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  await expect(page).toHaveURL(origin+'/login');
  await page.context().addCookies([{name:'auth_token',value:'old.fixture',url:origin}]);
  await page.evaluate(()=>localStorage.setItem('user_data',JSON.stringify({id:7,name:'Lucas'})));
  await page.goto(origin+'/favoritos');
  await expect(page.locator('main h1').first()).toContainText(/favoritos/i);
  assert.equal(await page.evaluate(()=>document.cookie.includes('auth_token=')),false);
  await page.context().clearCookies();
  await page.addInitScript(()=>{
    for(const key of ['localStorage','sessionStorage']) Object.defineProperty(window,key,{get(){ throw new Error('indisponível'); }});
  });
  await page.goto(origin+'/login');
  await field('email').fill('pessoa@example.test');
  await field('password').fill('senha-simulada');
  await submit.click();
  await expect(page.locator('form [role=alert]')).toContainText('Permita cookies');
  await page.goto(origin+'/');
  await expect(page.locator('main')).toContainText('Filmes');
  assert.deepEqual(errors,[]);
  console.log('OK recuperação, formulário, retorno, expiração e armazenamento bloqueado');
} finally {await browser?.close();await server.close();}
