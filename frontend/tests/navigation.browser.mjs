import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {preview} from 'vite';

const {chromium,expect}=createRequire(import.meta.url)('@playwright/test');
const origin='http://127.0.0.1:4196';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4196,strictPort:true}});
const day='2024-01-06';
const rows=Array.from({length:205},(_,i)=>({movieId:i+1,rating:9,comment:'Bom',addedAt:day,createdAt:day,ratedAt:day,status:'PLAN_TO_WATCH'}));
const movie=id=>({id,title:'Longa '+id,release_date:day,genre_ids:[18],genres:[],runtime:95,vote_average:8,
  overview:'Sinopse',credits:{cast:[],crew:[]},videos:{results:[]}});
let browser,fail=false;
const errors=[];
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({viewport:{width:390,height:820},locale:'pt-BR',serviceWorkers:'block'});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name:'auth_token',value:'fake.test',url:origin}]);
  await page.addInitScript(()=>localStorage.setItem('user_data',JSON.stringify({id:7,nickname:'Teste'})));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin||req.resourceType()==='eventsource')return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const path=url.pathname.slice(4),respond=json=>route.fulfill({json});
    if(path==='/rate/preferences')return respond({hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false});
    if(path==='/watchlist/movies'||path==='/favorite/movie'||path==='/rate/movie/user')
      return fail?route.fulfill({status:503,json:{}}):respond(rows);
    if(path==='/movies/batch'){
      await new Promise(resolve=>setTimeout(resolve,80));
      return respond(Object.fromEntries(url.searchParams.get('ids').split(',').map(id=>[id,movie(+id)])));
    }
    if(/^\/movies\/\d+$/.test(path))return respond(movie(+path.split('/')[2]));
    if(path.endsWith('/recommendations')||path.endsWith('/search'))return respond({results:[],total_pages:1});
    if(path.endsWith('/83'))return respond({id:83,name:'Minha lista',items:[{mediaType:'movie',mediaId:7,title:'Longa 7',posterPath:'/1.png',voteAverage:8}]});
    return respond([]);
  });
  const main=page.locator('main');
  const button=name=>main.getByRole('button',{name,exact:true});
  const cards=main.locator('article.lm-card');
  const go=path=>page.goto(origin+path);
  for(const path of ['/watchlist','/favoritos','/avaliados']){
    await go(path);
    await expect(cards.first()).toBeVisible();
    await button('Filtros').click();
    await main.locator('select').last().selectOption('title-asc');
    await expect(main.locator('select').last()).toHaveValue('title-asc');
    if(path==='/avaliados'){
      const comments=main.getByRole('checkbox',{name:'Com comentário'});
      await comments.click();
      await expect(comments).toBeChecked();
      await main.getByRole('combobox',{name:'Ano de estreia',exact:true}).selectOption('2024');
      await main.getByRole('combobox',{name:'Minha nota',exact:true}).selectOption('min-8');
    } else {
      await main.getByRole('combobox',{name:'Nota no TMDB',exact:true}).selectOption('7');
      await main.getByRole('combobox',{name:'Estreia',exact:true}).selectOption('released');
    }
    await main.locator('input[type=search]').first().fill('Longa 1');
    await page.waitForURL(url=>url.searchParams.get('q')==='Longa 1');
    const url=page.url();
    await page.reload();
    await expect(cards.first()).toBeVisible();
    await button('Filtros').click();
    assert.equal(page.url(),url);
    await expect(main.locator('input[type=search]').first()).toHaveValue('Longa 1');
    await expect(main.locator('select').last()).toHaveValue('title-asc');
    if(path==='/avaliados'){
      await expect(main.getByRole('checkbox',{name:'Com comentário'})).toBeChecked();
      await expect(main.getByRole('combobox',{name:'Ano de estreia',exact:true})).toHaveValue('2024');
      await expect(main.getByRole('combobox',{name:'Minha nota',exact:true})).toHaveValue('min-8');
    }else await expect(main.getByRole('combobox',{name:'Nota no TMDB',exact:true})).toHaveValue('7');
    await button('Limpar').click();
    await expect(page).toHaveURL(origin+path);
  }
  await go('/listas');
  await main.getByRole('button',{name:/^Atores \(/}).click();
  await main.getByLabel('Buscar por nome da lista').fill('teste');
  await page.waitForURL(url=>url.searchParams.get('q')==='teste');
  await page.reload();
  await expect(main.getByLabel('Buscar por nome da lista')).toHaveValue('teste');
  await expect(main.getByRole('button',{name:/^Atores \(/})).toHaveAttribute('aria-pressed','true');
  await go('/listas/83');
  await main.getByLabel('Ordenar lista').selectOption('rating_asc');
  await main.getByLabel('Buscar nesta lista').fill('Longa');
  await page.waitForURL(url=>url.searchParams.get('q')==='Longa');
  await page.reload();
  await expect(main.getByLabel('Ordenar lista')).toHaveValue('rating_asc');
  await expect(main.getByLabel('Buscar nesta lista')).toHaveValue('Longa');
  fail=true;
  await go('/watchlist?aba=filmes&tmdb=7');
  await expect(main.getByRole('alert')).toBeVisible();
  await expect(main.locator('.lb-empty')).toHaveCount(0);
  fail=false;
  await button('Tentar novamente').click();
  await expect(cards).toHaveCount(24);
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(cards).toHaveCount(48);
  const link=cards.nth(35).locator('.lm-title');
  await link.evaluate(el=>el.scrollIntoView({block:'center'}));
  const before=await link.evaluate(el=>el.getBoundingClientRect().top);
  await link.click();
  await expect(page).toHaveURL(/\/filmes\/\d+$/);
  await expect(button('Voltar')).toBeVisible();
  await button('Voltar').click();
  await expect(page).toHaveURL(origin+'/watchlist?aba=filmes&tmdb=7');
  await expect(link).toBeFocused();
  await expect.poll(async()=>Math.abs(await link.evaluate(el=>el.getBoundingClientRect().top)-before)).toBeLessThan(4);
  await go('/watchlist?q=zzzzzz');
  await expect(main.locator('.lb-empty')).toContainText('Nenhum resultado');
  await button('Limpar filtros').click();
  await expect(cards).toHaveCount(24);
  assert.deepEqual(errors,[]);
  console.log('OK filtros e recarga em cinco páginas, erro e nova tentativa, volta ao 36º cartão, foco e lista vazia');
}finally{
  await browser?.close();
  await server.close();
}
