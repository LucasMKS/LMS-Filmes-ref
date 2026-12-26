import { webSession } from './session.mjs';
import {createRequire} from 'node:module';
import {preview} from 'vite';
import {checkRetrospective} from './retrospective.mjs';
import {checkHistory} from './history.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

const {chromium,expect}=createRequire(import.meta.url)('@playwright/test');
const origin='http://127.0.0.1:4191';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4191,strictPort:true}});
const titles=['Noites em Marte','A estação de inverno','O próximo horizonte','Última volta','Jardim de vidro','Quando o céu tocar a terra'];
const report={
  totalMovies:228,totalMoviesRated:196,totalSeries:84,totalEpisodesWatched:413,
  estimatedMinutesSpent:45945,averageMovieRating:7.6,averageSerieRating:8.1,averageRating:7.8,
  years:[2025,2024,2023],
  distribution:[[4,3,1],[5,9,3],[6,21,5],[7,47,17],[8,61,26],[9,36,21],[10,19,11]]
    .map(([bucket,movies,series])=>({bucket,movies,series})),
  recent:titles.map((title,i)=>({title,type:i%3===1?'serie':'movie',id:String(i+1),posterPath:'/'+i+'.jpg',rating:[8.7,9.2,7.5,8.3,9,7.8][i]})),
  library:{watchlist:43,tracking:68,lists:9,items:122}
};
const empty={...report,totalMovies:0,totalMoviesRated:0,totalSeries:0,totalEpisodesWatched:0,estimatedMinutesSpent:0,
  averageMovieRating:0,averageSerieRating:0,averageRating:0,years:[],distribution:[],recent:[],library:{watchlist:0,tracking:0,lists:0,items:0}};
const filtered={...empty,years:report.years,totalMoviesRated:1,totalMovies:1,averageRating:8.3,averageMovieRating:8.3,
  estimatedMinutesSpent:120,distribution:[{bucket:8,movies:1,series:0}],recent:[report.recent[3]],library:report.library};
const episodesOnly={...empty,years:report.years,totalEpisodesWatched:1,estimatedMinutesSpent:45,library:report.library};
const filmRatings=[{movieId:4,rating:8.3,ratedAt:'2025-11-22'},{movieId:1,rating:8.7,ratedAt:'2024-05-20'}];
const errors=[],requests=[];
let failure=false, noHistory=false;
let browser;
mkdirSync('test-results',{recursive:true});
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'pt-BR',timezoneId:'America/Sao_Paulo',serviceWorkers:'block'});
  page.setDefaultTimeout(7000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req=route.request(),url=new URL(req.url());
    if(url.hostname==='image.tmdb.org'){
      const i=Number(url.pathname.split('/').at(-1)[0])||0;
      const [sky,land,sun]=[['#a64628','#3d1721','#ffc475'],['#48778e','#102d45','#c1d6dc'],
        ['#25435c','#0f1623','#eaa760'],['#ac3134','#2a1725','#efdfcc'],['#4b967f','#123238','#c9f1c7'],
        ['#525189','#232242','#d8a7ea']][i];
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 360"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="'+land+'"/><stop offset=".7" stop-color="'+sky+'"/><stop offset="1" stop-color="'+sun+'"/></linearGradient></defs><rect width="240" height="360" fill="url(#a)"/><circle cx="'+(92+i*18)+'" cy="151" r="'+(68-i*5)+'" fill="'+sun+'"/><path fill="'+land+'" d="M0 220L40 199L80 224L103 210L136 221L182 180L240 160V360H0Z"/></svg>'});
    }
    if(url.origin!==origin||req.resourceType()==='eventsource')return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const path=url.pathname.slice(4);
    requests.push(path);
    if(path==='/rate/dashboard/stats'){
      assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],'fake.test');
      if(failure)return route.fulfill({status:503,json:{}});
      const year=url.searchParams.get('year');
      const json=noHistory?empty:year==='2025'?filtered:year==='2023'?episodesOnly:
        year==='2024'?{...report,recent:[
          {...report.recent[0],title:'Item 1',posterPath:null},
          {...report.recent[1],title:'Série #2',posterPath:'/3.jpg'},
          {...report.recent[2],title:'Item 47'},
        ]}:report;
      return route.fulfill({json});
    }
    const items=Object.fromEntries(report.recent.map(item=>[item.id,{id:Number(item.id),title:item.title,name:item.title,
      release_date:'1999-01-01',poster_path:item.posterPath,vote_average:6.3}]));
    const routes={'/rate/movie/user':filmRatings, '/movies/batch':{items,failed:[]},'/series/batch':{items,failed:[]},
      '/watchlist/series':[{serieId:2,status:'COMPLETED',addedAt:'2025-04-03'}]};
    return route.fulfill({json:routes[path]||[]});
  });
  await page.goto(origin+'/estatisticas');
  await page.waitForURL(origin+'/login');
  await page.goto(origin+'/retrospectiva');
  await page.waitForURL(origin+'/login');
  await page.goto(origin+'/historico');
  await page.waitForURL(origin+'/login');
  assert.deepEqual(requests,[]);
  await webSession(page.context(),origin);
  await page.addInitScript(()=>localStorage.setItem('user_data',JSON.stringify({id:7,name:'Lucas',nickname:'Lucas'})));
  await page.goto(origin+'/estatisticas');
  await expect(page.locator('.ds-ring strong')).toHaveText('280');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(requests,['/rate/dashboard/stats']);
  const files=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname).filter(s=>s.includes('/DashboardPage-')));
  const bytes=files.reduce((sum,s)=>sum+gzipSync(readFileSync('dist'+s)).length,0);
  assert.ok(files.length&&bytes<20000);
  await expect(page.locator('.ds-recent>div>a')).toHaveCount(6);
  await page.locator('.ds-recent img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  for(const width of [320,360,390,520,640,768,930,1024,1440]){
    await page.setViewportSize({width,height:width===640?360:950});
    const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.ds-head,.ds-kpis>*,.ds-ticket,.ds-panel,.ds-bars,.ds-split,.ds-library a')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.tagName+'.'+el.className+' '+el.clientWidth+'/'+el.scrollWidth));
    if([320,390,768,1440].includes(width))await page.screenshot({path:'test-results/painel'+width+'.png',fullPage:true});
    assert.ok(await page.locator('.ds-picker button').evaluateAll(buttons=>buttons.every(button=>{
      const range=document.createRange();
      range.selectNodeContents(button);
      return range.getClientRects().length===1;
    })), 'Rótulos em uma linha a '+width+'px');
    if(width===390)await page.screenshot({path:'test-results/painel-mobile.png'});
    assert.deepEqual(overflow,[],String(width)+'px '+overflow);

  }
  const main=page.locator('main');
  await main.getByRole('button',{name:'Como calculamos'}).click();
  await expect(main.locator('#ds-explain')).toContainText('32 reprises');
  await main.getByRole('button',{name:'Fechar explicação'}).click();
  await main.getByRole('button',{name:'Séries',exact:true}).click();
  await expect(page.locator('.ds-bars a').last()).toContainText('11');
  assert.equal(requests.length,1);
  const year=page.getByLabel('Ano das estatísticas');
  await year.selectOption('2024');
  const recent=main.locator('.ds-recent>div>a');
  await expect(recent.locator('strong')).toHaveText([titles[0],titles[1],'Item 47']);
  await expect(recent.first().locator('img')).toHaveAttribute('src',/\/0\.jpg$/);
  await expect(recent.nth(1).locator('img')).toHaveAttribute('src',/\/3\.jpg$/);
  assert.deepEqual(requests.slice(2).sort(),['/movies/batch','/series/batch']);
  await year.selectOption('2023');
  await expect(main).toContainText('Nenhuma avaliação em 2023');
  await expect(main.locator('.ds-time')).toContainText('45min');
  await year.selectOption('2025');
  await expect(main.locator('.ds-split')).toContainText('100%');
  await page.reload();
  await expect(year).toHaveValue('2025');
  await expect(main.getByRole('button',{name:'Séries',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(main.locator('.ds-none')).toBeVisible();
  await expect(main.locator('.ds-split')).toContainText('0%');
  await expect(main.locator('.ds-split')).toContainText('Média —');
  await main.getByRole('button',{name:'Filmes',exact:true}).click();
  await main.getByRole('link',{name:/Ver 1 título com nota de 8/}).click();
  await expect(main.locator('article.lm-card')).toHaveCount(1);
  await expect(main.locator('article.lm-card')).toContainText('Última volta');
  await page.goBack();
  await expect(main.getByRole('button',{name:'Filmes',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(year).toHaveValue('2025');
  await page.goForward();
  await expect(main.locator('article.lm-card')).toHaveCount(1);
  await main.getByRole('button',{name:/Avaliados em 2025/}).click();
  await expect(main.locator('article.lm-card')).toHaveCount(2);
  await main.getByRole('link',{name:'Estatísticas'}).click();
  await expect(page.locator('.ds-ring strong')).toHaveText('280');
  await main.getByRole('link',{name:/Acompanhando/}).click();
  await expect(main.getByRole('button',{name:/Acompanhando/})).toHaveAttribute('aria-pressed','true');
  await page.reload();
  await expect(main.getByRole('button',{name:/Acompanhando/})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Menu da conta'}).click();
  await page.locator('.lm-account-dropdown').getByRole('link',{name:'Perfil',exact:true}).click();
  await main.getByRole('link',{name:'Estatísticas',exact:true}).click();
  await expect(page.locator('.ds-ring strong')).toHaveText('280');
  failure=true;
  await main.getByRole('button',{name:'Atualizar estatísticas'}).click();
  await expect(main.getByRole('alert')).toContainText('última consulta');
  await expect(page.locator('.ds-ring strong')).toHaveText('280');
  await page.reload();
  await expect(main.getByRole('alert')).toBeVisible();
  await expect(main.locator('.ds-ticket')).toHaveCount(0);
  failure=false;
  noHistory=true;
  await main.getByRole('button',{name:'Tentar novamente'}).click();
  await expect(main).toContainText('Sua primeira avaliação');
  await expect(main.locator('.ds-ring')).toHaveCount(0);
  await page.setViewportSize({width:320,height:620});
  await main.getByRole('link',{name:'Explorar filmes'}).click();
  await page.getByRole('button',{name:'Mais',exact:true}).click();
  await page.getByRole('dialog').getByRole('link',{name:'Perfil',exact:true}).click();
  await main.getByRole('link',{name:'Estatísticas',exact:true}).click();
  await expect(main.getByRole('heading',{level:1})).toHaveText('Estatísticas');
  noHistory=false;
  await checkHistory({page,origin,expect,requests,titles});
  await checkRetrospective({page,origin,expect,requests,titles});
  assert.deepEqual(errors,[]);
  console.log('OK painel, 9 larguras, conta, filtros, falhas, 1 consulta na entrada, '+bytes+' bytes gzip (JS e CSS exclusivos)');
} finally { await browser?.close(); await server.close(); }
