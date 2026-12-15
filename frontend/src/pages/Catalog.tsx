import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronLeft, ChevronRight, EyeOff, Search, Star, X, Users, SlidersHorizontal } from 'lucide-react';
import { movieApi, serieApi } from '../services/api';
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
  10765:'Ficção e fantasia',10764:'Reality',10762:'Infantil',10768:'Guerra e política',
};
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
  const tab=Number(params.get('aba'))||0;
  const [label,fetchPage]=tabs[tab]??tabs[0];
  const ratings=useUserRatingsStore(s=>film?s.movieRatings:s.serieRatings);
  const logged=useAuthStore(s=>s.isAuthenticated);
  const [minimum,setMinimum]=useState(0);
  const [hide,setHide]=useState(false);
  const [filters,setFilters]=useState(false);
  const query=useQuery({
    queryKey:['catalog',type,label,q,page],
    queryFn: async()=>{
      const response=await (q?(film?movieApi:serieApi).search(q,page):fetchPage(page));
      if(!Array.isArray(response.data.results))throw new Error('Resposta inválida');
      return response.data;
    },
    staleTime:120000, gcTime:300000, retry: false, refetchOnWindowFocus:false
  });
  const items:(TmdbMovie|TmdbSerie)[]=query.data?.results??[];
  const filtered=items.filter(item=>(item.vote_average||0)>=minimum && !(hide&&logged&&ratings[item.id]));
  const base=film?'/filmes/':'/series/';
  const name=film?'Filmes':'Séries';
  const reset=()=>{setMinimum(0);setHide(false);};
  const heading=<> {q?'Resultados para “'+q+'”':name} </>;
  return <div className="lm-wrap lm-catalog">
    {!q&&page===1&&logged&&<Suspense fallback={null}><Resume/></Suspense>}
    {!q&&page===1&&items.length>0&&<Feature key={label} items={items} base={base}/>}
    {query.isPending&&!q&&page===1&&<div className="lm-feature lm-empty-art" aria-hidden/>}
    <div className="lm-tools">
      {q||page!==1||!items.length?<h1>{heading}</h1>:<h2>{heading}</h2>}
      {q?<Link className="lm-filter" to={film?'/':'/series'}><X size={16}/> Limpar</Link>:
        <div className="lm-tabs" role="group" aria-label="Categoria">
          {tabs.map(([title],i)=><button key={title} aria-pressed={label===title} onClick={()=>change(i?{aba:String(i)}:{})}>{title}</button>)}
        </div>}
      <button className="lm-filter" aria-pressed={filters} aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={16}/>Filtros{(minimum>0||hide)&&' •'}</button>
    </div>
    {filters&&<div className="lm-options">
      <span>Nota mínima nesta página</span>
      {[0,7,8].map(n=><button key={n} aria-pressed={minimum===n} onClick={()=>setMinimum(n)}>{n?n+'+':'Todas'}</button>)}
      {logged&&<button aria-pressed={hide} onClick={()=>setHide(!hide)}><EyeOff size={16}/>Ocultar avaliados</button>}
      <button onClick={reset}>Limpar filtros</button>
    </div>}
    {q&&logged&&<Link className="lm-cast" to={'/listas/atores?q='+encodeURIComponent(q)}><Users size={16}/>Buscar nos atores</Link>}
    {query.isError&&<div className="lm-feedback" role="alert">Não foi possível carregar o catálogo.<button onClick={()=>query.refetch()}>Tentar novamente</button></div>}
    {query.isPending?<div className="lm-posters" role="status" aria-label="Carregando títulos">{Array.from({length:6},(_,i)=><div className="lm-loading" key={i}/>)}</div>:
      !query.isError&&!filtered.length?<div className="lm-feedback"><Search/><p>{items.length?'Nenhum título nesta página corresponde aos filtros.':'Nenhum título encontrado.'}</p>{items.length>0&&<button onClick={reset}>Limpar filtros</button>}</div>:
      <div className="lm-posters">{filtered.map(item=><MediaCard key={item.id} id={item.id} type={type}
        title={describe(item).title} posterPath={item.poster_path} voteAverage={item.vote_average}
        releaseDate={describe(item).date} userRating={ratings[item.id]||null}/>)}</div>}
    <Pagination currentPage={page} totalPages={query.data?.total_pages||1} onPageChange={p=>{
      const next=new URLSearchParams(params);next.set('p',String(p));change(next);window.scrollTo(0,0);
    }}/>
  </div>;
}
