import { useProfile } from '../hooks/useProfile';
import { catalogQuery, getGenreIndex } from '../hooks/useGenreIndex';
import { catalogTitle, missingCards, type CatalogCards } from '../utils/catalogTitles';
import { memo, useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQueries } from '@tanstack/react-query';
import {
  CalendarDays, ChartColumn, ChevronDown, ChevronRight, CirclePlay, Clapperboard,
  Film, History, Layers, ListFilter, Star, Tv, X
} from 'lucide-react';
import { CatalogImage } from '../components/CatalogImage';
import { LoadMore } from '../components/LoadMore';
import { dashboardApi } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import type { ActivityPage, ActivityType, HistoryEntry } from '../types';
import { statsYear } from '../utils/stats';
import './history.css';

const filters = [
  ['','all','Toda a atividade'],
  ['filmes','movie','Filmes avaliados'],
  ['series','serie','Séries avaliadas'],
  ['temporadas','season','Temporadas avaliadas'],
  ['episodios','episode','Episódios avaliados'],
  ['vistos','watched','Episódios vistos'],
] as const;
const labels = {
  movie: ['Filme avaliado',Film],
  serie: ['Série avaliada',Tv],
  season: ['Temporada avaliada',Layers],
  episode: ['Episódio avaliado',Clapperboard],
  watched: ['Episódio visto',CirclePlay],
} as const satisfies Record<ActivityType,readonly [string,typeof Film]>;
const score = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const month = new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'});
const weekday = new Intl.DateTimeFormat('pt-BR',{weekday:'long'});

type Day = {date:string; items:HistoryEntry[]};

type CatalogPage={data?:CatalogCards; isLoading:boolean};

function groupByDay(pages:ActivityPage[],catalog:CatalogPage[]) {
  const groups:Day[]=[];
  for (const [index,page] of pages.entries()) {
    const cards=catalog[index];
    for (const entry of page.items) {
      // A API registra datas locais. Não aplicar o fuso do aparelho sobre a data do registro.
      const date=entry.date.slice(0,10);
      let day=groups[groups.length-1];
      if (!day || day.date!==date) {
        day={date,items:[]};
        groups.push(day);
      }
      const {title,posterPath}=catalogTitle(entry,cards?.data,cards?.isLoading);
      day.items.push(title===entry.title && posterPath===entry.posterPath?entry:{...entry,title,posterPath});
    }
  }
  return groups;
}

function entryLink(item:HistoryEntry) {
  const id=encodeURIComponent(item.mediaId);
  if (item.type==='movie') return '/filmes/'+id;
  let path='/series/'+id;
  if (item.season!=null) path+='/season/'+item.season;
  if (item.episode!=null) path+='#episodio-'+item.episode;
  return path;
}

const Activity = memo(function Activity({item}:{item:HistoryEntry}) {
  const [label,Icon]=labels[item.type];
  return <li>
    <Link to={entryLink(item)} className="ht-entry" data-kind={item.type}>
      <CatalogImage className="ht-poster" width="92" height="138" alt=""
        src={item.posterPath?'https://image.tmdb.org/t/p/w92'+item.posterPath:''}/>
      <div className="ht-info">
        <span><Icon size={15} aria-hidden/>{label}</span>
        <strong title={item.title??undefined}>{item.title}</strong>
        {item.season!=null && <small>
          {item.season===0?'Especiais':'Temporada '+item.season}
          {item.episode!=null && ' · Episódio '+item.episode}
        </small>}
        {item.repeats>0 && <small>{item.repeats===1?'1 reprise':item.repeats+' reprises'}</small>}
      </div>
      {item.rating!=null && <span className="ht-score">
        <Star size={15} fill="currentColor" aria-hidden/>
        <span className="sr-only">Nota atual </span>{score.format(item.rating)}
      </span>}
      <ChevronRight className="ht-arrow" size={18} aria-hidden/>
    </Link>
  </li>;
});

function ActivityDay({day}:{day:Day}) {
  const date = new Date(day.date+'T12:00:00');
  return <section className="ht-day" aria-labelledby={'day-'+day.date}>
    <h2 id={'day-'+day.date}>
      <time dateTime={day.date}>
        <b>{date.getDate()}</b>{' '}
        <span>de {month.format(date)}{' '}<small>{weekday.format(date)}</small></span>
      </time>
    </h2>
    <ul>{day.items.map(item=><Activity key={item.key} item={item}/>)}</ul>
  </section>;
}

export default function HistoryPage() {
  const owner = useAuthStore(state=>state.user?.id);
  const [params,setParams] = useSearchParams();
  const year = statsYear(params.get('ano'));
  const [selected,type] = filters.find(([key])=>key===params.get('tipo')) || filters[0];
  const filtered = !!(year || selected);
  const select=(name:string,value:string)=>{
    const next = new URLSearchParams(params);
    if (value) next.set(name,value);
    else next.delete(name);
    setParams(next,{replace:true});
  };
  const {settings,allows,loading}=useProfile();
  const {key}=useLocation();
  const query = useInfiniteQuery({
    queryKey:['history',owner,year,type,settings.hiddenGenres,key], enabled:!loading,
    initialPageParam:undefined as string | undefined,
    queryFn: async ({pageParam,signal})=>{
      const {data} = await dashboardApi.getHistory(year,type,pageParam,signal);
      if (!Array.isArray(data?.items) || !Array.isArray(data.years)) throw new Error('Histórico indisponível');
      // Só busca os gêneros desta página. O restante do histórico permanece
      // visível enquanto chega o próximo lote.
      const hadItems=data.items.length>0;
      if(!hadItems||!settings.hiddenGenres.length) return {...data,hadItems};
      const cards=await getGenreIndex(data.items.map(item=>({type:item.type,id:item.mediaId})),signal);
      const items=data.items.filter(item=>allows((item.type==='movie'?cards.movies:cards.series)[item.mediaId]))
        .map(item=>({...item,...catalogTitle(item,cards)}));
      return {...data,items,hadItems};
    },
    getNextPageParam:page=>page.nextCursor ?? undefined,
    gcTime:120000, refetchOnMount:'always', retry:false, refetchOnWindowFocus:false, refetchOnReconnect:false, networkMode:'always',
  });
  const hasActivity=query.data?.pages.some(page=>page.hadItems);
  // Sem filtro de gênero, exibe o histórico imediatamente e completa só as fichas ausentes de cada lote.
  const filteredByGenre=settings.hiddenGenres.length>0;
  const queries=useMemo(()=>filteredByGenre?[]:query.data?.pages.map((page,i)=>
    catalogQuery(missingCards(page.items),'history-'+i))??[],[query.data,filteredByGenre]);
  const catalog=useQueries({queries,combine:results=>results.map(({data,isLoading})=>({data,isLoading}))});
  const days=useMemo(()=>groupByDay(query.data?.pages || [],catalog),[query.data,catalog]);
  const years=[...new Set([...(year?[year]:[]),...(query.data?.pages[0]?.years||[])])].sort((a,b)=>b-a);
  return <div className="lm-wrap lm-library lm-timeline">
    <header className="ht-top">
      <h1>Histórico</h1>
      <Link to={'/estatisticas'+(year?'?ano='+year:'')}><ChartColumn size={17}/>Estatísticas</Link>
    </header>
    <div className="ht-tools">
      <label>
        <ListFilter size={17}/>
        <select aria-label="Tipo de atividade" value={selected} onChange={e=>select('tipo',e.target.value)}>
          {filters.map(([key,,name])=><option key={key} value={key}>{name}</option>)}
        </select>
        <ChevronDown size={16}/>
      </label>
      <label>
        <CalendarDays size={17}/>
        <select aria-label="Ano do histórico" value={year||''} onChange={e=>select('ano',e.target.value)}>
          <option value="">Todos os anos</option>
          {years.map(n=><option value={n} key={n}>{n}</option>)}
        </select>
        <ChevronDown size={16}/>
      </label>
      {filtered && <Link to="/historico" replace><X size={16}/>Limpar filtros</Link>}
    </div>
    {query.isPending && <div className="ht-loading" role="status">
      <span>Carregando histórico…</span><div/><div/><div/>
    </div>}
    {query.isError && !query.data && <div className="ht-message" role="alert">
      <h2>Não foi possível carregar o histórico</h2>
      <button className="lm-primary" onClick={()=>query.refetch()}>Tentar novamente</button>
    </div>}
    {query.data && !hasActivity && <div className="ht-message" role="status">
      <History size={32}/>
      <h2>{filtered?'Nenhuma atividade com esses filtros':'Seu histórico começa aqui'}</h2>
      {filtered?<Link className="lm-primary" to="/historico" replace>Ver todo o histórico</Link>:<>
        <p>Avalie um título ou marque um episódio como visto para registrá-lo aqui.</p>
        <Link className="lm-primary" to="/filmes">Explorar filmes</Link>
      </>}
    </div>}
    {hasActivity && !days.length && <p className="ht-note">Os títulos deste período estão ocultos no <Link to="/perfil">perfil</Link>.</p>}
    {hasActivity && <>
      <p className="ht-note">As datas indicam a primeira avaliação ou a marcação como visto. As notas e as reprises mostram os valores atuais.</p>
      <div className="ht-feed">{days.map(day=><ActivityDay key={day.date} day={day}/>)}</div>
      {query.hasNextPage ?
        <LoadMore automatic={!!days.length} load={()=>query.fetchNextPage()} busy={query.isFetching} failed={query.isFetchNextPageError}
          label="Ver mais atividades"/> :
        <p className="ht-end" role="status">Fim do histórico{filtered?' filtrado':''}</p>}
    </>}
  </div>;
}
