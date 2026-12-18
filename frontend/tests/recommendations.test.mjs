import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,diversify,hiddenIds,mergeRecommendations} from '../src/utils/recommendations.ts';

test('Une motivos de indicação entre páginas sem duplicar nem reordenar cartões',()=>{
  const first={id:10,referenceIds:[1],title:'Primeiro'};
  const result=mergeRecommendations([
    {references:[{id:1}],items:[first,{id:9,referenceIds:[1]}]},
    {references:[{id:2}],items:[{id:10,referenceIds:[1,2]},{id:8,referenceIds:[2]}]},
  ]);
  assert.deepEqual(result.items.map(t=>t.id),[10,9,8]);
  assert.deepEqual(result.items[0].referenceIds,[1,2]);
  assert.equal(result.items[0].title,'Primeiro');
  assert.deepEqual(first.referenceIds,[1]);
  assert.equal(result.references.size,2);
});

test('Remove títulos que passaram a ser referências enquanto a página estava aberta',()=>{
  const {items}=mergeRecommendations([{references:[],items:[{id:1}]},{references:[{id:1}],items:[]}]);
  assert.equal(items.length,0);
});

test('As preferências locais aceitam apenas IDs válidos e respeitam o limite por conta',()=>{
  for(const raw of [null,'{','null','{}','""']) assert.deepEqual(hiddenIds(raw),[]);
  assert.deepEqual(hiddenIds('[1,1,0,-3,"2",null,{},4.5,8]'),[1,8]);
  const list=hiddenIds(JSON.stringify(Array.from({length:240},(_,i)=>i+1)));
  assert.equal(list.length,200);
  assert.equal(list[0],41);
});

const feed = [
  ...Array.from({length:26},(_,i)=>({id:i+1,genreIds:i%2?[10751,16]:[16,12]})),
  ...Array.from({length:26},(_,i)=>({id:i+100,genreIds:[[28],[18],[878],[53]][i%4]})),
];
const sort=(genre,feedback=[],source=feed,filter=0)=>diversify(source,{genres:genre,feedback},new Map(),filter);
const animation=item=>item.genreIds.includes(16);

test('Duas animações bem avaliadas não monopolizam a seleção, inclusive com animação como segundo gênero',()=>{
  const result=sort({});
  assert.equal(result[0].id,1);
  assert.ok(result.slice(0,12).filter(animation).length<=5);
  assert.ok(result.every((item,i)=>!i||!animation(item)||!animation(result[i-1])));
  const short=sort({},[],feed.slice(0,30));
  assert.ok(short.filter(animation).length<=5);
  assert.ok(short.some(item=>!animation(item)));
});

test('Mostrar menos espaça as animações, não recomendar exclui até as de gênero secundário',()=>{
  const reduced=sort({16:'less'});
  const places=reduced.flatMap((item,i)=>animation(item)?[i]:[]);
  assert.ok(places.length>=1);
  assert.ok(places.every((pos,i)=>i===0||pos-places[i-1]>=10));
  assert.ok(!sort({16:'never'}).some(animation));
  assert.equal(sort({16:'less'},[],feed.filter(animation),16).length,26);
  assert.equal(sort({878:'more'},[],feed.slice(26))[0].genreIds[0],878);
});

test('Reações ajustam gêneros parecidos, respeitam bloqueios e preservam o início ao rolar',()=>{
  const simple=feed.slice(26);
  const liked={choice:'more',genreIds:[878],id:33};
  assert.equal(sort({},[liked],simple)[0].genreIds[0],878);
  const disliked={choice:'less',genreIds:[28],id:100};
  assert.ok(!sort({},[disliked],simple).some(i=>i.id===100));
  assert.notEqual(sort({},[disliked],simple)[0].genreIds[0],28);
  assert.ok(!sort({878:'never'},[liked],simple).some(i=>i.genreIds.includes(878)));
  const groups=new Map(simple.map((item,i)=>[item.id,i<12?0:1]));
  assert.deepEqual(diversify(simple,defaults,groups).slice(0,12),sort({},[],simple.slice(0,12)));
});

test('Distribui sugestões entre seis referências e preserva todas as origens',()=>{
  const items=Array.from({length:60},(_,i)=>({id:i+1,genreIds:[i%5+1],
    referenceIds:i===1?[101,102]:[101+Math.floor(i/10)]}));
  const result=sort({},[],items);
  const sources=result.map(t=>t.referenceIds[0]);
  assert.equal(new Set(sources.slice(0,12)).size,6);
  for(const id of new Set(sources)) assert.ok(sources.filter(s=>s===id).length<=4);
  assert.deepEqual(result.find(t=>t.id===2).referenceIds,[102,101]);
  assert.deepEqual(items[1].referenceIds,[101,102]);
});
