import { webSession } from './session.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { preview } from 'vite';

const {chromium,expect}=createRequire(import.meta.url)('@playwright/test');
const origin='http://127.0.0.1:4195';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4195,strictPort:true}});
const defaults={hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false};
const cards=['Oculto','Visível','Avaliado'].map((name,n)=>({
  id:n+1,name,title:name,genre_ids:n===0?[16,18]:[18],vote_average:8,
  poster_path:null,release_date:'2025-01-01',first_air_date:'2025-01-01'
}));
const movies=cards.map(c=>({movieId:c.id,status:'PLAN_TO_WATCH',addedAt:'2025-01-01'}));
let settings=defaults,fail=true,reads=0,browser;
const errors=[],writes=[];
mkdirSync('test-results',{recursive:true});
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:920},locale:'pt-BR',serviceWorkers:'block'});
  const main=page.getByRole('main');
  const btn=(root,name)=>root.getByRole('button',{name,exact:true});
  const go=path=>page.goto(origin+path);
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  await page.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin||req.resourceType()==='eventsource')return route.abort();
    if(!u.pathname.startsWith('/api/'))return route.continue();
    const path=u.pathname.slice(4);
    if(path==='/rate/preferences'){
      assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],'fake.test');
      if(req.method()==='PUT'){
        if(fail)return route.fulfill({status:503,json:{}});
        settings=req.postDataJSON();
      } else reads++;
      return route.fulfill({json:settings});
    }
    if(req.method()!=='GET')writes.push(path);
    if(path.endsWith('/popular'))return route.fulfill({json:{page:1,total_pages:1,results:cards}});
    if(path.endsWith('/credits'))return route.fulfill({json:{cast:cards.map((c,i)=>({...c,media_type:i===1?'tv':'movie'}))}});
    if(path.startsWith('/movies/person/'))return route.fulfill({json:{id:10,name:'Atriz',biography:'Biografia'}});
    if(path.endsWith('/batch'))return route.fulfill({json:{items:Object.fromEntries(cards.map(c=>[c.id,c])),failed:[]}});
    const data={
      '/watchlist/movies':movies,
      '/rate/dashboard/history':{years:[2025],nextCursor:null,items:cards.map((card,i)=>({
        key:'event'+i,type:i===2?'serie':'movie',date:'2025-10-01T10:00:00',title:card.title,
        mediaId:String(card.id),rating:8,repeats:0
      }))},
      '/rate/movie/user':[{movieId:3,rating:9,ratedAt:'2025-01-01'}],
      '/rate/serie/user':[{serieId:3,rating:9,ratedAt:'2025-01-01'}],
    };
    if(path==='/rate/dashboard/history'){
      const history=data[path];
      if(u.searchParams.has('cursor'))history.items=history.items.slice(1);
      else {
        history.items=history.items.slice(0,1);
        history.nextCursor='proximo';
      }
    }
    return route.fulfill({json:data[path]||[]});
  });
  await go('/perfil');
  await expect(page).toHaveURL(/\/login/);
  assert.equal(reads,0);
  await webSession(page.context(),origin);
  await page.addInitScript(()=>localStorage.setItem('user_data',JSON.stringify({
    id:7,name:'Camila Almeida',nickname:'Camila',email:'camila.almeida@example.org'
  })));
  await go('/filmes');
  await expect(main.locator('.lm-card')).toHaveCount(3);
  await btn(page,'Menu da conta').click();
  const menu=page.locator('.lm-account-dropdown');
  await expect(menu.getByRole('link')).toHaveText(['Perfil','Para você','Minhas listas','Lista de atores']);
  await expect(menu.getByRole('button')).toHaveText(['Instalar app','Sair da conta']);
  await menu.getByRole('link',{name:'Perfil',exact:true}).click();
  await expect(main.getByRole('heading',{level:1})).toHaveText('Perfil');
  await expect(main.getByRole('navigation',{name:'Minha atividade'}).getByRole('link'))
    .toHaveText(['Estatísticas','Retrospectiva','Histórico']);
  const save=btn(main,'Salvar alterações');
  await expect(save).toBeDisabled();
  assert.equal(reads,1);
  await page.screenshot({path:'test-results/perfil.png',fullPage:true});
  await main.getByRole('button',{name:/Categorias ocultas/}).click();
  await btn(main,'Animação').click();
  for(const width of [320,390,740,768,960,1440]){
    await page.setViewportSize({width,height:800});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(width===390)await page.screenshot({path:'test-results/perfil-mobile.png',fullPage:true});
  }
  for(const toggle of await main.getByRole('switch').all()) await toggle.click();
  await save.click();
  await expect(main.getByRole('alert')).toContainText('Não foi possível salvar');
  await expect(btn(main,'Animação')).toHaveAttribute('aria-pressed','true');
  assert.deepEqual(settings,defaults);
  fail=false;
  await save.click();
  await expect(main).toContainText('Preferências salvas.');
  assert.deepEqual(settings,{hiddenGenres:[16],hideRated:true,hideHighlights:true,reduceMotion:true});
  await page.reload();
  await expect(btn(main,'Voltar a mostrar Animação')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/lm-reduce-motion/);
  const grid=main.locator('article.lm-card');
  for(const path of ['/filmes','/series']){
    await go(path);
    await expect(grid).toHaveCount(1);
    await expect(grid).toContainText('Visível');
    await expect(main.locator('.lm-feature')).toHaveCount(0);
    const filters=main.getByRole('button',{name:/^Filtros/});
    if(await filters.getAttribute('aria-expanded')==='false')await filters.click();
    await expect(main.locator('option[value="16"]')).toHaveCount(0);
    await btn(main,'Ocultar avaliados').click();
    await expect(grid).toHaveCount(2);
    await page.reload();
    await expect(grid).toHaveCount(2);
  }
  await go('/atores/10');
  await expect(grid).toHaveCount(2);
  await btn(main,'Categorias').click();
  const dialog=page.getByRole('dialog');
  await expect(btn(dialog,'Incluir Drama')).toBeVisible();
  await expect(btn(dialog,'Incluir Animação')).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:/^Incluir /})).toHaveCount(1);
  await go('/watchlist');
  await expect(grid).toHaveCount(2);
  await expect(main).not.toContainText('Oculto');
  await page.evaluate(()=>{
    const channel=new BroadcastChannel('lms_filmes_sse_channel');
    channel.postMessage({type:'POPCORN_SESSION',data:{draw:0}});
    channel.close();
  });
  await btn(page,'Ver filme').click();
  await page.waitForURL(origin+'/filmes/2');
  await go('/historico');
  await expect(main).toContainText('Os títulos deste período estão ocultos');
  await btn(main,'Ver mais atividades').click();
  await expect(main.locator('.ht-entry')).toHaveCount(2);
  await expect(main).not.toContainText('Oculto');
  await go('/perfil');
  await btn(main,'Restaurar padrão').click();
  await save.click();
  await expect(main).toContainText('Preferências salvas.');
  assert.deepEqual(settings,defaults);
  await go('/watchlist');
  await expect(grid).toHaveCount(3);
  await go('/atores/10');
  await expect(grid).toHaveCount(3);
  await btn(main,'Séries').click();
  await btn(main,'Categorias').click();
  await expect(btn(dialog,'Incluir Drama')).toBeVisible();
  await expect(btn(dialog,'Incluir Animação')).toHaveCount(0);
  await dialog.getByLabel('Buscar categoria').fill('anima');
  await expect(dialog).toContainText('Nenhuma categoria encontrada');

  settings={...defaults,hiddenGenres:[27]};
  let searches=0;
  const split={id:381288,title:'Fragmentado',genre_ids:[27,53],vote_average:7.3,release_date:'2017-01-19'};
  const matches=[split,...['Noche Fragmentado','Fragmentados','Sueños fragmentados'].map((title,i)=>({
    id:10+i,title,genre_ids:[53],vote_average:7
  }))];
  await page.route('**/api/movies/search*',route=>{
    searches++;
    return route.fulfill({json:{page:1,total_pages:1,results:matches}});
  });
  await page.setViewportSize({width:390,height:844});
  await go('/filmes?q=Fragmentado&ocultar=0');
  const show=btn(main,'Mostrar nesta busca');
  const splitLink=grid.locator('a[href="/filmes/381288"]');
  await expect(grid).toHaveCount(3);
  await expect(splitLink).toHaveCount(0);
  await expect(main).toContainText('1 resultado oculto pelas categorias do perfil.');
  await page.screenshot({path:'test-results/busca-ocultos-390.png'});
  await show.click();
  await expect(grid).toHaveCount(4);
  await expect(splitLink).toBeVisible();
  await btn(main,'Ocultar novamente').click();
  await expect(grid).toHaveCount(3);
  assert.equal(searches,1);
  await show.click();
  await page.reload();
  await expect(show).toBeVisible();
  await expect(grid).toHaveCount(3);
  await page.setViewportSize({width:1440,height:920});
  await show.click();
  const input=page.getByRole('searchbox',{name:'Buscar títulos'});
  await input.fill('Split');
  await input.press('Enter');
  await expect(page).toHaveURL(/filmes\?q=Split/);
  await expect(show).toBeVisible();
  await expect(splitLink).toHaveCount(0);
  await go('/filmes?q=Fragmentado&genero=27');
  await show.click();
  await expect(grid).toHaveCount(1);
  await expect(splitLink).toBeVisible();
  await btn(main,'8+').click();
  await expect(main).toContainText('Nenhum título encontrado');
  await expect(show).toHaveCount(0);
  await expect(grid).toHaveCount(0);
  assert.deepEqual(settings,{...defaults,hiddenGenres:[27]});

  // Uma busca só com categorias ocultas, IDs repetidos e uma avaliação pessoal.
  settings={...defaults,hiddenGenres:[16]};
  const series=[cards[0],cards[0],{...cards[0],id:4},{...cards[0],id:3}];
  await page.route('**/api/series/search*',route=>route.fulfill({json:{page:1,total_pages:1,results:series}}));
  await page.setViewportSize({width:320,height:720});
  await go('/series?q=Oculto&ocultar=1');
  await expect(main).toContainText('2 resultados ocultos pelas categorias do perfil.');
  await expect(main).not.toContainText('Nenhum título encontrado');
  await expect(grid).toHaveCount(0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await show.click();
  await expect(grid).toHaveCount(2);
  await expect(grid.locator('a[href="/series/3"]')).toHaveCount(0);
  assert.deepEqual(settings,{...defaults,hiddenGenres:[16]});
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
  console.log('OK perfil, atalhos, seis larguras, erro, persistência, restauração e categorias por mídia');
} finally {
  await browser?.close();
  server.httpServer.close();
}
