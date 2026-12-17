import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesScore, ratingBand, ratingsLink, statsYear} from '../src/utils/stats.ts';

test('cada nota abre somente a faixa correspondente nas avaliações',()=>{
  for (const scope of ['todos','filmes','series']) {
    for(let i=0;i<=100;i++){
      const value=i/10;
      const matches=[];
      for(let band=4;band<=10;band++){
        const {searchParams:p}=new URL(ratingsLink(scope,2025,band),'http://localhost');
        assert.equal(p.get('tipo'),scope);
        assert.equal(statsYear(p.get('anoAvaliacao')),2025);
        if(matchesScore(value,ratingBand(p.get('nota')))) matches.push(band);
      }
      assert.deepEqual(matches,[Math.max(4,Math.floor(value))]);
    }
  }
});

test('notas mínimas e anos dos links não substituem a data de lançamento',()=>{
  assert.equal(matchesScore(8.1,ratingBand('min-8')),true);
  assert.equal(matchesScore(7.9,ratingBand('min-8')),false);
  assert.equal(matchesScore(null,'range-under-5'),false);
  assert.equal(ratingBand('13'),'all');
  assert.equal(statsYear('1800'),undefined);
  assert.equal(statsYear('2025abc'),undefined);
  assert.equal(statsYear(String(new Date().getFullYear()+1)),undefined);
  assert.equal(ratingsLink('todos'),'/avaliados?tipo=todos');
});
