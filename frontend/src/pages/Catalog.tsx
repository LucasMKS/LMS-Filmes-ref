import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronLeft, ChevronRight, EyeOff, Search, Star, X, Users, SlidersHorizontal } from 'lucide-react';
import { apiClient, movieApi, serieApi } from '../services/api';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useAuthStore } from '../store/useAuthStore';
import { MediaCard } from '../components/MediaCard';
import { Pagination } from '../components/Pagination';
import type { TmdbMovie, TmdbSerie } from '../types';

const Resume = lazy(() => import('../components/ResumeSeason').then(m => ({default:m.ResumeSeason})));
const movies = [
  ['Populares',movieApi.getPopular],['Nos cinemas',movieApi.getNowPlaying],
  ['Mais votados',movieApi.getTopRated],['Em breve',movieApi.getUpcoming],
] as const;
const series = [
  ['Populares',serieApi.getPopular],['No ar hoje',serieApi.getAiringToday],
  ['Nesta semana',serieApi.getOnTheAir],['Mais votadas',serieApi.getTopRated],
] as const;
const genres:Record<number,string> = {
  28:'Ação',12:'Aventura',16:'Animação',35:'Comédia',80:'Crime',99:'Documentário',18:'Drama',
  10751:'Família',14:'Fantasia',36:'História',27:'Terror',10402:'Música',9648:'Mistério',10749:'Romance',
  878:'Ficção científica',53:'Suspense',10752:'Guerra',37:'Faroeste',10759:'Ação e aventura',
  10765:'Ficção e fantasia',10764:'Reality',10762:'Infantil',10768:'Guerra e política',10770:'Filme de TV',10763:'Notícias',10766:'Novela',10767:'Talk show',
};
const genreOptions = {
  movie:[28,12,16,35,80,99,18,10751,14,36,27,10402,9648,10749,878,53,10752,37,10770],
  serie:[10759,16,35,80,99,18,10751,10762,9648,10763,10764,10765,10766,10767,10768,37],
};
for(const options of Object.values(genreOptions))options.sort((a,b)=>genres[a].localeCompare(genres[b],'pt-BR'));

function describe(item:TmdbMovie|TmdbSerie) {
  return 'title' in item ? {title:item.title,date:item.release_date} : {title:item.name,date:item.first_air_date};
}
function Feature({items,base}:{items:(TmdbMovie|TmdbSerie)[],base:string}) {
  const [index,setIndex]=useState(0);
  const count=Math.min(items.length,5);
  const item=items[index%count];
  const {title,date}=describe(item);
  const genre=item.genres?.[0]?.name || genres[item.genre_ids?.[0]??0];
  const url=item.backdrop_path || item.poster_path;
  const advance=(delta:number)=>setIndex(i=>(i+delta+count)%count);
  return <section className="lm-feature" aria-label="Destaques">
    {url && <img key={url} alt="" fetchPriority="high" decoding="async"
      src={'https://image.tmdb.org/t/p/w780'+url}
      srcSet={['w780','w1280'].map(w=>'https://image.tmdb.org/t/p/'+w+url+' '+w.slice(1)+'w').join(', ')}
      sizes="(max-width: 640px) 95vw, (max-width: 1360px) 96vw, 1280px"
      onError={e=>{e.currentTarget.hidden=true;}}/>}
    <div className="lm-story" aria-live="polite" aria-atomic="true">
      <span className="lm-eyebrow">Em destaque</span>
      <h1>{title}</h1>
      <div className="lm-meta">
        {item.vote_average>0&&<b><Star size={15} fill="currentColor"/>{item.vote_average.toFixed(1)}</b>}
        {date&&<span>{date.slice(0,4)}</span>}
        {genre&&<span>{genre}</span>}
      </div>
      {item.overview&&<p>{item.overview}</p>}
      <Link className="lm-primary" to={base+item.id}>Ver detalhes <ArrowUpRight size={17}/></Link>
    </div>
    {count>1&&<div className="lm-cycle">
      <span>{(index%count)+1} / {count}</span>
      <button aria-label="Destaque anterior" onClick={()=>advance(-1)}><ChevronLeft/></button>
      <button aria-label="Próximo destaque" onClick={()=>advance(1)}><ChevronRight/></button>
    </div>}
  </section>;
}

export function Catalog({type}:{type:'movie'|'serie'}) {
  const film=type==='movie';
  const tabs: ReadonlyArray<(typeof movies)[number] | (typeof series)[number]> = film?movies:series;
  const [params,change]=useSearchParams();
  const q=params.get('q')?.trim() || '';
  const page=Math.min(500,Math.max(1,parseInt(params.get('p')||'1',10)||1));
  const tab=tabs[Number(params.get('aba'))]?Number(params.get('aba')):0;
  const [label,fetchPage]=tabs[tab];
  const ratings=useUserRatingsStore(s=>film?s.movieRatings:s.serieRatings);
  const logged=useAuthStore(s=>s.isAuthenticated);
  const minimum=[7,8].find(n=>n===Number(params.get('nota')))??0;
  const genre=genreOptions[type].find(id=>id===Number(params.get('genero')))??0;
  const hide=logged&&params.get('ocultar')==='1';
  const active=!!(genre||minimum||hide);
  const [filters,setFilters]=useState(active);
  const update=(values:Record<string,number>)=>{
    const next=new URLSearchParams(params);
    next.delete('p');
    for(const [key,value] of Object.entries(values)){
      if(value)next.set(key,String(value));
      else next.delete(key);
    }
    change(next);
  };
  const reset=()=>update({genero:0,nota:0,ocultar:0});
  const top=tab===(film?2:3);
  const discover=!q&&(tab===0||top)&&!!(minimum||genre);
  const grouped=hide||(active&&!discover);
  const base=film?'/filmes/':'/series/';
  const name=film?'Filmes':'Séries';
  const matches=(item:TmdbMovie|TmdbSerie)=>
    (!genre||item.genre_ids?.includes(genre)||item.genres?.some(g=>g.id===genre)) &&
    (item.vote_average||0)>=minimum && !(hide&&ratings[item.id]);
  const query=useInfiniteQuery({
    queryKey:['catalog',type,label,q,page,genre,minimum,hide],
    initialPageParam:page,
    queryFn:async({pageParam,signal})=>{
      const results:(TmdbMovie|TmdbSerie)[]=[];
      let cursor=pageParam;
      let total=0;
      // Busca complementar limitada para listas do TMDB que não aceitam filtros.
      do {
        const response=discover
          ? await apiClient.get((film?'/movies':'/series')+'/discover',{params:{page:cursor,genre,minimum,top},signal})
          : await (q?(film?movieApi:serieApi).search(q,cursor,signal):fetchPage(cursor,signal));
        const data=response.data;
        if(!Array.isArray(data.results))throw new Error('Resposta inválida');
        total=Math.min(500,Number(data.total_pages)||0);
        results.push(...data.results);
        cursor++;
      } while(grouped && cursor<=total && cursor-pageParam<4 && results.filter(matches).length<20);
      return {results,total,next:cursor<=total?cursor:undefined};
    },
    getNextPageParam:last=>last.next,
    staleTime:120000, gcTime:300000, retry:false,refetchOnWindowFocus:false
  });
  const items=Array.from(new Map(query.data?.pages.flatMap(group=>group.results).map(item=>[item.id,item] as const)).values());
  const filtered=items.filter(matches);
  const feature=!active&&!q&&page===1;
  const heading=<> {q?'Resultados para “'+q+'”':name} </>;
  return <div className="lm-wrap lm-catalog">
    {feature&&logged&&<Suspense fallback={null}><Resume/></Suspense>}
    {feature&&items.length>0&&<Feature key={label} items={items} base={base}/>}
    {query.isPending&&feature&&<div className="lm-feature lm-empty-art" aria-hidden/>}
    <div className="lm-tools">
      {!feature||!items.length?<h1>{heading}</h1>:<h2>{heading}</h2>}
      {q?<Link className="lm-filter" to={{pathname:film?'/filmes':'/series',search:new URLSearchParams([...params].filter(([key])=>key!=='q'&&key!=='p')).toString()}}><X size={16}/> Limpar</Link>:
        <div className="lm-tabs" role="group" aria-label="Categoria">
          {tabs.map(([title],i)=><button key={title} aria-pressed={label===title} onClick={()=>update({aba:i})}>{title}</button>)}
        </div>}
      <button className="lm-filter" aria-pressed={filters} aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={16}/>Filtros{active&&' •'}</button>
    </div>
    {filters&&<div className="lm-options">
      <select aria-label="Gênero" value={genre} onChange={e=>update({genero:Number(e.target.value)})}>
        <option value={0}>Todos os gêneros</option>
        {genreOptions[type].map(id=><option key={id} value={id}>{genres[id]}</option>)}
      </select>
      <span>Nota mínima</span>
      {[0,7,8].map(n=><button key={n} aria-pressed={minimum===n} onClick={()=>update({nota:n})}>{n?n+'+':'Todas'}</button>)}
      {logged&&<button aria-pressed={hide} onClick={()=>update({ocultar:hide?0:1})}><EyeOff size={16}/>Ocultar avaliados</button>}
      <button onClick={reset}>Limpar filtros</button>
    </div>}
    {active&&!filters&&<div className="lm-options">
      {genre>0&&<button onClick={()=>update({genero:0})}>{genres[genre]} <X size={14}/></button>}
      {minimum>0&&<button onClick={()=>update({nota:0})}>Nota {minimum}+ <X size={14}/></button>}
      {hide&&<button onClick={()=>update({ocultar:0})}>Sem avaliados <X size={14}/></button>}
    </div>}
    {q&&logged&&<Link className="lm-cast" to={'/listas/atores?q='+encodeURIComponent(q)}><Users size={16}/>Buscar nos atores</Link>}
    {query.isError&&!query.data&&<div className="lm-feedback" role="alert">Não foi possível carregar o catálogo.<button onClick={()=>query.refetch()}>Tentar novamente</button></div>}
    {query.isPending?<div className="lm-posters" role="status" aria-label="Carregando títulos">{Array.from({length:6},(_,i)=><div className="lm-loading" key={i}/>)}</div>:
      !!query.data&&!filtered.length?<div className="lm-feedback"><Search/><p>{query.hasNextPage?'Nenhuma correspondência neste grupo.':'Nenhum título encontrado.'}</p>{active&&<button onClick={reset}>Limpar filtros</button>}</div>:
      <div className="lm-posters">{filtered.map(item=><MediaCard key={item.id} id={item.id} type={type}
        title={describe(item).title} posterPath={item.poster_path} voteAverage={item.vote_average}
        releaseDate={describe(item).date} userRating={ratings[item.id]||null}/>)}</div>}
    {grouped ? query.hasNextPage&&<div className="lm-more">
      <button className="lm-primary" disabled={query.isFetching} onClick={()=>query.fetchNextPage()}>
        {query.isFetching?'Buscando…':query.isFetchNextPageError?'Tentar novamente':'Buscar mais títulos'}
      </button>
    </div> : <Pagination currentPage={page} totalPages={query.data?.pages[0].total||0} onPageChange={p=>{
      update({p:p===1?0:p});window.scrollTo(0,0);
    }}/>}
  </div>;
}
