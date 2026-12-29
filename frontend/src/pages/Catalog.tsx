import { useProfile } from '../hooks/useProfile';
import { lazy, Suspense, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronLeft, ChevronRight, Eye, EyeOff, Search, Star, X, Users, SlidersHorizontal, Sparkles } from 'lucide-react';
import { apiClient, movieApi, serieApi } from '../services/api';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useAuthStore } from '../store/useAuthStore';
import { MediaCard } from '../components/MediaCard';
import { LoadMore } from '../components/LoadMore';
import { genreOptions, genres } from '../utils/genres';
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

// Só mantém o conteúdo anterior durante a saída. Mudanças de filtro com o
// destaque já fechado não disparam animações nem novas buscas de imagens.
function Highlights({open,children}:{open:boolean;children:ReactNode}) {
  const {reduceMotion}=useProfile();
  const [frame,setFrame]=useState<ReactNode>(null);
  const [enter,setEnter]=useState(false);
  useLayoutEffect(()=>{
    if (open) {
      setFrame(children);
      return;
    }
    setEnter(true);
    if (reduceMotion()) {
      setFrame(null);
      return;
    }
    const timer=window.setTimeout(()=>setFrame(null),220);
    return ()=>clearTimeout(timer);
  },[open,children,reduceMotion]);
  if (!open && !frame) return null;
  return <div className={'lm-highlights'+(!open?' closing':enter?' opening':'')} inert={!open}
    onAnimationEnd={e=>{if(e.target===e.currentTarget && !open)setFrame(null);}}>
    <div>{open?children:frame}</div>
  </div>;
}

export function Catalog({type}:{type:'movie'|'serie'}) {
  const {settings,allows,blocked,loading}=useProfile();
  const film=type==='movie';
  const tabs: ReadonlyArray<(typeof movies)[number] | (typeof series)[number]> = film?movies:series;
  const [params,change]=useSearchParams();
  const q=params.get('q')?.trim() || '';
  const owner=useAuthStore(s=>s.user?.id);
  const [showHidden,setShowHidden]=useState(false);
  useLayoutEffect(()=>setShowHidden(false),[q,type,owner,settings.hiddenGenres]);
  const page=Math.min(500,Math.max(1,parseInt(params.get('p')||'1',10)||1));
  const tab=tabs[Number(params.get('aba'))]?Number(params.get('aba')):0;
  const [label,fetchPage]=tabs[tab];
  const ratings=useUserRatingsStore(s=>film?s.movieRatings:s.serieRatings);
  const logged=useAuthStore(s=>s.isAuthenticated);
  const minimum=[7,8].find(n=>n===Number(params.get('nota')))??0;
  const genre=genreOptions[type].find(id=>id===Number(params.get('genero')))??0;
  const blockedGenre=!q&&blocked(genre);
  const hide=logged&&(params.has('ocultar')?params.get('ocultar')==='1':settings.hideRated);
  const active=!!(genre||minimum||hide);
  const [filters,setFilters]=useState(active);
  const update=(values:Record<string,number>)=>{
    const next=new URLSearchParams(params);
    next.delete('p');
    for(const [key,value] of Object.entries(values)){
      if(key==='ocultar'&&!value&&settings.hideRated)next.set(key,'0');
      else if(value)next.set(key,String(value));
      else next.delete(key);
    }
    change(next);
  };
  const reset=()=>update({genero:0,nota:0,ocultar:0});
  const top=tab===(film?2:3);
  const discover=!q&&(tab===0||top)&&!!(minimum||genre);
  const grouped=hide||settings.hiddenGenres.length>0||(active&&!discover);
  const base=film?'/filmes/':'/series/';
  const name=film?'Filmes':'Séries';
  const matchesFilters=(item:TmdbMovie|TmdbSerie)=>
    (!genre||item.genre_ids?.includes(genre)||item.genres?.some(g=>g.id===genre)) &&
    (item.vote_average||0)>=minimum && !(hide&&ratings[item.id]);
  const query=useInfiniteQuery({
    queryKey:['catalog',type,label,q,page,genre,minimum,hide,settings.hiddenGenres],
    enabled:!loading&&!blockedGenre,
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
      } while(grouped && cursor<=total && cursor-pageParam<4 && results.filter(item=>matchesFilters(item)&&allows(item)).length<20);
      return {results,total,next:cursor<=total?cursor:undefined};
    },
    getNextPageParam:last=>last.next,
    staleTime:120000, gcTime:300000, retry:false,refetchOnWindowFocus:false
  });
  const items=useMemo(()=>Array.from(new Map(
    query.data?.pages.flatMap(group=>group.results).map(item=>[item.id,item] as const)
  ).values()),[query.data]);
  // Conte apenas os títulos únicos desta busca que passam pelos filtros explícitos.
  const candidates=items.filter(matchesFilters);
  const allowed=settings.hiddenGenres.length?candidates.filter(allows):candidates;
  const hiddenCount=q?candidates.length-allowed.length:0;
  const filtered=hiddenCount&&showHidden?candidates:allowed;
  const featuredPage=!genre&&!minimum&&!(hide&&params.has('ocultar'))&&!q&&page===1;
  const feature=featuredPage&&!settings.hideHighlights;
  const heading=<> {q?'Resultados para “'+q+'”':name} </>;
  return <div className="lm-wrap lm-catalog">
    <Highlights open={featuredPage}>
      {featuredPage && <>
        {logged&&<Suspense fallback={null}><Resume/></Suspense>}
        {feature&&filtered.length>0&&<Feature key={label} items={filtered} base={base}/>}
        {feature&&query.isPending&&<div className="lm-feature lm-empty-art" aria-hidden/>}
      </>}
    </Highlights>
    <div className="lm-tools">
      {!feature||!filtered.length?<h1>{heading}</h1>:<h2>{heading}</h2>}
      {q?<Link className="lm-filter" to={{pathname:film?'/filmes':'/series',search:new URLSearchParams([...params].filter(([key])=>key!=='q'&&key!=='p')).toString()}}><X size={16}/> Limpar</Link>:
        <div className="lm-tabs" role="group" aria-label="Categoria">
          {tabs.map(([title],i)=><button key={title} aria-pressed={label===title} onClick={()=>update({aba:i})}>{title}</button>)}
        </div>}
      {logged&&!q&&<Link className="lm-for-you" to={film?'/para-voce':'/para-voce?tipo=series'}>
        <Sparkles size={16}/>Para você
      </Link>}
      <button className="lm-filter" aria-pressed={filters} aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={16}/>Filtros{active&&' •'}</button>
    </div>
    {filters&&<div className="lm-options">
      <select aria-label="Gênero" value={genre} onChange={e=>update({genero:Number(e.target.value)})}>
        <option value={0}>Todos os gêneros</option>
        {genreOptions[type].filter(id=>!blocked(id)||genre===id).map(id=><option key={id} value={id}>{genres[id]}</option>)}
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
    {hiddenCount>0&&<div className="lm-hidden-results">
      {showHidden?<Eye size={18} aria-hidden="true"/>:<EyeOff size={18} aria-hidden="true"/>}
      <span aria-live="polite">{showHidden
        ?'Exibindo também os títulos das categorias ocultas no perfil.'
        :hiddenCount+(hiddenCount===1?' resultado oculto':' resultados ocultos')+' pelas categorias do perfil.'}</span>
      <button type="button" onClick={()=>setShowHidden(value=>!value)}>
        {showHidden?'Ocultar novamente':'Mostrar nesta busca'}
      </button>
    </div>}
    {query.isError&&!query.data&&<div className="lm-feedback" role="alert">Não foi possível carregar o catálogo.<button onClick={()=>query.refetch()}>Tentar novamente</button></div>}
    {blockedGenre?<div className="lm-feedback">Você ocultou {genres[genre]} no perfil.
        <button onClick={reset}>Limpar seleção</button><Link to="/perfil">Rever preferências</Link>
      </div>:query.isPending?<div className="lm-posters" role="status" aria-label="Carregando títulos">{Array.from({length:6},(_,i)=><div className="lm-loading" key={i}/>)}</div>:
      !!query.data&&!filtered.length&&!hiddenCount?<div className="lm-feedback"><Search/><p>{query.hasNextPage?'Nenhuma correspondência neste grupo.':'Nenhum título encontrado.'}</p>{active&&!filters&&<button onClick={reset}>Limpar filtros</button>}
        {!!settings.hiddenGenres.length&&<Link to="/perfil">Rever categorias ocultas</Link>}</div>:
      <div className="lm-posters">{filtered.map(item=><MediaCard key={item.id} id={item.id} type={type}
        title={describe(item).title} posterPath={item.poster_path} voteAverage={item.vote_average}
        releaseDate={describe(item).date} userRating={ratings[item.id]||null}/>)}</div>}
    {query.hasNextPage&&<LoadMore busy={query.isFetching} failed={query.isFetchNextPageError}
      automatic={!!filtered.length} load={()=>query.fetchNextPage({cancelRefetch:false})}/>}
  </div>;
}
