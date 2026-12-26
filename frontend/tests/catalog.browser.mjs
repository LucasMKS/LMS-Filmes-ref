import { createRequire } from 'node:module';
import { preview } from 'vite';
import { readFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const { chromium, expect } = createRequire(import.meta.url)('@playwright/test');
const origin = 'http://127.0.0.1:4188';
const policy = readFileSync('nginx.conf','utf8').match(/add_header Content-Security-Policy "([^"]+)"/)?.[1];
assert.ok(policy?.includes("script-src 'self'"));
const server = await preview({ configFile: false, preview: {
  headers:{'Content-Security-Policy':policy}, host: '127.0.0.1', port: 4188, strictPort: true } });
const demo = Array.from({length:20}, (_,index) => {
  const id = index + 1;
  const title = ['Horizonte de eventos','A última estação', 'Polaris', 'O lado de lá', 'Maré alta', 'Ponto de fuga'][index % 6];
  return {id, title, name:title, vote_average:7+index%3, genre_ids:[878,12], release_date:'2026-01-01',
    first_air_date:'2026-01-01', overview:'Em uma estação distante, uma piloto precisa decidir até onde está disposta a ir para encontrar o caminho de volta.',
    poster_path:'/mock-'+id+'.jpg', backdrop_path:'/mock-'+id+'.jpg', genres:[], credits:{crew:[],cast:[]}, seasons:[]};
});
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
mkdirSync('test-results',{recursive:true});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'pt-BR',timezoneId:'America/Sao_Paulo',serviceWorkers:'block'});
  const errors=[], requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',message=>{
    if (message.type()==='error' && /content security policy/i.test(message.text())) errors.push(message.text());
  });
  let offline=false;
  let waitingForRecommendations;
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req=route.request(), u=new URL(req.url());
    if (u.origin==='https://www.youtube-nocookie.com' && u.pathname==='/embed/T01'){
      return route.fulfill({contentType:'text/html; charset=utf-8',body:'<p>Vídeo de teste</p>'});
    }
    if (u.hostname==='image.tmdb.org') {
      const color=['#372757','#134255','#924329','#354653','#824758','#28725b'][Number(u.pathname.match(/mock-(\d+)/)?.[1]||0)%6];
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="'+color+'"/><circle cx="402" cy="235" r="115" fill="#ffcb8a"/><path d="M0 330L130 298L290 346L428 285L600 222V600H0" fill="#161926"/></svg>'});
    }
    if(u.origin===origin && !u.pathname.startsWith('/api') && !['fetch','xhr','eventsource'].includes(req.resourceType()))return route.continue();
    if(!['xhr','fetch'].includes(req.resourceType()))return route.abort();
    requests.push(u.pathname);
    if(u.pathname.endsWith('/series/search') && u.searchParams.get('query')==='polar'){
      const n=Number(u.searchParams.get('page'));
      return route.fulfill({json:{page:n,total_pages:5,results:[{...demo[0],id:n,name:'Polar '+n,genre_ids:[n===1?16:18]}]}});
    }
    if(waitingForRecommendations && u.pathname.endsWith('/recommendations')){
      return waitingForRecommendations.then(()=>route.fulfill({status:503,json:{}}));
    }
    if(offline)return route.fulfill({status:503,json:{}});
    if(/\/(movies|series)\/1$/.test(u.pathname)){
      const item={...demo[0],genres:[{id:1,name:'Aventura'},{id:2,name:'Ficção científica'}],vote_count:127};
      if(u.pathname.includes('/series/')) {
        delete item.title;
        Object.assign(item,{status:'Returning Series',number_of_seasons:3,number_of_episodes:32,
          seasons:[1,2,3].map(n=>({id:n,season_number:n,name:'Temporada '+n,episode_count:n===3?12:10,air_date:(2025+n)+'-01-01'}))});
      } else Object.assign(item,{runtime:112,videos:{results:[{site:'YouTube',type:'Trailer',key:'T01'}]}});
      item.overview=(item.overview+' ').repeat(5);
      item.credits.cast=Array.from({length:15},(_,id)=>({id:id+1,name:'Artista '+id,character:'Tripulante da estação'}));
      return route.fulfill({json:item});
    }
    const number=Number(u.searchParams.get('page')||1);
    const results=demo.map(item=>({...item,id:item.id+(number-1)*19}));
    return route.fulfill({json:{page:number,total_pages:3,results}});
  });
  for(const path of process.env.BASELINE ? ['/'] : ['/','/series','/login','/cadastro','/filmes/1','/series/1']) {
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+path);
    await page.waitForLoadState('networkidle');
    if(path.endsWith('/1') && !process.env.BASELINE){
      await expect(page.locator('.lm-portraits a')).toHaveCount(15);
      await page.getByText('Ler sinopse completa').click();
      await page.getByText('Recolher sinopse').click();
      await page.evaluate(()=>scrollTo(0,0));
    }
    if(path==='/filmes/1'){
      await expect(page.getByText('01/01/2026',{exact:true})).toBeVisible();
      await page.getByRole('button',{name:'Trailer Oficial'}).click();
      await expect(page.frameLocator('iframe[title="Trailer no YouTube"]').getByText('Vídeo de teste')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.evaluate(()=>scrollTo(0,0));
    }
    if(path==='/series/1') await expect(page.getByText('2026 – presente')).toBeVisible();
    if(path==='/') {
      const files=await page.evaluate(()=>[...new Set(performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname).filter(s=>s.startsWith('/assets/')&&s.endsWith('.js')))]);
      const sizes=files.map(s=>readFileSync('dist'+s));
      const gzip=sizes.reduce((a,f)=>a+gzipSync(f).length,0);
      assert.ok(gzip<185*1024,'JS inicial do catálogo ultrapassou 185 KiB gzip');
      assert.equal(requests.length,1,'O catálogo público deve abrir com uma consulta');
      console.log({gzip,js:sizes.reduce((a,f)=>a+f.length,0),api:requests.length,dom:await page.locator('*').count()});
    }
    for(const width of [320,390,640,768,1024,1440]){
      await page.setViewportSize({width,height:width===640?360:844});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('main :is(a,button,input,h1),nav a,header button')].filter(el=>{
        const r=el.getBoundingClientRect();
        if(!r.width||r.left>=-2&&r.right<=innerWidth+2)return false;
        for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement)if(['auto','scroll'].includes(getComputedStyle(p).overflowX))return false;
        return true;
      }).map(e=>e.innerText.slice(0,24)||e.title||e.tagName));
      if(overflow.length) errors.push([path,width,...overflow.slice(0,4)]);
      if(path==='/'&&width<=640){
        const targets=page.locator('.lm-top :is(.lm-brand,.lm-search,.lm-sign)');
        await expect(targets).toHaveCount(3);
        assert.ok(await targets.evaluateAll(links=>links.every(link=>
          link.offsetHeight>=44&&link.offsetWidth>=44)),'Toques no cabeçalho em '+width+'px');
      }
      if([390,1440].includes(width)&&['/','/login','/series/1'].includes(path))await page.screenshot({path:'test-results/'+(path.slice(1).replace('/','-')||'home')+width+'.png'});
    }
  }
  if(!process.env.BASELINE){
    await page.goto(origin+'/filmes');
    const cards=page.locator('.lm-posters article');
    const end=()=>page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    for (const path of ['/filmes','/series']){
      await page.goto(origin+path);
      await expect(cards).toHaveCount(20);
      await end();
      await expect(cards).toHaveCount(39);
      await expect(page.getByRole('button',{name:'Buscar mais títulos'})).toBeVisible();
      offline=true;
      await end();
      await expect(page.getByRole('button',{name:'Tentar novamente'})).toBeVisible();
      await expect(cards).toHaveCount(39);
      offline=false;
      await page.getByRole('button',{name:'Tentar novamente'}).click();
      await expect(cards).toHaveCount(58);
      await expect(page.locator('.lm-more')).toHaveCount(0);
    }
    for(const path of ['/filmes','/series']){
      await page.goto(origin+path);
      await expect(page.locator('.lm-feature h1')).toBeVisible();
      await page.evaluate(()=>{
        window.folds=[];
        document.addEventListener('animationstart',ev=>{
          if(['lm-fold','lm-unfold'].includes(ev.animationName))window.folds.push(ev.target.className);
        });
      });
      await page.getByRole('button',{name:'Filtros'}).click();
      for(const value of ['18','16','35']){
        await page.getByLabel('Gênero',{exact:true}).selectOption(value);
        await expect(page.locator('.lm-highlights')).toHaveCount(0);
        await page.getByRole('button',{name:'Limpar filtros'}).click();
        await expect(page.locator('.lm-feature h1')).toBeVisible();
        await page.locator('.lm-highlights').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
      }
      assert.deepEqual(await page.evaluate(()=>window.folds),
        Array(3).fill(['lm-highlights closing','lm-highlights opening']).flat());
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.getByLabel('Gênero',{exact:true}).selectOption('18');
      await expect(page.locator('.lm-highlights')).toHaveCount(0);
      assert.equal(await page.evaluate(()=>window.folds.length),6);
      await page.emulateMedia({reducedMotion:'no-preference'});
    }
    await page.goto(origin+'/filmes');
    await page.getByRole('button',{name:'Filtros'}).click();
    await page.getByLabel('Gênero',{exact:true}).selectOption('878');
    await page.getByRole('button',{name:'7+',exact:true}).click();
    await page.reload();
    await expect(page.getByLabel('Gênero',{exact:true})).toHaveValue('878');
    await expect(page.locator('.lm-posters article')).toHaveCount(20);
    assert.ok(requests.some(s=>s.endsWith('/movies/discover')));
    await page.goto(origin+'/');
    await page.getByRole('button',{name:'Próximo destaque'}).click();
    await expect(page.locator('h1')).toHaveText('A última estação');
    await page.keyboard.press('Control+k');
    const dialog=page.getByRole('dialog');
    const input=page.getByRole('searchbox',{name:'Buscar títulos'});
    await expect(input).toBeFocused();
    await expect(dialog).toHaveCount(0);
    await input.fill('ação');
    await page.getByLabel('Buscar em').selectOption('series');
    await input.press('Enter');
    await expect(page).toHaveURL(/series\?q=/);
    await expect(page.getByRole('heading',{name:/Resultados para .*ação/})).toBeVisible();
    await page.setViewportSize({width:320,height:600});
    await page.getByRole('button',{name:'Mais',exact:true}).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await dialog.getByRole('searchbox').fill('polar');
    await dialog.getByRole('searchbox').press('Enter');
    await page.getByRole('button',{name:'Filtros'}).click();
    await page.getByLabel('Gênero',{exact:true}).selectOption('18');
    await expect(page.locator('.lm-posters article')).toHaveCount(3);
    // A rolagem de click() pode disparar a carga automática antes do clique.
    await page.getByRole('button',{name:'Buscar mais títulos'}).press('Enter');
    await expect(page.locator('.lm-posters article')).toHaveCount(4);
    await page.getByLabel('Gênero',{exact:true}).selectOption('80');
    await expect(page.getByText('Nenhuma correspondência neste grupo.')).toBeVisible();
    await page.getByRole('button',{name:'Buscar mais títulos'}).click();
    await expect(page.getByText('Nenhum título encontrado.')).toBeVisible();
    let release;
    waitingForRecommendations = new Promise(resolve=>{release=resolve;});
    await page.goto(origin+'/filmes/1');
    try {
      await expect(page.getByRole('heading',{name:'Horizonte de eventos',level:1})).toBeVisible();
    } finally { release(); }
    await page.getByRole('button',{name:'Avaliar Filme'}).click();
    await expect(page).toHaveURL(origin+'/login');
    offline=true;
    await page.goto(origin+'/');
    await expect(page.getByRole('alert')).toBeVisible();
    offline=false;
    await page.getByText('Tentar novamente').click();
    await expect(page.locator('h1')).toHaveText('Horizonte de eventos');
    assert.deepEqual(errors,[]);
    console.log('OK catálogo, busca, navegação, recuperação e seis larguras');
  }
} finally {await browser.close();await server.close()}
