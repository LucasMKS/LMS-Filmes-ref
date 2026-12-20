import { webSession } from './session.mjs';
import {createRequire} from 'node:module';
import {preview} from 'vite';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

const {chromium,expect}=createRequire(import.meta.url)('@playwright/test');
const origin='http://127.0.0.1:4192';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4192,strictPort:true}});
const names=['Órbita de Saturno','Bandeira verde','A última estação','Sinais no horizonte','Ponto de fuga',
  'A cidade submersa','Quatro verões','Sol da meia-noite','Viagem ao desconhecido','Um novo dia','Vento do norte','Horizonte azul'];
const refs=[
  {id:201,title:'Entre as estrelas',rating:9.5,favorite:true},
  {id:202,title:'Na curva final',rating:null,favorite:true},
  {id:203,title:'Além do tempo',rating:8.1,favorite:false},
];
function pick(i) {
  return {id:i+1,title:i===14?'Título de teste '+'muitocomprido'.repeat(18):names[i%names.length]+(i>=12?' II':''),
    releaseDate:'2024-05-01',posterPath:i===11?null:'/p'+i+'.jpg',backdropPath:'/b'+i+'.jpg',
    voteAverage:[8.6,7.8,6.5][i%3],genreIds:[[878,18],[28],[18]][i%3],
    referenceIds:i===0?[201,203]:[refs[i%3].id]};
}
const items=Array.from({length:29},(_,i)=>pick(i));
const seeds=[],errors=[],calls=[],writes=[],other=[];
let saveFailure=false;
const settings={movie:{genres:{},feedback:[]},serie:{genres:{},feedback:[]}};
let browser,fail=false,failNext=true,popular=false,partial=false,empty=false;
function art(path) {
  const i=Number(path.match(/(\d+)[.]jpg/)?.[1]||0);
  const wide=path.includes('/b');
  const [sky,land,sun]=[['#994f2d','#101528','#ffcd80'],['#ed6846','#240d1c','#ffdc7e'],
    ['#5796a0','#0b2032','#d5e1d2'],['#3c5479','#11162a','#b5acdf'],['#bd5840','#35142c','#ffbf7d'],
    ['#34909a','#082538','#bce4d9'],['#dba469','#4c2f32','#f2dd8d']][i%7];
  const w=wide?1000:240,h=360,x=wide?701:120;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'"><defs>'+
    '<linearGradient id="sky" x2="0" y2="1"><stop stop-color="'+land+'"/><stop offset=".76" stop-color="'+sky+'"/><stop offset="1" stop-color="'+sun+'"/></linearGradient>'+
    '<radialGradient id="light" cx=".35" cy=".22" r=".75"><stop stop-color="'+sun+'"/><stop offset=".6" stop-color="'+sky+'"/><stop offset="1" stop-color="'+land+'"/></radialGradient></defs>'+
    '<rect width="100%" height="100%" fill="url(#sky)"/>'+
    Array.from({length:wide?80:24},(_,n)=>'<circle cx="'+n*167%w+'" cy="'+n*61%220+'" r="'+(n%3===0?1:.55)+'" fill="white" opacity=".72"/>').join('')+
    '<g transform="translate('+x+' '+(wide?147:149)+') rotate(-19)">'+
    '<circle r="'+(wide?101:65)+'" fill="'+(i%3===0?'url(#light)':sun)+'"/>'+
    (i%3===0?'<path d="M-92 -17C-352 3 -253 31 0 21S319 -15 94 -17 Q344 -6 0 8T-92 -17Z" fill="'+sun+'" opacity=".8"/>':'')+'</g>'+
    '<path d="M0 290L'+w*.45+' 216L'+w*.59+' 263L'+w*.83+' 202L'+w+' 241V360H0Z" fill="'+land+'" opacity=".52"/>'+
    '<path d="M0 268L'+w*.3+' 252L'+w*.7+' 310L'+w+' 248V360H0Z" fill="'+land+'"/></svg>';
}
mkdirSync('test-results',{recursive:true});
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:960},locale:'pt-BR',timezoneId:'America/Sao_Paulo',serviceWorkers:'block'});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req=route.request(),url=new URL(req.url());
    if(url.hostname==='image.tmdb.org')return route.fulfill({contentType:'image/svg+xml',body:art(url.pathname)});
    if(url.origin!==origin||req.resourceType()==='eventsource')return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const path=url.pathname.slice(4);
    if(path==='/rate/recommendations'){
      const type=url.searchParams.get('type'),number=Number(url.searchParams.get('page'));
      calls.push([type,number]);
      seeds.push(url.searchParams.get('seed'));
      assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],'fake.test');
      assert.deepEqual([...url.searchParams.keys()].sort(),['page','seed','type']);
      if(fail || (number===2&&failNext))return route.fulfill({status:502,json:{}});
      const list=empty?[]:number===1?items.slice(0,18):items.slice(17);
      return route.fulfill({json:{items:popular?list.map(item=>({...item,referenceIds:[]})):list,
        settings:settings[type],references:popular?[]:refs,popular,partial,nextPage:!empty&&number===1?2:null}});
    }
    if(path.startsWith('/rate/recommendations/')){
      assert.equal(req.method(),'PUT');
      assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],'fake.test');
      if(saveFailure)return route.fulfill({status:503,json:{}});
      const prefs=settings[url.searchParams.get('type')],body=req.postDataJSON();
      if(path.endsWith('/genres'))prefs.genres=body;
      else{
        prefs.feedback=prefs.feedback.filter(i=>i.id!==body.id);
        if(body.choice!=='normal')prefs.feedback.unshift(body);
      }
      return route.fulfill({json:prefs});
    }
    if(req.method()!=='GET'){
      const body=req.postDataJSON();
      writes.push([req.method(),path,body]);
      return route.fulfill({json:{isFavorite:true,isWatchlist:true,status:'PLAN_TO_WATCH'}});
    }
    other.push(path);
    if(path.endsWith('/popular'))return route.fulfill({json:{total_pages:1,results:[]}});
    return route.fulfill({json:[]});
  });
  await page.goto(origin+'/para-voce');
  await page.waitForURL(origin+'/login');
  assert.equal(calls.length,0);
  await webSession(page.context(),origin);
  await page.evaluate(()=>localStorage.setItem('user_data',JSON.stringify({id:7,name:'Lucas',nickname:'Lucas'})));
  await page.goto(origin+'/para-voce');
  const main=page.getByRole('main');
  const cards=main.locator('.rc-card');
  const hero=main.getByRole('region',{name:'Sugestão em destaque'});
  const genre=main.getByRole('combobox',{name:'Gênero'});
  const score=main.getByRole('combobox',{name:'Nota mínima do TMDB'});
  await expect(hero).toContainText('Órbita de Saturno');
  await expect(hero).toContainText('9,5');
  await expect(hero.locator('.rc-reason')).toHaveAttribute('href','/filmes/201');
  await expect(cards).toHaveCount(12);
  await page.waitForLoadState('networkidle');
  assert.deepEqual(calls,[['movie',1]]);
  assert.deepEqual(other,[]);
  const files=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname).filter(p=>p.includes('/RecommendationsPage-')));
  const bytes=files.reduce((n,path)=>n+gzipSync(readFileSync('dist'+path)).length,0);
  assert.ok(files.length&&bytes<15000);
  for(const width of [320,360,390,412,520,640,701,768,960,1024,1440]){
    await page.setViewportSize({width,height:width===640?360:940});
    const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.rc-top,.rc-tools,.rc-feature,.rc-story,.rc-buttons,.rc-card,.rc-cycle')]
      .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className+' '+el.clientWidth+'/'+el.scrollWidth));
    assert.deepEqual(overflow,[],String(width)+'px '+overflow);
    if([320,390,701,1024,1440].includes(width))await page.screenshot({path:'test-results/para-voce'+width+'.png'});
  }
  await hero.getByRole('button',{name:'Próxima sugestão'}).click();
  await expect(hero).toContainText('Você favoritou Na curva final');
  await hero.getByRole('button',{name:'Sugestão anterior'}).click();
  await expect(hero.getByRole('link',{name:'Ver detalhes'})).toHaveAttribute('href','/filmes/1');
  await hero.getByRole('button',{name:/Favoritar/}).click();
  await expect(hero.getByRole('button',{name:/Remover dos favoritos/})).toHaveAttribute('aria-pressed','true');
  await hero.getByRole('button',{name:/Adicionar à watchlist/}).click();
  await expect(hero.getByRole('button',{name:/Remover da watchlist/})).toHaveAttribute('aria-pressed','true');
  assert.deepEqual(writes,[['POST','/favorite/movie',{movieId:1,favorite:true}],['PATCH','/watchlist/movie/status',{movieId:1,status:'PLAN_TO_WATCH'}]]);
  const dialog=page.getByRole('dialog');
  const actions=async scope=>{
    await scope.getByRole('button',{name:/Opções de recomendação/}).click();
    await expect(dialog).toBeVisible();
  };
  const hide=async scope=>{
    await actions(scope);
    await dialog.getByRole('button',{name:/Ocultar sugestão/}).click();
  };
  await hide(cards.first());
  await expect(cards.first()).toContainText(names[2]);
  await page.getByRole('button',{name:'Desfazer'}).click();
  await expect(cards.first()).toContainText(names[1]);
  await hide(cards.first());
  await expect(main.getByRole('button',{name:/Restaurar ocultos/})).toBeVisible();
  await genre.selectOption('878');
  await score.selectOption('8');
  assert.match(page.url(),/genero=878&nota=8/);
  await expect(cards).toHaveCount(5);
  assert.equal(calls.length,1);
  await page.reload();
  await expect(genre).toHaveValue('878');
  await expect(score).toHaveValue('8');
  await main.getByRole('button',{name:'Limpar filtros'}).click();
  await expect(cards.first()).toContainText(names[2]);
  await main.getByRole('button',{name:/Restaurar ocultos/}).click();
  await expect(cards.first()).toContainText(names[1]);
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  await expect(cards).toHaveCount(17);
  assert.equal(calls.length,2);
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  const retry=main.getByRole('button',{name:'Tentar novamente'});
  await expect(retry).toBeVisible();
  await expect(cards).toHaveCount(17);
  failNext=false;
  await retry.click();
  await expect(cards).toHaveCount(28);
  assert.equal(new Set(await cards.locator('.lm-title').evaluateAll(links=>links.map(a=>a.href))).size,28);
  assert.equal(seeds.at(-1),seeds.at(-3));
  assert.deepEqual(calls.slice(-2),[['movie',2],['movie',2]]);
  await page.evaluate(()=>window.scrollTo(0,0));
  await hide(hero);
  await expect(hero).toContainText(names[1]);
  await main.getByRole('link',{name:'Séries',exact:true}).click();
  await expect(hero).toContainText(names[0]);
  await expect(hero.locator('.rc-reason')).toHaveAttribute('href','/series/201');
  await expect(page.getByRole('combobox',{name:'Buscar em'})).toHaveValue('series');
  await expect(main.getByRole('button',{name:/Restaurar ocultos/})).toHaveCount(0);
  await cards.first().getByRole('button',{name:/Adicionar à watchlist/}).click();
  await expect(cards.first().getByRole('button',{name:/Remover da watchlist/})).toHaveAttribute('aria-pressed','true');
  assert.deepEqual(writes.at(-1),['PATCH','/watchlist/serie/status',{serieId:2,status:'PLAN_TO_WATCH'}]);
  await main.getByRole('link',{name:'Filmes',exact:true}).click();
  await expect(hero).toContainText(names[1]);
  await page.evaluate(()=>localStorage.setItem('user_data',JSON.stringify({id:8,name:'Outro',nickname:'Outro'})));
  popular=true;
  await page.reload();
  await expect(main).toContainText('Comece pelos populares');
  await expect(hero).toContainText(names[0]);
  await expect(main.locator('.rc-reason')).toHaveCount(0);
  await expect(main.getByRole('button',{name:/Restaurar ocultos/})).toHaveCount(0);
  popular=false;
  fail=true;
  await page.reload();
  await expect(main.getByRole('alert')).toBeVisible();
  fail=false;
  partial=true;
  await retry.click();
  await expect(main).toContainText('Algumas referências');
  await expect(cards).toHaveCount(12);
  partial=false;
  empty=true;
  await page.reload();
  await expect(main).toContainText('Nenhuma nova sugestão');
  await expect(main.getByRole('link',{name:'Explorar filmes'})).toHaveAttribute('href','/filmes');
  empty=false;
  await main.getByRole('button',{name:/Atualizar sugestões/}).click();
  await expect(hero).toContainText(names[0]);
  await page.setViewportSize({width:390,height:840});
  await page.getByRole('button',{name:'Mais',exact:true}).click();
  await page.getByRole('dialog').getByRole('link',{name:'Para você'}).click();
  const before=calls.length;
  await page.goto(origin+'/series');
  await page.waitForLoadState('networkidle');
  assert.equal(calls.length,before);
  await expect(main.getByRole('link',{name:'Para você'})).toHaveAttribute('href','/para-voce?tipo=series');
  for(const width of [320,390,800,820,961,1024,1440]) {
    await page.setViewportSize({width,height:860});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    assert.ok(overflow<=1,'Catálogo a '+width+'px');
    if([320,961].includes(width))await page.screenshot({path:'test-results/catalogo-sugestoes'+width+'.png'});
  }
  await main.getByRole('link',{name:'Para você'}).click();
  await expect(hero).toContainText(names[0]);
  await page.getByRole('button',{name:'Menu da conta'}).click();
  await page.locator('.lm-account-dropdown').getByRole('link',{name:'Para você'}).click();
  await expect(main.getByRole('link',{name:'Filmes',exact:true})).toHaveAttribute('aria-current','page');
  await page.addInitScript(()=>{
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if (key.startsWith('lms:ocultos:')) throw new Error('storage bloqueado');
      return save.call(this,key,value);
    };
  });
  await page.goto(origin+'/para-voce?tipo=series');
  await expect(hero).toContainText(names[0]);
  await hide(hero);
  await expect(main).toContainText('bloqueou o armazenamento');
  await expect(hero).toContainText(names[1]);
  await page.reload();
  await expect(hero).toContainText(names[0]);
  await page.setViewportSize({width:320,height:789});
  await main.getByRole('button',{name:'Como funciona'}).click();
  await expect(main.locator('#rc-info')).toBeVisible();
  await main.getByRole('button',{name:'Como funciona'}).click();
  await genre.selectOption('10762');
  await expect(main).toContainText('Nenhum título com esses filtros');
  await main.getByRole('button',{name:'Limpar filtros'}).click();
  await expect(cards).toHaveCount(12);
  await hero.getByRole('button',{name:'Próxima sugestão'}).click();
  await expect(hero).toContainText(names[1]);
  await page.screenshot({path:'test-results/para-voce-series.png'});
  const edit=main.getByRole('button',{name:'Personalizar'});
  const save=dialog.getByRole('button',{name:'Salvar alterações'});
  await page.setViewportSize({width:1440,height:930});
  await page.goto(origin+'/para-voce');
  await edit.click();
  const animation=dialog.getByRole('combobox',{name:'Animação',exact:true});
  await animation.selectOption('less');
  await dialog.getByRole('combobox',{name:'Ação',exact:true}).selectOption('more');
  await dialog.getByRole('combobox',{name:'Terror',exact:true}).selectOption('never');
  for(const width of [1440,768,390,320,640]) {
    await page.setViewportSize({width,height:width===640?360:840});
    const overflow=await dialog.evaluate(el=>[el,...el.querySelectorAll('label, footer,.rp-list')].filter(a=>a.scrollWidth>a.clientWidth+1).map(a=>a.nodeName));
    assert.deepEqual(overflow,[],width+'px '+overflow);
    if (width===390 || width===1440) await page.screenshot({path:'test-results/personalizar'+width+'.png'});
  }
  await page.setViewportSize({width:390,height:840});
  saveFailure=true;
  await save.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(animation).toHaveValue('less');
  saveFailure=false;
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(hero).toContainText(names[1]);
  await page.reload();
  await edit.click();
  await expect(animation).toHaveValue('less');
  await dialog.getByRole('button',{name:'Fechar'}).click();
  await main.getByRole('link',{name:'Séries',exact:true}).click();
  await edit.click();
  await expect(animation).toHaveValue('normal');
  await dialog.getByRole('button',{name:'Fechar'}).click();
  await actions(hero);
  await page.screenshot({path:'test-results/escolhas390.png'});
  await dialog.getByRole('button',{name:/Mostrar mais como este/}).click();
  await expect(dialog).toHaveCount(0);
  await actions(cards.first());
  await dialog.getByRole('button',{name:/Não tenho interesse/}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await edit.click();
  await dialog.getByRole('button',{name:'Títulos (2)'}).click();
  await expect(dialog).toContainText('Não tenho interesse');
  await dialog.getByRole('button',{name:/Desfazer/}).first().click();
  await expect(dialog.getByRole('button',{name:'Títulos (1)'})).toBeVisible();
  await dialog.getByRole('button',{name:'Fechar'}).click();
  await main.getByRole('link',{name:'Filmes',exact:true}).click();
  await edit.click();
  await expect(animation).toHaveValue('less');
  await dialog.getByRole('button',{name:'Fechar'}).click();
  await page.goto(origin+'/para-voce?genero=27');
  await expect(main).toContainText('Você escolheu não receber sugestões de Terror');
  await expect(main.getByRole('button',{name:'Ver mais sugestões'})).toHaveCount(0);
  await main.getByRole('button',{name:'Rever preferência'}).click();
  await dialog.getByRole('button',{name:'Restaurar padrão'}).click();
  await save.click();
  await expect(main).toContainText('Nenhum título com esses filtros');
  await main.getByRole('button',{name:'Limpar filtros'}).click();
  await expect(hero).toContainText(names[0]);
  const beforeChange=seeds.at(-1);
  await main.getByRole('button',{name:'Variar sugestões'}).click();
  await expect(hero).toContainText(names[0]);
  assert.notEqual(seeds.at(-1),beforeChange);
  assert.deepEqual(errors,[]);
  console.log('OK recomendações, 11 larguras, 1 consulta direta, '+bytes+' bytes gzip exclusivos');
} finally { await browser?.close(); await server.close(); }
