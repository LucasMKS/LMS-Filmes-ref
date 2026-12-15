import {mapLimited} from '../src/utils/parallel.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarDate,calendarYear} from '../src/utils/calendar.ts';
import {notificationLink,officialSite} from '../src/utils/links.ts';
import {preferences,temporary} from '../src/utils/storage.ts';

test('dia de estreia não muda com o fuso horário',()=>{
  assert.equal(calendarDate('2026-01-01'),'01/01/2026');
  assert.equal(calendarYear('2026-01-01'),'2026');
  assert.equal(calendarDate('2024-02-29'),'29/02/2024');
  for (const missing of [null,undefined,'','2024-13-20','2025-02-29','abc']) assert.equal(calendarDate(missing),'');
});

test('notificações apontam apenas para páginas da origem do app',()=>{
  const origin = 'https://filmes.example.test';
  assert.equal(notificationLink('/series/1?x=2',origin),origin+'/series/1?x=2');
  for (const invalid of ['https://outro.example.test/','//outra.example.test','data:text/plain,foo','https://nome@filmes.example.test','',null])
    assert.equal(notificationLink(invalid,origin),null);
});

test('site oficial exige https sem credenciais na URL',()=>{
  assert.equal(officialSite('https://example.test/filme'),'https://example.test/filme');
  assert.equal(officialSite('http://example.test'),null);
  assert.equal(officialSite('https://nome:senha@example.test'),null);
});

test('armazenamento indisponível não interrompe o catálogo',()=>{
  for (const storage of [preferences,temporary]){
    assert.equal(storage.getItem('teste'),null);
    assert.equal(storage.setItem('teste','1'),false);
    assert.doesNotThrow(()=>storage.removeItem('teste'));
  }
});

test('limite de chamadas preserva a ordem e respeita cancelamento',async()=>{
  const controller = new AbortController();
  const calls = [];
  const results = await mapLimited([4,3,2,1],2,async item=>{
    calls.push(item);
    await Promise.resolve();
    controller.abort();
    return item*2;
  },controller.signal);
  assert.deepEqual(calls,[4,3]);
  assert.deepEqual(results,[8,6]);
  assert.deepEqual(await mapLimited([],2,async()=>0),[]);
  await assert.rejects(mapLimited([1],0,async n=>n),RangeError);
});
