import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

export async function checkHistory({page,origin,expect,requests,titles}) {
  const rows=Array.from({length:26},(_,i)=>{
    const type=['movie','watched','episode','serie','season','movie'][i%6];
    const title=titles[[0,1,1,2,3,4][i%6]];
    const day=i<3?17:i<5?16:i<23?17-Math.floor(i/2):2;
    return {
      key:type+'_'+i,type,date:'2025-12-'+String(day).padStart(2,'0')+'T00:02:00',
      mediaId:i===10?'499':i===11?'42':type==='movie'?String(i+1):'42',
      rating:type==='watched'?null:i===5?0:[9.1,8,8.5,7.9,9,8.6][i%6],
      posterPath:i===8||i===10?null:'/'+titles.indexOf(title)+'.jpg',
      title:i===8?null:i===9?'Item 42':i===10?'Série 499':i===11?'Filme #42':
        i===6?'Um título comprido '+'extraordinário'.repeat(16):title,
      season:['season','episode','watched'].includes(type)?i===4?0:1:null,
      episode:['episode','watched'].includes(type)?8:null,
      repeats:i===0?2:0,
    };
  });
  const calls=[];
  const batches=[];
  const batchRoute=/\/api\/(movies|series)\/batch\?/;
  const reply=async route=>{
    const url=new URL(route.request().url());
    batches.push([url.pathname,url.searchParams.get('ids')]);
    const movie=url.pathname==='/api/movies/batch';
    return route.fulfill({json:{items:{42:movie?{id:42,title:'Filme recuperado',poster_path:'/2.jpg'}:
      {id:42,name:'Série recuperada',poster_path:'/3.jpg',genre_ids:[16]}},failed:movie?[]:['499']}});
  };
  await page.route(batchRoute,reply);
  let failNext=true,fail=false,empty=false;
  await page.route('**/api/rate/dashboard/history*',route=>{
    const req=route.request(),params=new URL(req.url()).searchParams;
    assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],'fake.test');
    const type=params.get('type'),year=params.get('year'),cursor=params.get('cursor');
    calls.push({type,year,cursor});
    if (fail || (cursor && failNext)) return route.fulfill({status:503,json:{}});
    const filtered=empty || (year && year!=='2025')?[]:rows.filter(row=>type==='all'||row.type===type);
    const items=cursor?filtered.slice(24):filtered.slice(0,24);
    return route.fulfill({json:{items,years:cursor?[]:[2025,2024],nextCursor:!cursor&&filtered.length>24?'2025-12-02T00:02_watched_23':null}});
  });
  await page.route('**/api/series/42/season/1',route=>route.fulfill({json:{
    name:'Primeira temporada',season_number:1,episodes:Array.from({length:9},(_,i)=>({
      episode_number:i+1,name:'Capítulo '+(i+1),overview:'Uma mensagem muda a missão.',runtime:45,air_date:'2025-02-01',
    })),
  }}));
  await page.setViewportSize({width:1440,height:930});
  await page.goto(origin+'/estatisticas?ano=2025');
  const main=page.getByRole('main');
  const entries=main.locator('.ht-entry');
  const type=main.getByRole('combobox',{name:'Tipo de atividade'});
  const year=main.getByRole('combobox',{name:'Ano do histórico'});
  await expect(main.getByRole('link',{name:'Ver avaliações'})).toHaveAttribute('href','/avaliados?tipo=todos&anoAvaliacao=2025');
  await expect(main.getByRole('link',{name:'Ver histórico'})).toHaveAttribute('href','/historico?ano=2025');
  await main.getByRole('link',{name:/Episódios vistos?/}).click();
  await expect(type).toHaveValue('vistos');
  await expect(year).toHaveValue('2025');
  await expect(entries).toHaveCount(5);
  assert.deepEqual(calls[0],{type:'watched',year:'2025',cursor:null});
  await expect(entries.first()).toHaveAttribute('href','/series/42/season/1#episodio-8');
  await entries.first().click();
  await expect(page.locator('#episodio-8')).toBeFocused();
  await expect(page.locator('#episodio-8')).toBeInViewport();
  // A volta exibe o cache antes de concluir a revalidação. Meça a recarga separadamente.
  const revalidated=page.waitForResponse('**/api/rate/dashboard/history*');
  await page.goBack();
  await revalidated;
  await expect(entries).toHaveCount(5);
  requests.length=0;
  calls.length=0;
  await page.reload();
  await expect(entries).toHaveCount(5);
  await expect(type).toHaveValue('vistos');
  await expect(year).toHaveValue('2025');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(requests,[]);
  assert.deepEqual(batches,[]);
  assert.equal(calls.length,1);
  const files=await page.evaluate(()=>performance.getEntriesByType('resource').map(i=>new URL(i.name).pathname).filter(s=>s.includes('/HistoryPage-')));
  const bytes=files.reduce((sum,s)=>sum+gzipSync(readFileSync('dist'+s)).length,0);
  assert.ok(files.length && bytes<15000);
  await main.getByRole('link',{name:'Limpar filtros'}).click();
  await expect(entries).toHaveCount(24);
  await expect(entries.first()).toContainText('2 reprises');
  await expect(entries.first()).toHaveAttribute('href','/filmes/1');
  await expect(entries.nth(3)).toHaveAttribute('href','/series/42');
  await expect(entries.nth(4)).toContainText('Especiais');
  await expect(entries.nth(4)).toHaveAttribute('href','/series/42/season/0');
  await expect(entries.nth(5)).toContainText('0,0');
  await expect(entries.nth(8)).toContainText('Série recuperada');
  await expect(entries.nth(8).locator('img')).toHaveAttribute('src',/\/3\.jpg$/);
  await expect(entries.nth(9)).toContainText('Série recuperada');
  await expect(entries.nth(10)).toContainText('Série #499');
  await expect(entries.nth(10).locator('.lm-missing')).toHaveCount(1);
  await expect(entries.nth(11)).toContainText('Filme recuperado');
  await expect(entries.nth(11).locator('img')).toHaveAttribute('src',/\/4\.jpg$/);
  assert.deepEqual(batches.slice().sort(),[['/api/movies/batch','42'],['/api/series/batch','42,499']]);
  await expect(main.locator('time').first()).toContainText('17 de dezembro de 2025');
  for(const width of [320,360,375,390,520,640,761,930,1024,1440]){
    await page.setViewportSize({width,height:width===640?360:900});
    const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.ht-entry,.ht-top,.ht-tools,.ht-info,.ht-day')]
      .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className+' '+el.clientWidth+'/'+el.scrollWidth));
    assert.deepEqual(overflow,[],String(width)+'px '+overflow);
    if (width>760) {
      const dateHeight=await main.locator('time').first().evaluate(el=>el.getBoundingClientRect().height);
      assert.ok(dateHeight<=65,'Data em duas linhas a '+width+'px');
    }
    if([320,390,761,1440].includes(width)) {
      await page.screenshot({path:'test-results/historico'+width+'.png'});
    }
  }
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  const retry=main.getByRole('button',{name:'Tentar novamente'});
  await expect(retry).toBeVisible();
  await expect(entries).toHaveCount(24);
  failNext=false;
  await retry.click();
  await expect(entries).toHaveCount(26);
  assert.equal(batches.length,2);
  await expect(main.locator('time[datetime="2025-12-02"]')).toHaveCount(1);
  assert.equal(calls.at(-1).cursor,'2025-12-02T00:02_watched_23');
  await year.selectOption('2024');
  await expect(main).toContainText('Nenhuma atividade');
  await main.getByRole('link',{name:'Ver todo o histórico'}).click();
  await expect(entries).toHaveCount(24);
  fail=true;
  await type.selectOption('temporadas');
  await expect(main.getByRole('alert')).toBeVisible();
  fail=false;
  await retry.click();
  await expect(entries).toHaveCount(4);
  assert.equal(calls.at(-1).type,'season');
  await page.setViewportSize({width:390,height:800});
  await type.selectOption('episodios');
  await expect(entries.first()).toContainText('Episódio avaliado');
  await year.selectOption('2025');
  await expect(main.getByRole('link',{name:'Estatísticas'})).toHaveAttribute('href','/estatisticas?ano=2025');
  await page.screenshot({path:'test-results/historico-filtro.png'});
  const profileRoute='**/api/rate/preferences';
  const hideAnimation=route=>route.fulfill({json:{hiddenGenres:[16],hideRated:false,hideHighlights:false,reduceMotion:false}});
  await page.route(profileRoute,hideAnimation);
  batches.length=0;
  await page.reload();
  await expect(main).toContainText('estão ocultos');
  await expect(entries).toHaveCount(0);
  assert.deepEqual(batches,[['/api/series/batch','42']]);
  await page.unroute(profileRoute,hideAnimation);
  await page.unroute(batchRoute,reply);
  empty=true;
  await main.getByRole('link',{name:'Limpar filtros'}).click();
  await expect(main).toContainText('Seu histórico começa aqui');
  await main.getByRole('link',{name:'Estatísticas'}).click();
  await page.getByRole('button',{name:'Mais',exact:true}).click();
  await page.getByRole('dialog').getByRole('link',{name:'Perfil',exact:true}).click();
  await main.getByRole('link',{name:'Histórico',exact:true}).click();
  await expect(main).toContainText('Seu histórico começa aqui');
  console.log('OK histórico, 10 larguras, filtros, episódios, paginação, recuperação, 1 consulta na entrada, '+bytes+' bytes gzip exclusivos');
}
