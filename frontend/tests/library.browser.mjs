import { webSession } from './session.mjs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const {chromium,expect}=createRequire(import.meta.url)('@playwright/test');
const origin='http://127.0.0.1:4190';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4190,strictPort:true}});
const today='2025-01-01';
const title='Uma viagem além do horizonte';
const movie={id:7,title,poster_path:'/viagem.jpg',vote_average:7.5,release_date:today,genre_ids:[878]};
const serie={id:42,poster_path:'/polar.jpg',name:'Estação polar',vote_average:8.3,first_air_date:today,genre_ids:[18]};
const movies=[{movieId:7,status:"PLAN_TO_WATCH",rating:9,ratedAt:today,addedAt:today,createdAt:today}];
const series=[{serieId:'42',rating:8,status:'PLAN_TO_WATCH',ratedAt:today,createdAt:today,addedAt:today}];
const tracked = {...series[0],serieId:'82',status:'COMPLETED'};
const episodes=Array.from({length:8},(_,i)=>({episode_number:i+1,air_date:i===7?'2100-12-01':today,
  name:'Capítulo '+(i+1),overview:'Uma mensagem da base muda a missão. '.repeat(8),runtime:45, vote_average:7.7}));
const season={poster_path:'/season.jpg',name:'Primeira temporada',season_number:1,episodes,overview:'Os primeiros dias na estação.',air_date:today};
const episodeRatings=Array.from({length:32},(_,i)=>({id:i+1,serieId:'42',seasonNumber:i+1,episodeNumber:2,rating:8,ratedAt:today}));
const errors=[],writes=[],seasonCalls=[];
const compactRequests=[];
let compactTest=false;
const batchIds=[], coverRequests=[], listReads=[];
let busy=0, peak=0, firstTry=true, large=false, batchBusy=0, batchPeak=0, batchCount=0;
async function checkOverlay(scope,count=2){
  const images=scope.locator('.lm-poster > img');
  await expect(images).toHaveCount(count);
  for(const img of await images.all()){
    await img.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await expect.poll(()=>img.evaluate(el=>{
      const badge=el.parentElement.querySelector('[title="Nota do TMDB"]');
      if(!el.naturalWidth || !badge) return false;
      const rect=el.getBoundingClientRect(), box=badge.getBoundingClientRect();
      const top=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
      return box.top>=rect.top && box.top-rect.top<=12 && box.left>=rect.left && box.right<=rect.right &&
        box.bottom<=rect.bottom && badge.contains(top);
    })).toBe(true);
  }
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
mkdirSync('test-results',{recursive:true});
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'pt-BR',timezoneId:'America/Sao_Paulo',serviceWorkers:'block'});
  page.setDefaultTimeout(5500);
  page.on('pageerror',error=>errors.push(error.message));
  await webSession(page.context(),origin);
  await page.addInitScript(()=>location.protocol==='http:' && localStorage.setItem('user_data', JSON.stringify({id:7,name:'Lucas',nickname:'Lucas'})));
  await page.route('**/*',async route=>{
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req=route.request(),url=new URL(req.url()),path=url.pathname.replace(/^\/api/,'');
    if (large && url.hostname==='image.tmdb.org') {
      coverRequests.push(url.pathname);
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="185" height="278"/>'});
    }
    if(url.hostname==='image.tmdb.org' && /\/(viagem|polar)[.]jpg$/.test(url.pathname)) {
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="340" height="510"><rect width="100%" height="100%" fill="#317389"/><circle cx="200" cy="215" r="150" fill="#e8af57"/></svg>'});
    }
    if(!['xhr','fetch'].includes(req.resourceType())){
      if(url.origin===origin && !url.pathname.startsWith('/api') && req.resourceType()!=='eventsource')return route.continue();
      return route.abort();
    }
    if(path==='/watchlist/watched-episodes' && req.method()==='POST'){
      const ep=req.postDataJSON().episodeNumber;
      writes.push(ep);
      busy++; peak=Math.max(peak,busy);
      await pause(40);
      busy--;
      if(ep===3 && firstTry){firstTry=false;return route.fulfill({status:503,json:{}});}
      return route.fulfill({json:{success:true}});
    }
    if(/^\/series\/42\/season\/\d+$/.test(path)){
      seasonCalls.push(path);
      busy++; peak=Math.max(peak,busy);
      await pause(30);
      busy--;
      return route.fulfill({json:season});
    }
    if (compactTest && path==='/favorite/custom-lists/84') {
      return route.fulfill({json:{id:84,name:'Acervo',items:[
        {mediaType:'movie',mediaId:7},{mediaType:'serie',mediaId:42,title:'Título salvo'},
      ]}});
    }
    if (path.endsWith('/batch')) {
      assert.equal(url.searchParams.get('view'),'card');
      assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],undefined);
      const ids=url.searchParams.get('ids').split(',');
      assert.ok(ids.length<=40);
      if(compactTest){
        compactRequests.push([path,...ids]);
        if(path==='/movies/batch')return route.fulfill({json:{items:{7:movie},failed:[]}});
        if(page.url().endsWith('/listas/84'))return route.fulfill({json:{items:{},failed:['42']}});
        return route.fulfill({json:{items:{42:serie,82:{...serie,id:82,name:'Ecos da noite'}},failed:[]}});
      }
    }
    if (large && ['/watchlist/movies','/favorite/movie'].includes(path)) {
      listReads.push(path);
      return route.fulfill({json:Array.from({length:205},(_,i)=>({...movies[0],movieId:i+1}))});
    }
    if (large && path==='/movies/batch') {
      batchCount++;batchBusy++;batchPeak=Math.max(batchPeak,batchBusy);
      const ids=url.searchParams.get('ids').split(',');
      batchIds.push(...ids);
      await pause(35);
      batchBusy--;
      return route.fulfill({json:Object.fromEntries(ids.map(id=>[id,{...movie,id:Number(id),title:'Longa '+id,poster_path:'/capa-'+id+'.jpg'}]))});
    }
    if(path==='/favorite/actor-lists' && req.method()==='POST'){
      const body=req.postDataJSON();
      assert.equal(body.isPublic,undefined);
      return route.fulfill({json:{id:94,name:body.name,items:[],actors:[],createdAt:today,updatedAt:today}});
    }
    if(path==='/movies/person/108')return route.fulfill({json:{
      id:108,name:'Ana de Teste',birthday:'1980-01-01',known_for_department:'Atuação',
      place_of_birth:'Belo Horizonte, Minas Gerais, Brasil',biography:'Começou a carreira no teatro e depois estreou no cinema. '.repeat(20)
    }});
    if(path==='/movies/person/108/credits')return route.fulfill({json:{cast:[
      {...movie,media_type:'movie'},{...serie,media_type:'tv'}
    ]}});
    if(path==='/favorite/custom-lists/83')return route.fulfill({json:{
      id:83,name:'Para assistir nas férias de dezembro',description:'Seleção de filmes e séries para o fim de semana.',
      items:[{mediaType:'movie',mediaId:7,title,posterPath:'/a.jpg',voteAverage:7.5,releaseYear:'2025'},
        {mediaType:'serie',mediaId:42,title:serie.name,posterPath:'/b.jpg',voteAverage:8.3,releaseYear:'2025'}]
    }});
    if(path.startsWith('/movies/person/'))return route.fulfill({json:{
      page:1,total_pages:1,results:[{id:108,name:'Ana de Teste',known_for:[],known_for_department:'Acting'}]
    }});
    const values={
      '/watchlist/movies':movies,'/watchlist/series':[...series,tracked],
      '/favorite/movie':movies,'/favorite/serie':series,
      '/rate/movie/user':(compactTest || page.url().endsWith('/watchlist'))?[]:movies,'/rate/serie/user':series,'/rate/episodes':episodeRatings,
      '/watchlist/watched-episodes/serie/42':[{seasonNumber:1,episodeNumber:1}],
      '/movies/batch':{'7':movie},'/series/batch':{'42':serie,'82':{...serie,id:82,name:'Ecos da noite'}},
      '/rate/seasons/serie/42/season/1':null,
    };
    return route.fulfill({json:Object.hasOwn(values,path)?values[path]:[]});
  });
  for(const [path,name] of [['/atores/108','perfil'],['/listas/83','detalhes'],['/watchlist','watchlist'],['/favoritos','favoritos'],['/listas','listas'],['/listas/atores','atores'],['/avaliados','avaliados'],['/series/42/season/1','temporada']]){
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+path);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main h1').first()).toBeVisible();
    for(const width of [320,390,640,768,1024,1440]){
      await page.setViewportSize({width,height:width===640?360:844});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('main :is(a,button,input,select,h1)')].filter(el=>{
        const box=el.getBoundingClientRect();
        if(!box.width||box.left>=-2&&box.right<=innerWidth+2)return false;
        for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement) if(['auto','scroll'].includes(getComputedStyle(p).overflowX))return false;
        return true;
      }).map(e=>e.innerText.slice(0,20)||e.title||e.tagName));
      if(overflow.length)errors.push([path,width,...overflow.slice(0,4)]);
      if(width===1440 && (name==='watchlist'||name==='favoritos'))await checkOverlay(page.locator('main'));
      if([390,1440].includes(width))await page.screenshot({path:'test-results/'+name+width+'.png'});
    }
    if(['watchlist','favoritos','avaliados'].includes(name)){
      await page.setViewportSize({width:320,height:610});
      const filters=page.getByRole('button',{name:'Filtros',exact:true});
      await filters.click();
      const order=page.locator('main select').last();
      await order.selectOption('title-asc');
      await expect(order).toHaveValue('title-asc');
      await page.getByRole('button',{name:'Limpar',exact:true}).click();
      await filters.click();
      await page.getByRole('button',{name:/^Filmes \(1\)/}).click();
      await expect(page.getByText('Estação polar',{exact:true})).toHaveCount(0);
      await expect(page.getByText(title,{exact:true}).first()).toBeVisible();
      await page.getByRole('button',{name:/^Séries \(1\)/}).click();
      await expect(page.getByText('Estação polar',{exact:true}).first()).toBeVisible();
    }
    if(name==='perfil'){
      await page.getByRole('button',{name:/Adicionar às Minhas Listas/i}).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button',{name:'Ler biografia completa'}).click();
      await page.getByRole('button',{name:'Recolher',exact:true}).click();
      await page.locator('.lm-credit-tools').getByText('Filmes').click();
      await expect(page.locator('.lm-posters article')).toHaveCount(1);
    }
    if(name==='detalhes'){
      await page.getByLabel('Nota mínima no TMDB').selectOption('8');
      await expect(page.locator('.lm-posters article')).toHaveCount(1);
      await page.getByRole('button',{name:'Limpar filtros'}).click();
      await expect(page.locator('.lm-posters article')).toHaveCount(2);
    }
    if(name==='watchlist'){
      await page.setViewportSize({width:320,height:560});
      const dice=page.getByRole('button',{name:'Roleta',exact:true});
      await dice.click();
      const draw=page.getByRole('dialog',{name:'Roleta da watchlist'});
      await draw.getByRole('button',{name:/Todos/}).click();
      await draw.getByRole('button',{name:'Sortear',exact:true}).click();
      await expect(draw.getByRole('link',{name:'Ver detalhes'})).toBeVisible();
      await checkOverlay(draw,1);
      const first=await draw.locator('h3').innerText();
      await draw.getByText('Sortear outro').click();
      await expect(draw.getByRole('link',{name:'Ver detalhes'})).toBeVisible();
      assert.notEqual(first,await draw.locator('h3').innerText());
      await page.screenshot({path:'test-results/roleta320.png'});
      await page.keyboard.press('Escape');
      await expect(dice).toBeFocused();
      await page.setViewportSize({width:1280,height:800});
      const avatar=page.getByRole('button',{name:'Menu da conta'});
      await avatar.click();
      await expect(page.locator('.lm-account-dropdown')).toBeVisible();
      await page.screenshot({path:'test-results/menu.png'});
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(avatar).toBeFocused();
      await expect(page.locator('.lm-account-dropdown')).toHaveCount(0);
      await page.getByRole('button',{name:'Todos',exact:true}).click();
      await expect(page.locator('.lm-poster .lm-score')).toHaveText(['TMDB 7.5','TMDB 8.3']);
      await expect(page.locator('.lm-facts')).not.toContainText(['TMDB','TMDB']);
      await expect(page.locator('b[title="Minha nota"]')).toContainText('8.0');
    }
    if(name==='watchlist'||name==='favoritos'){
      const main=page.locator('main');
      await page.setViewportSize({width:320,height:700});
      await main.getByRole('button',{name:'Todos',exact:true}).click();
      await main.getByRole('button',{name:'Grade única'}).click();
      const badges=main.locator('.lm-poster .lm-card-type');
      await expect(badges).toHaveText(['Filme','Série']);
      await expect(main.locator('.lm-facts [title="Nota do TMDB"]')).toHaveCount(0);
      await expect(main.locator('.lm-poster .lm-score')).toHaveCount(2);
      await checkOverlay(main);
      await expect(page).toHaveURL(/modo=unified/);
      await page.reload();
      await expect(badges).toHaveText(['Filme','Série']);
      await page.screenshot({path:'test-results/'+name+'-unified.png',fullPage:true});
      await main.getByRole('button',{name:'Separar por tipo'}).click();
      await expect(badges).toHaveCount(0);
      await expect(main.locator('.lm-poster .lm-score')).toHaveCount(2);
      await checkOverlay(main);
      await main.getByRole('button',{name:'Grade única'}).click();
    }
    if(name==='listas'){
      const dialog=page.getByRole('dialog');
      await page.getByRole('button',{name:/Nova Lista/i}).first().click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button',{name:/Atores/i}).first().click();
      await dialog.getByLabel(/Nome da Lista/).fill('Elenco de teste');
      await dialog.getByRole('button',{name:'Criar Lista',exact:true}).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('main')).toContainText('Elenco de teste');
    }
    if(name==='atores'){
      await page.getByRole('button',{name:'Buscar atores',exact:true}).click();
      const field=page.getByLabel('Buscar atores no catálogo');
      await field.fill('Ana');
      await field.press('Enter');
      await expect(page).toHaveURL(/q=Ana/);
      await expect(page.getByText('Ana de Teste',{exact:true}).first()).toBeVisible();
    }
    if(path==='/avaliados'){
      assert.equal(seasonCalls.length,0);
      await page.getByRole('button',{name:/Episódios \(32\)/}).click();
      await expect(page.getByText('Capítulo 2').first()).toBeVisible();
      assert.equal(seasonCalls.length,24);
      assert.ok(peak<=3);
    }
    if(name==='temporada'){
      const firstEpisode=page.locator('.lm-episode').first();
      await firstEpisode.getByText('Ler sinopse completa').click();
      await firstEpisode.getByText('Recolher sinopse').click();
      await page.setViewportSize({width:390,height:844});
      await page.getByRole('button',{name:'Avaliar Episódio'}).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.screenshot({path:'test-results/ep390.png'});
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByLabel('Ocultar spoilers').check();
      await expect(page.getByText('Capítulo 2',{exact:true})).toHaveCount(0);
      const mark=page.getByRole('button',{name:/Marcar lançados/});
      await mark.click();
      await expect(mark).toContainText('(1)');
      await mark.click();
      await expect(page.getByRole('button',{name:/Nenhum episódio/})).toBeDisabled();
      assert.deepEqual(writes.sort(),[2,3,3,4,5,6,7]);
      assert.ok(peak<=3);
    }
  }
  // Falha temporária preserva o título salvo e não dispara uma consulta ao tipo oposto.
  compactTest=true;
  await page.setViewportSize({width:1440,height:900});
  await page.goto(origin+'/listas/84');
  await expect(page.locator('main article.lm-card')).toHaveCount(2);
  await expect(page.locator('main')).toContainText('Título salvo');
  await page.getByRole('link',{name:'Watchlist',exact:true}).first().click();
  await expect(page.locator('main article.lm-card')).toHaveCount(2);
  // A tela de origem também tem dois cartões. Aguarde a série recuperada na watchlist.
  await expect(page).toHaveURL(/\/watchlist$/);
  await expect(page.locator('main article.lm-card').filter({hasText:serie.name})).toBeVisible();
  const filmReads=compactRequests.filter(([kind])=>kind==='/movies/batch');
  assert.deepEqual(filmReads,[['/movies/batch','7']]);
  assert.equal(compactRequests.filter(([kind,...ids])=>kind==='/series/batch' && ids.includes('42')).length,2);
  assert.ok(!compactRequests.some(([, ...ids])=>ids.includes('82')));
  await page.getByRole('button',{name:'Acompanhando (1)'}).click();
  await expect(page.locator('main')).toContainText('Ecos da noite');
  assert.deepEqual(compactRequests.at(-1),['/series/batch','82']);
  // Um sinal recebido em outra aba nunca decide o filme ou o destino da conta atual.
  await page.evaluate(()=>{
    const channel=new BroadcastChannel('lms_filmes_sse_channel');
    channel.postMessage({type:'POPCORN_SESSION',data:{draw:0,movieId:999,link:'/filmes/999'}});
    channel.close();
  });
  await page.getByRole('button',{name:'Ver filme',exact:true}).click();
  await page.waitForURL(origin+'/filmes/7');
  // A navegação anterior ainda pode estar montando a página de detalhes.
  // Isole as métricas da próxima abertura completa da biblioteca.
  await page.goto('about:blank');
  compactTest=false;
  large=true;
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin+'/watchlist');
  await expect(page.locator('main h1')).toContainText('206');
  const cards=page.locator('main article.lm-card');
  await expect(cards).toHaveCount(24);
  await expect(page.locator('main .lm-loading')).toHaveCount(0);
  await expect(cards.first()).toBeInViewport();
  assert.equal(batchCount,1);
  assert.ok(batchIds.length<=40);
  await expect.poll(()=>coverRequests.length).toBeGreaterThan(0);
  assert.ok(coverRequests.some(path=>path.startsWith('/t/p/w185/capa-')),coverRequests.join(', '));
  assert.ok(coverRequests.length<24);
  assert.equal(listReads.filter(path=>path==='/watchlist/movies').length,1);
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(cards).toHaveCount(48);
  assert.equal(batchCount,2);
  assert.ok(batchIds.length<=80);
  const missing = Array.from({length:205},(_,i)=>String(205-i)).find(id=>!batchIds.includes(id));
  await page.locator('main .lm-lib-search input').fill('Longa '+missing);
  await expect(cards.filter({hasText:'Longa '+missing})).toHaveCount(1);
  assert.equal(new Set(batchIds).size,205);
  assert.equal(batchIds.length,205);
  assert.equal(batchCount,6);
  assert.ok(batchPeak<=2);
  const totalAfterSearch=batchCount;
  batchIds.length=batchCount=listReads.length=0;
  await page.goto(origin+'/favoritos?aba=filmes');
  await expect(cards).toHaveCount(24);
  assert.equal(batchCount,1);
  assert.equal(batchIds.length,40);
  assert.equal(listReads.filter(path=>path==='/favorite/movie').length,1);
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(cards).toHaveCount(48);
  assert.equal(batchCount,2);
  assert.equal(new Set(batchIds).size,80);
  console.log({lotesAposBusca:totalAfterSearch,temporadasIniciais:0,temporadasNaAba:seasonCalls.length-1,simultaneas:peak,lotes:batchCount,lotesSimultaneos:batchPeak,errors});
  assert.deepEqual(errors,[]);
} finally {await browser?.close();await server.close();}
