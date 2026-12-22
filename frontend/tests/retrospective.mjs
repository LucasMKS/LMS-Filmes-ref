import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export async function checkRetrospective({page,expect,origin,requests,titles}) {
  const report={
    year:2025,years:[2025,2024,2023,2022,2021],movies:126,series:24,watched:327,movieReplays:9,
    estimatedMinutes:30915,averageRating:8.2,activeDays:154,longestStreak:12,streakStart:'2025-05-29',
    months:[32,25,41,38,44,62,70,29,24,39,41,32].map((activities,i)=>({month:i+1,activities,activeDays:i===6?22:12})),
    bestRated:titles.slice(0,3).map((title,i)=>({id:String(i+1),type:i===1?'serie':'movie',title,posterPath:'/'+i+'.jpg',rating:[10,9.7,9.2][i]})),
    mostWatched:[{id:'2',title:titles[1],posterPath:'/1.jpg',episodes:86},
      {id:'7',title:null,posterPath:null,episodes:59},
      {id:'64203',title:null,posterPath:null,episodes:41}],
  };
  const empty={...report,activeDays:0,bestRated:[],mostWatched:[],averageRating:null,years:[]};
  const series=report.bestRated[1];
  const legacySeries=[
    {...series,id:'245927',title:'Item 245927'},
    {...series,id:'71',title:'Item 47'},
    {...series,id:'72',title:'Série de inverno'},
  ];
  await page.route(/\/api\/series\/(245927|71|72)\/season\/1$/,route=>route.fulfill({
    json:{episodes:[{episode_number:1,name:'Estreia'}]},
  }));
  const topRated=[
    ...report.bestRated, {id:'4',type:'movie',title:titles[3],posterPath:'/3.jpg',rating:9},
    {...series,type:'season',season:2,rating:9.8},
    {...series,type:'season',season:0,rating:8.9},
    {...series,type:'episode',season:2,episode:4,rating:10},
    {...series,type:'episode',season:2,episode:5,rating:9.5},
    {...series,type:'episode',season:3,episode:2,rating:9.3},
  ];
  const seasons=[];
  await page.route(/\/api\/series\/2\/season\/\d+$/,route=>{
    const number=Number(route.request().url().split('/').at(-1));
    seasons.push(number);
    if(number===3)return route.fulfill({status:503,json:{}});
    return route.fulfill({json:{poster_path:number===2?'/4-season.jpg':'/5-specials.jpg',
      episodes:[{episode_number:4,name:'Um último encontro'},{episode_number:5,name:'Ao nascer de um novo dia'}]}});
  });
  const calls=[];
  const batches=[];
  const longTitle='Uma história extraordinária '.repeat(8).trim();
  await page.route(/\/api\/(movies|series)\/batch\?/,route=>{
    const url=new URL(route.request().url());
    const ids=url.searchParams.get('ids').split(',');
    const movie=url.pathname==='/api/movies/batch';
    batches.push([movie?'movies':'series',url.searchParams.get('view'),...ids]);
    const catalog=movie?{
      64203:{id:64203,title:'Filme com mesmo ID',poster_path:'/2-filme.jpg'},
    }:{
      2:{id:2,name:titles[1],poster_path:'/1.jpg',genre_ids:[16]},
      245927:{id:245927,name:'Paradise',poster_path:'/4-remote.jpg'},
      7:{id:7,name:longTitle,poster_path:'/3.jpg'},
      64203:{id:64203,name:'MasterChef Brasil',poster_path:'/dUGrZEqNoI5sfXwkkBdlDqTKsGo.jpg'},
      8:{id:8,name:'Título remoto',poster_path:'/5.jpg'},
      9:{id:9,name:'Nome recuperado',poster_path:'/3-remota.jpg'},
    };
    const items=Object.fromEntries(ids.filter(id=>catalog[id]).map(id=>[id,catalog[id]]));
    return route.fulfill({json:{items,failed:ids.filter(id=>!catalog[id])}});
  });
  let failure=false,first=true;
  await page.route('**/api/rate/dashboard/retrospective*',route=>{
    const req=route.request();
    const year=new URL(req.url()).searchParams.get('year');
    calls.push(year);
    assert.equal(req.headers().authorization,undefined);
      assert.equal(req.headers()['x-lms-session'],'fake.test');
    if(failure)return route.fulfill({status:503,json:{}});
    if(!first)return route.fulfill({json:empty});
    const json=year==='2024'?{...report,year:2024,bestRated:[],movies:0,series:0,averageRating:null,estimatedMinutes:45,
      mostWatched:[{id:'4',title:null,posterPath:null,episodes:41},
        {id:'8',title:'Título local',posterPath:' ',episodes:31},
        {id:'9',title:' ',posterPath:'/4-local.jpg',episodes:19}]}:
      year==='2023'?{...report,year:2023,mostWatched:[],movies:1,watched:0,estimatedMinutes:0,
        bestRated:[{id:'64203',type:'movie',title:null,posterPath:null,rating:10}]}:
      year==='2022'?{...empty,year:2022,years:report.years,activeDays:1,movies:0,series:0,watched:0,estimatedMinutes:0,
        topRated:[{...series,type:'episode',season:0,episode:1,rating:9}]}:
      year==='2021'?{...report,year:2021,bestRated:legacySeries,
        mostWatched:[{id:'245927',title:'Item #245927',posterPath:'/1.jpg',episodes:4}],topRated:[
        ...legacySeries,{...legacySeries[0],type:'season',season:1,title:'Série 245927'},
        ...legacySeries.map(item=>({...item,type:'episode',season:1,episode:1})),
      ]}:
      year==='2020'?{...empty,year:2020,years:report.years}:{...report,topRated};
    return route.fulfill({json});
  });
  const main=page.getByRole('main');
  const button=name=>main.getByRole('button',{name,exact:true});
  const year=main.getByRole('combobox',{name:'Ano da retrospectiva'});
  const poster=button('Baixar pôster');
  const tab=name=>main.getByRole('tab',{name,exact:true});
  const ranks=main.locator('.yr-rank a');
  const current=step=>expect(button(step)).toHaveAttribute('aria-current','step');
  await page.goto(origin+'/estatisticas?ano=2025');
  const link=main.getByRole('link',{name:'Ver retrospectiva 2025'});
  await expect(link).toHaveAttribute('href','/retrospectiva?ano=2025');
  requests.length=0;
  await link.click();
  await current('Resumo');
  await expect(main).toContainText('515 h 15 min');
  assert.deepEqual(calls,['2025']);
  await page.reload();
  await expect(year).toHaveValue('2025');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(requests,[]);
  assert.deepEqual(batches,[]);
  assert.deepEqual(calls,['2025','2025']);
  assert.ok(await page.evaluate(()=>!performance.getEntriesByType('resource').some(e=>e.name.includes('/yearPoster-'))));
  for (const width of [320,360,390,490,640,701,800,960,1440]) {
    await page.setViewportSize({width,height:width===390?844:940});
    for(const step of ['Resumo','Notas','Séries','Ritmo']) {
      await button(step).click();
      await current(step);
      if(step==='Séries')await expect(main.locator('.yr-rank strong').last()).toHaveText('MasterChef Brasil');
      if(step==='Notas'){
        await expect(tab('Filmes')).toHaveAttribute('aria-selected','true');
        await expect(ranks.locator('strong')).toHaveText([titles[0],titles[2],titles[3]]);
      }
      const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.yr-head,.yr-book,.yr-stage,.yr-chart,.yr-tabs,.yr-rank,.yr-controls,.yr-actions')]
        .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className));
      assert.deepEqual(overflow,[],step+' a '+width+'px');
      if([390,1440].includes(width)||step==='Resumo'&&[320,701].includes(width)){
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.screenshot({path:'test-results/ano-'+step+'-'+width+'.png'});
      }
    }
  }
  await expect(main.locator('.yr-month')).toContainText('Julho');
  const swipe=(dx,dy)=>main.locator('.yr-stage').evaluate((target,[x,y])=>{
    const point=(clientX,clientY)=>new Touch({identifier:1,target,clientX,clientY});
    target.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[point(120,140)]}));
    target.dispatchEvent(new TouchEvent('touchend',{bubbles:true,changedTouches:[point(120+x,140+y)]}));
  },[dx,dy]);
  await swipe(60,115);
  await current('Ritmo');
  await swipe(100,5);
  await current('Séries');
  await swipe(-100,0);
  await current('Ritmo');
  await main.getByRole('button',{name:/Janeiro,/}).click();
  await expect(main.locator('.yr-month')).toContainText('32 atividades');
  await button('Rever').click();
  await current('Resumo');
  await page.keyboard.press('ArrowRight');
  await current('Notas');
  assert.deepEqual(seasons,[]);
  await expect(ranks.first()).toHaveAttribute('href','/filmes/1');
  await tab('Séries').click();
  await expect(ranks).toHaveCount(1);
  await expect(ranks).toHaveAttribute('href','/series/2');
  await expect(ranks).toContainText('9,7');
  await page.keyboard.press('ArrowRight');
  await current('Notas');
  await expect(tab('Temporadas')).toBeFocused();
  await expect(ranks.first()).toContainText('Temporada 2');
  await expect(ranks.first()).toHaveAttribute('href','/series/2/season/2');
  await expect(ranks.last()).toContainText('Especiais');
  await expect(ranks.last()).toHaveAttribute('href','/series/2/season/0');
  await expect(ranks.first().locator('img')).toHaveAttribute('src',/4-season[.]jpg$/);
  await expect(ranks.last().locator('img')).toHaveAttribute('src',/5-specials[.]jpg$/);
  await page.keyboard.press('End');
  await expect(tab('Episódios')).toBeFocused();
  await expect(ranks).toHaveCount(3);
  await expect(ranks.first()).toHaveAttribute('href','/series/2/season/2#episodio-4');
  await expect(ranks.first().locator('strong')).toHaveText('Um último encontro');
  await expect(ranks.first().locator('em')).toHaveText(titles[1]);
  await expect(ranks.nth(1)).toContainText('Ao nascer de um novo dia');
  await expect(ranks.nth(1)).toContainText('T2 · E5');
  await expect(ranks.last()).toContainText('T3 · E2');
  await expect(ranks.last()).toHaveAttribute('href','/series/2/season/3#episodio-2');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(seasons.slice().sort(),[0,2,3]);
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:width===390?844:940});
    assert.equal(await main.locator('.yr-rank').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await page.screenshot({path:'test-results/ano-episodios-'+width+'.png'});
  }
  await page.keyboard.press('Home');
  await expect(tab('Filmes')).toBeFocused();
  await button('Avançar').click();
  await current('Séries');
  await expect(ranks.locator('strong')).toHaveText([titles[1],longTitle,'MasterChef Brasil']);
  await expect(ranks.nth(1).locator('img')).toHaveAttribute('src',/\/3\.jpg$/);
  await expect(ranks.last()).toHaveAttribute('href','/series/64203');
  await expect(ranks.last()).toContainText('41 episódios');
  await expect(ranks.last().locator('img')).toHaveAttribute('src',/\/dUGrZEqNoI5sfXwkkBdlDqTKsGo\.jpg$/);
  assert.deepEqual(batches,[['series','card','7','64203']]);
  await button('Resumo').click();
  const waiting=page.waitForEvent('download');
  await poster.click();
  const download=await waiting;
  assert.equal(download.suggestedFilename(),'LMS-Filmes-2025.png');
  const path='test-results/poster-2025.png';
  await download.saveAs(path);
  const file=readFileSync(path);
  assert.equal(file.readUInt32BE(16),1080);
  assert.equal(file.readUInt32BE(20),1350);
  assert.equal(calls.length,2);
  await year.selectOption('2024');
  await expect(main.locator('.yr-summary')).toContainText('45 min');
  await expect(button('Notas')).toHaveCount(0);
  await expect(main.getByRole('link',{name:'Histórico de 2024'})).toHaveAttribute('href','/historico?ano=2024');
  await button('Séries').click();
  await expect(ranks.locator('strong')).toHaveText(['Série #4','Título local','Nome recuperado']);
  await expect(ranks.first()).toHaveAttribute('href','/series/4');
  await expect(ranks.nth(1).locator('img')).toHaveAttribute('src',/\/5\.jpg$/);
  await expect(ranks.last().locator('img')).toHaveAttribute('src',/\/4-local\.jpg$/);
  assert.deepEqual(batches.at(-1),['series','card','4','8','9']);
  await year.selectOption('2023');
  await expect(main.locator('.yr-summary')).toContainText('154 dias');
  await expect(button('Séries')).toHaveCount(0);
  await button('Notas').click();
  await expect(ranks).toContainText('Filme com mesmo ID');
  await expect(ranks).toHaveAttribute('href','/filmes/64203');
  assert.deepEqual(batches.at(-1),['movies','card','64203']);
  await page.goBack();
  await expect(year).toHaveValue('2024');
  await expect(main.locator('.yr-summary')).toContainText('45 min');
  await year.selectOption('2022');
  await button('Notas').click();
  await expect(button('Séries')).toHaveCount(0);
  await expect(main.getByRole('tablist')).toHaveCount(0);
  await expect(main.locator('.yr-panel')).not.toContainText('Sua média');
  await expect(main.locator('.yr-category')).toHaveText('Episódios');
  await expect(ranks).toContainText('Especial · E1');
  await expect(ranks).toHaveAttribute('href','/series/2/season/0#episodio-1');
  // Um nome provisório com capa não deve esconder o título real nem afetar as demais séries.
  const beforeLegacy=batches.length;
  await year.selectOption('2021');
  await button('Notas').click();
  const names=['Paradise','Item 47','Série de inverno'];
  await expect(ranks.locator('strong')).toHaveText(names);
  await expect(ranks.first().locator('img')).toHaveAttribute('src',/\/1\.jpg$/);
  await tab('Temporadas').click();
  await expect(ranks.locator('strong')).toHaveText('Paradise');
  await tab('Episódios').click();
  await expect(ranks.locator('em')).toHaveText(names);
  await expect(ranks.first()).toHaveAttribute('href','/series/245927/season/1#episodio-1');
  await button('Séries').click();
  await expect(ranks.locator('strong')).toHaveText('Paradise');
  assert.deepEqual(batches.slice(beforeLegacy),[['series','card','245927']]);
  await page.goto(origin+'/retrospectiva?ano=2020');
  await main.getByRole('link',{name:'Ver 2025'}).click();
  await expect(year).toHaveValue('2025');
  failure=true;
  await page.goto(origin+'/retrospectiva?ano=inválido');
  await expect(main.getByRole('alert')).toBeVisible();
  assert.equal(calls.at(-1),null);
  failure=false;
  first=false;
  await button('Tentar novamente').click();
  await expect(main.getByRole('link',{name:'Explorar filmes'})).toBeVisible();
  await expect(poster).toHaveCount(0);
  first=true;
  await page.route('**/api/rate/preferences',route=>route.fulfill({
    json:{hiddenGenres:[16],hideRated:false,hideHighlights:false,reduceMotion:false}
  }));
  const seasonCount=seasons.length;
  await page.goto(origin+'/retrospectiva?ano=2025');
  await button('Notas').click();
  await expect(main.locator('.yr-category')).toHaveText('Filmes');
  await expect(main.getByRole('tablist')).toHaveCount(0);
  await expect(ranks).toHaveCount(3);
  await expect(main.locator('.yr-panel')).not.toContainText(titles[1]);
  assert.equal(seasons.length,seasonCount);
  console.log('OK retrospectiva, 9 larguras, quatro rankings por nota, links diretos, nomes e capas em lote, falha parcial e pôster PNG');
}
