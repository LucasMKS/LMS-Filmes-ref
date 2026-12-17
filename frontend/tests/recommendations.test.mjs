import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hiddenIds,mergeRecommendations} from '../src/utils/recommendations.ts';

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
