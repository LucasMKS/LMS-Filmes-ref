import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesScore, ratingBand, ratingsLink, statsYear} from '../src/utils/stats.ts';
import {catalogTitle, missingCards} from '../src/utils/catalogTitles.ts';

test('os episódios de uma série compartilham o cartão sem misturar filmes com o mesmo ID',()=>{
  const episode={type:'episode',mediaId:'42',title:'Item 42',posterPath:'/local.jpg'};
  const movie={type:'movie',id:'42',title:'Filme #42',posterPath:' '};
  const cards={series:{42:{name:'Um verão'}},movies:{42:{title:'Uma noite',poster_path:'/movie.jpg'}}};
  assert.deepEqual(missingCards([episode,{...episode,type:'watched'},movie]),
    [{type:'serie',id:'42'},{type:'movie',id:'42'}]);
  assert.deepEqual(catalogTitle(episode,cards),{title:'Um verão',posterPath:'/local.jpg'});
  assert.deepEqual(catalogTitle(movie,cards),{title:'Uma noite',posterPath:'/movie.jpg'});
});

test('nomes legítimos são preservados e a falha do catálogo mantém a identificação da série',()=>{
  const item={id:'42',title:'Item 47',posterPath:'/1.jpg'};
  assert.deepEqual(missingCards([item]),[]);
  assert.equal(catalogTitle(item).title,'Item 47');
  for (const title of [' Série 42 ', 'Item #42', 'serie 42', ' ', null]){
    assert.equal(catalogTitle({...item,title}).title,'Série #42');
  }
});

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
