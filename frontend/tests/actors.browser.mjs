import { webSession } from './session.mjs';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {preview} from 'vite';
import assert from 'node:assert/strict';

const {chromium,expect}=createRequire(import.meta.url)('@playwright/test');
const origin='http://127.0.0.1:4194';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4194,strictPort:true}});
const names=['Ana Luz','Bruno Prado','Cecília Porto','João Ferreira','Érica Lima','Marta Reis','Rodrigo Pires','Ana '+'Sobrenome'.repeat(10)];
const person=(name,i)=>({id:i+10,name,profile_path:'/a'+i+'.jpg',known_for_department:'Acting'});
const people=names.map(person);
const lists=[{id:41,name:'Elenco favorito',description:'Filmes e séries para acompanhar.',items:people.map(a=>({
  actorId:String(a.id),name:a.name,profilePath:a.profile_path,addedAt:'2024-05-01'
}))},{id:42,name:'Artistas favoritos '.repeat(11),items:[]}];
function credits(n){
  const titles=['Cidade de vidro','A última viagem','Outono','Ecos da noite','Caminhos do mar','O segredo do tempo'];
  return Array.from({length:6},(_,i)=>({
    id:i===0?1:n*10+i,title:titles[i],media_type:i===4?'tv':'movie',
    genre_ids:[[28,18],[16,28],[18],[80],[18],[878]][i],
    character:'Ágata',release_date:n===17&&i===5?'2100-01-01':'2024-01-01',poster_path:'/p'+i+'.jpg',vote_average:8,vote_count:200,popularity:30
  }));
}
let browser,busy=0,peak=0,fail=true,listReads=0;
const errors=[],calls=[];
mkdirSync('test-results',{recursive:true});
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:960},locale:'pt-BR',serviceWorkers:'block'});
  page.setDefaultTimeout(6800);
  page.on('pageerror',err=>errors.push(err.message));
  await webSession(page.context(),origin);
  await page.addInitScript(()=>localStorage.setItem('user_data',JSON.stringify({id:7,name:'Teste',nickname:'Teste'})));
  await page.route('**/*',async route=>{
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req=route.request(),url=new URL(req.url()),path=url.pathname.slice(4);
    if(url.hostname==='image.tmdb.org'){
      const c=['#505a76','#964849','#657b70','#594784','#135d76','#92442d'][Number(url.pathname.match(/(\d+)\.jpg/)?.[1]||0)%6];
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="'+c+'"/><circle cx="100" cy="127" r="59" fill="#ffdaaf"/><circle cx="100" cy="282" r="95" fill="#25334a"/></svg>'});
    }
    if(url.origin!==origin||req.resourceType()==='eventsource')return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(path==='/rate/movie/user')return route.fulfill({json:[{movieId:105,rating:9}]});
    if(path==='/favorite/actor-lists'&&req.method()==='GET'){
      listReads++;
      return route.fulfill({json:lists});
    }
    if(path==='/favorite/actor-lists'&&req.method()==='POST'){
      const created={...req.postDataJSON(),id:43,items:[]};
      lists.unshift(created);
      return route.fulfill({json:created});
    }
    if(path==='/favorite/actor-lists/43'&&req.method()==='PUT'){
      Object.assign(lists[0],req.postDataJSON());
      return route.fulfill({json:lists[0]});
    }
    if(path==='/favorite/actor-lists/43'&&req.method()==='DELETE'){
      lists.shift();
      return route.fulfill({json:{success:true}});
    }
    if(path.endsWith('/credits')){
      const id=Number(path.split('/').at(-2));
      calls.push(id); busy++;peak=Math.max(busy,peak);
      await new Promise(r=>setTimeout(r,60));busy--;
      if(fail&&id===13){fail=false;return route.fulfill({status:503,json:{}});}
      return route.fulfill({json:{cast:credits(id)}});
    }
    if(path.endsWith('/popular'))return route.fulfill({json:{total_pages:1,results:[...people,person('Laura Torres',25)]}});
    if(path.endsWith('/search'))return route.fulfill({json:{total_pages:1,results:[person('Laura Torres',25)]}});
    if(path.startsWith('/movies/person/'))return route.fulfill({json:people[0]});
    if(path==='/favorite/actor-lists/42/items'&&req.method()==='POST'){
      lists[1].items.push(req.postDataJSON());return route.fulfill({json:lists[1]});
    }
    if(path==='/favorite/actor-lists/42/items/35'&&req.method()==='DELETE'){
      lists[1].items=[];return route.fulfill({json:{success:true}});
    }
    return route.fulfill({json:[]});
  });
  const main=page.getByRole('main'),dialog=page.getByRole('dialog');
  const btn=(scope,name)=>scope.getByRole('button',{name,exact:true});
  const click=async name=>btn(main,name).click();
  async function widths(label){
    for(const width of [1440,1001,900,721,710,390,360,320,640]){
      await page.setViewportSize({width,height:width===640?360:850});
      const overflow=await page.evaluate(()=>{
        const scope=document.querySelector('dialog[open]')||document.querySelector('main');
        const bad=Array.from(scope.querySelectorAll('button,select,label,h1,h2,.ac-list,.ac-tags,.ac-genre-list')).filter(el=>{
          const box=el.getBoundingClientRect();
          return box.width && (box.left< -1 || box.right>innerWidth+1 || el.tagName!=='SELECT'&&el.scrollWidth>el.clientWidth+2);
        });
        return bad.map(el=>el.className+' '+el.textContent.slice(0,24));
      });
      assert.deepEqual(overflow,[],label+' '+width+': '+overflow);
      if([390,1440].includes(width))await page.screenshot({path:'test-results/'+label+width+'.png'});
    }
    await page.setViewportSize({width:390,height:840});
  }

  await page.goto(origin+'/listas/atores');
  await expect(page).toHaveURL(/atores\/41/);
  await click('Tentar novamente');
  await expect(main).toContainText('41 produções');
  assert.equal(calls.length,9,calls.join());
  assert.ok(peak<=3);
  await widths('atores');
  await click('Categorias');
  await expect(btn(dialog,'Incluir Aventura')).toHaveCount(0);
  await btn(dialog,'Incluir Ação').click();
  await btn(dialog,'Incluir Crime').click();
  await btn(dialog,'Excluir Animação').click();
  await widths('categorias');
  await btn(dialog,'Aplicar (3)').click();
  await expect(main.locator('article')).toHaveCount(9);
  await click('Filtros');
  await main.getByRole('combobox',{name:'Estreia',exact:true}).selectOption('released');
  await main.getByRole('combobox',{name:'Nota mínima',exact:true}).selectOption('7');
  await main.getByRole('combobox',{name:'Ordenar por',exact:true}).selectOption('title-asc');
  await expect(btn(main,'Filtros (3)')).toBeVisible();
  await click('Ocultar avaliados');
  await expect(btn(main,'Filtros (4)')).toBeVisible();
  await main.getByLabel('Tipo de produção').selectOption('movie');
  await main.getByLabel('Título, ator ou personagem').fill('agata');
  await expect(main.getByLabel('Título, ator ou personagem')).toHaveValue('agata');
  await widths('atores-filtros');
  const filtered=page.url();
  await page.reload();
  await expect(main.locator('article')).toHaveCount(9);
  assert.equal(page.url(),filtered);
  await expect(main.getByLabel('Título, ator ou personagem')).toHaveValue('agata');
  await click('Filtros (4)');
  await expect(main.getByRole('combobox',{name:'Ordenar por',exact:true})).toHaveValue('title-asc');
  await expect(btn(main,'Ocultar avaliados')).toHaveAttribute('aria-pressed','true');
  await click('Remover Sem Animação');
  await expect(main.locator('article')).toHaveCount(17);
  await click('Limpar filtros');
  await main.getByLabel('Seleção',{exact:true}).selectOption('crossover');
  await expect(main.locator('article')).toHaveCount(1);
  // Uma regra cosmética da EasyList escondia os filtros e o resultado, mas não o rodapé.
  await page.addStyleTag({content:'.ad-body { display: none !important; }'});
  const startDraw=btn(main,'Sortear título');
  const pick=name=>btn(dialog,name).click();
  const seenRequests=calls.length;
  const currentUrl=page.url();
  await startDraw.click();
  await expect(dialog.getByRole('group',{name:'Tipo de título'})).toBeVisible();
  await expect(dialog.getByRole('region',{name:'Atores da lista'})).toBeVisible();
  await expect(dialog.getByRole('region',{name:'Categorias'})).toBeVisible();
  await expect(dialog.getByRole('status')).toHaveText('1 título');
  await pick('Sortear');
  await expect(dialog.getByRole('heading',{name:'Cidade de vidro'})).toBeVisible();
  await expect(dialog.getByRole('link',{name:'Ver detalhes'})).toBeVisible();
  await expect(btn(dialog,'Sortear outro')).toBeDisabled();
  await expect(dialog.getByRole('link')).toHaveAttribute('href','/filmes/1');
  await pick('Editar filtros');
  await pick('Limpar filtros');
  await expect(dialog.getByRole('status')).toHaveText('41 títulos');
  await dialog.getByLabel('Ocultar avaliados').check();
  await expect(dialog.getByRole('status')).toHaveText('40 títulos');
  await dialog.getByLabel('Já lançados').check();
  await expect(dialog.getByRole('status')).toHaveText('39 títulos');
  await pick('Limpar filtros');
  await expect(btn(dialog,'Rodrigo Pires')).toHaveCount(0);
  await pick('Ver mais atores (2)');
  await expect(btn(dialog,'Rodrigo Pires')).toBeVisible();
  await pick('Ana Luz');
  await pick('Bruno Prado');
  await expect(dialog.getByRole('status')).toHaveText('11 títulos');
  await pick('Todos juntos');
  await expect(dialog.getByRole('status')).toHaveText('1 título');
  await pick('Séries');
  await expect(btn(dialog,'Sortear')).toBeDisabled();
  await expect(dialog).toContainText('Nenhum título com essa combinação');
  await pick('Qualquer um');
  await expect(dialog.getByRole('status')).toHaveText('2 títulos');
  await expect(btn(dialog,'Ação')).toHaveCount(0);
  await pick('Drama');
  await pick('Sortear');
  const firstSerie=await dialog.getByRole('link').getAttribute('href');
  assert.match(firstSerie,/^\/series\/1[01]4$/);
  await pick('Sortear outro');
  assert.notEqual(await dialog.getByRole('link').getAttribute('href'),firstSerie);
  await pick('Editar filtros');
  await expect(btn(dialog,'Drama')).toHaveAttribute('aria-pressed','true');
  await pick('Filmes');
  await pick('Crime');
  await expect(dialog.getByRole('status')).toHaveText('5 títulos');
  await widths('sorteio-elenco');
  await pick('Drama');
  await pick('Sortear');
  await expect(dialog).toContainText('Ecos da noite');
  await widths('sorteio-resultado');
  await page.keyboard.press('Escape');
  await expect(startDraw).toBeFocused();
  assert.equal(page.url(),currentUrl);
  assert.equal(calls.length,seenRequests);
  await page.goto(origin+'/listas/atores/41?estreia=upcoming');
  await startDraw.click();
  await expect(dialog.getByRole('status')).toHaveText('1 título');
  const upcoming=dialog.getByLabel('Em breve',{exact:true});
  await upcoming.uncheck();
  await expect(dialog.getByRole('status')).toHaveText('41 títulos');
  await upcoming.check();
  await pick('Sortear');
  await expect(dialog.getByRole('link')).toHaveAttribute('href','/filmes/175');
  await page.keyboard.press('Escape');
  await click('Atores');
  await main.getByLabel('Buscar na lista').fill('cecilia');
  await main.getByLabel('Ordenar atores').selectOption('name-asc');
  await expect(page).toHaveURL(/ordemAtores=name-asc/);
  await page.reload();
  await expect(main.locator('.ac-people a')).toHaveCount(1);
  await widths('elenco');
  await main.getByLabel('Buscar na lista').clear();
  const beforeDraw=calls.length;
  await startDraw.click();
  await expect(dialog.getByRole('status')).toHaveText('41 títulos');
  await dialog.getByLabel('Filtrar atores da lista').fill('rodrigo');
  await pick('Rodrigo Pires');
  await expect(btn(dialog,'Rodrigo Pires')).toHaveAttribute('aria-pressed','true');
  await pick('Rodrigo Pires');
  await dialog.getByLabel('Filtrar atores da lista').fill('cecilia');
  await pick('Cecília Porto');
  await pick('Crime');
  await pick('Sortear');
  await expect(dialog.getByRole('link')).toHaveAttribute('href','/filmes/123');
  await page.keyboard.press('Escape');
  assert.ok(calls.length-beforeDraw<=people.length);
  await main.getByLabel('Lista de atores').selectOption('42');
  await widths('lista-longa');
  await click('Adicionar atores');
  await dialog.getByLabel('Buscar ator para adicionar').fill('Laura');
  await btn(dialog,'Adicionar Laura Torres').click();
  await expect(btn(dialog,'Na lista — Laura Torres')).toBeVisible();
  await page.keyboard.press('Escape');
  await click('Remover Laura Torres da lista');
  await expect(main).toContainText('Esta lista está vazia');
  await btn(page,'Desfazer').click();
  await expect(main.locator('.ac-people')).toContainText('Laura Torres');
  const menu=main.getByLabel('Opções da lista');
  await menu.click();
  await click('Remover todos os atores');
  await btn(dialog,'Remover todos').click();
  await expect(main).toContainText('Esta lista está vazia');
  await main.getByLabel('Lista de atores').selectOption('new');
  await dialog.getByLabel('Nome da lista').fill('Lista de teste');
  await btn(dialog,'Criar lista').click();
  await expect(page).toHaveURL(/atores\/43/);
  await menu.click();
  await click('Editar lista');
  await dialog.getByLabel('Nome da lista').fill('Lista editada');
  await btn(dialog,'Salvar alterações').click();
  await expect(main.locator('.ac-current strong')).toHaveText('Lista editada');
  await menu.click();
  await click('Excluir lista');
  await btn(dialog,'Excluir').click();
  await expect(page).toHaveURL(/atores\/41/);
  await click('Buscar atores');
  const count=calls.length;
  await main.getByLabel('Buscar atores no catálogo').fill('Laura');
  await click('Buscar');
  await page.reload();
  await expect(main).toContainText('Laura Torres');
  const addLaura='Adicionar Laura Torres a uma lista';
  const manageLaura='Gerenciar listas de Laura Torres (1 lista)';
  await expect(btn(main,addLaura)).toBeVisible();
  const readsBefore=listReads;
  await click(addLaura);
  await expect(dialog).toContainText('Laura Torres');
  const favorites=dialog.getByRole('group',{name:/^Artistas favoritos/});
  await btn(favorites,'Adicionar').click();
  await expect(btn(dialog,'Remover')).toBeEnabled();
  await btn(dialog,'Fechar').click();
  await expect(btn(main,manageLaura)).toHaveText('1');
  await click(manageLaura);
  await btn(dialog,'Remover').click();
  await expect(btn(dialog,'Adicionar')).toHaveCount(2);
  await btn(dialog,'Fechar').click();
  await expect(btn(main,addLaura)).toBeVisible();
  assert.equal(listReads,readsBefore);
  lists[1].items=[{actorId:10,name:'Ana Luz'}];
  await page.goto(origin+'/listas/atores?vista=explorar');
  await expect(btn(main,'Gerenciar listas de Ana Luz (2 listas)')).toHaveText('2');
  await expect(btn(main,'Gerenciar listas de Bruno Prado (1 lista)')).toHaveText('1');
  await expect(btn(main,addLaura)).toBeVisible();
  await expect(main.locator('.ac-people a[href="/atores/10"]')).toBeVisible();
  await widths('atores-explorar');
  assert.equal(listReads,readsBefore+1);
  await page.route('**/api/favorite/actor-lists',route=>route.fulfill({status:503,json:{}}),{times:1});
  await page.reload();
  await expect(main).toContainText('Listas indisponíveis');
  await expect(main.locator('.ac-people a[href="/atores/10"]')).toBeVisible();
  await expect(main.locator('.ac-membership')).toHaveCount(0);
  await click('Tentar novamente');
  await expect(btn(main,'Gerenciar listas de Ana Luz (2 listas)')).toHaveText('2');
  assert.equal(calls.length,count);
  await page.goto(origin+'/atores/10?tipo=movie&generos=28&excluir=16');
  await expect(main.locator('article')).toHaveCount(1);
  await expect(btn(main,'Filmes')).toHaveAttribute('aria-pressed','true');
  await click('Remover Sem Animação');
  await expect(main.locator('article')).toHaveCount(2);
  const pen={id:85702,media_type:'tv',name:'PEN15',genre_ids:[35],vote_average:8.2};
  await page.route('**/api/movies/person/4705772/credits',route=>route.fulfill({json:{cast:[
    {...pen,character:'Miranda'},{...pen,character:'Miranda (uncredited)'},
    {...pen,id:291507,name:'O Corpo',genre_ids:[9648,18]},
    {id:85702,media_type:'movie',title:'Outro título',genre_ids:[18],vote_average:7}
  ]}}));
  await page.route('**/api/rate/preferences',route=>route.fulfill({json:{
    hiddenGenres:[],hideRated:true,hideHighlights:false,reduceMotion:false
  }}));
  await page.route('**/api/rate/serie/user',route=>route.fulfill({json:[{serieId:291507,rating:6}]}));
  await page.goto(origin+'/atores/4705772');
  await expect(main.locator('article')).toHaveCount(3);
  await expect(main.locator('article a[href="/series/85702"]')).toHaveCount(1);
  await expect(main.locator('article a[href="/series/291507"]')).toBeVisible();
  await click('Séries');
  await page.reload();
  await expect(main.locator('article')).toHaveCount(2);
  await expect(main).toContainText('O Corpo');
  await click('Ocultar avaliados (1)');
  await page.reload();
  await expect(main.locator('article')).toHaveCount(1);
  await expect(main).not.toContainText('O Corpo');
  await click('Mostrar avaliados (1)');
  await expect(main.locator('article')).toHaveCount(2);
  assert.deepEqual(errors,[]);
  console.log('OK atores, 9 larguras, filtros, recarga, listas, busca, perfil e créditos limitados a '+peak+' simultâneos');
}finally{await browser?.close();await server.close();}
