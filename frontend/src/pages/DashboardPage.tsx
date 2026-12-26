import { useGenreIndex } from '../hooks/useGenreIndex';
import { catalogTitle, missingCards } from '../utils/catalogTitles';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, ArrowUpRight, Bookmark, CalendarDays, ChevronDown, ChevronRight,
  CirclePlay, Clock3, Clapperboard, Film, Layers, Radio, RefreshCw, Star, Tv, X
} from 'lucide-react';
import { CatalogImage } from '../components/CatalogImage';
import { useAuthStore } from '../store/useAuthStore';
import { dashboardApi } from '../services/api';
import type { DashboardStats } from '../types';
import { ratingsLink, scoreLabel, statsYear, type Scope } from '../utils/stats';
import './dashboard.css';

const number = new Intl.NumberFormat('pt-BR');
const decimal = new Intl.NumberFormat('pt-BR', {minimumFractionDigits:1, maximumFractionDigits:1});
const count = (n:number, singular:string, plural:string) => number.format(n)+' '+(n===1?singular:plural);
type Report = {stats:DashboardStats; year?:number};

function Reel() {
  return <svg className="ds-reel" viewBox="0 0 202 180" fill="none" stroke="currentColor" aria-hidden>
    <g transform="translate(136 87) rotate(-22)">
      {[86,82,75,19,13,6].map(r=><circle key={r} r={r} strokeWidth={r===82?3:1.6}/>)}
      {Array.from({length:6},(_,i)=><g key={i} transform={'rotate('+60*i+')'}>
        <circle cy="-49" r="20" strokeWidth="2.5"/>
        <circle cy="-49" r="16"/>
        <circle cy="-26" r="2.6" transform="rotate(30)" fill="currentColor"/>
      </g>)}
    </g>
    <path d="M-16 129 Q23 107 70 142 T163 169" strokeWidth="3"/>
    <path d="M-16 137 Q23 115 70 150 T163 177" strokeWidth="4" strokeDasharray="5 5"/>
    <path d="M-16 142 Q23 120 70 155 T163 182" strokeWidth="2"/>
  </svg>;
}

function Overview({stats:s,year}:Report) {
  const [open,setOpen] = useState(false);
  const hours = Math.floor(s.estimatedMinutesSpent / 60);
  const minutes = s.estimatedMinutesSpent % 60;
  const repeats = s.totalMovies-s.totalMoviesRated;
  return <section aria-label="Resumo do período">
    <div className="ds-ticket">
      <div className="ds-time">
        <Reel/>
        <h2><Clock3 size={18}/>Tempo de tela estimado</h2>
        <p className={hours>=10000?'ds-long':undefined}>
          {(!!hours || !minutes) && <>{number.format(hours)}<span>h</span></>}
          {!!minutes && <> {minutes}<span>min</span></>}
        </p>
        <button aria-expanded={open} aria-controls="ds-explain" onClick={()=>setOpen(!open)}>
          Como calculamos <ChevronDown size={15}/>
        </button>
      </div>
      <div className="ds-kpis">
        <Link to={ratingsLink('filmes',year)}>
          <Film/><strong>{number.format(s.totalMoviesRated)}</strong>
          <span>{s.totalMoviesRated===1?'Filme avaliado':'Filmes avaliados'}</span>
          <ArrowUpRight size={15}/>
        </Link>
        <Link to={ratingsLink('series',year)}>
          <Tv/><strong>{number.format(s.totalSeries)}</strong>
          <span>{s.totalSeries===1?'Série avaliada':'Séries avaliadas'}</span>
          <ArrowUpRight size={15}/>
        </Link>
        <Link to={'/historico?tipo=vistos'+(year?'&ano='+year:'')}>
          <CirclePlay/><strong>{number.format(s.totalEpisodesWatched)}</strong>
          <span>{s.totalEpisodesWatched===1?'Episódio visto':'Episódios vistos'}</span>
          <ArrowUpRight size={15}/>
        </Link>
      </div>
    </div>
    <div className="ds-explain" id="ds-explain" hidden={!open}>
      <button aria-label="Fechar explicação" onClick={()=>setOpen(false)}><X size={17}/></button>
      <p>Estimamos 2 horas por filme avaliado ou revisto e 45 minutos por episódio marcado como visto.
        {' '}Neste período, contamos {count(s.totalMovies,'exibição de filme','exibições de filmes')},
        {' '}incluindo {count(repeats,'reprise','reprises')}, e {count(s.totalEpisodesWatched,'episódio','episódios')}.</p>
      <p>Os títulos e as reprises de filmes entram no ano da primeira avaliação.
        {' '}Para episódios, vale a data da marcação. A nota da série por si só não soma episódios.</p>
    </div>
  </section>;
}

const scopes = [['todos','Todos'],['filmes','Filmes'],['series','Séries']] as const;

function Distribution({stats,year}:Report) {
  const [params,setParams] = useSearchParams();
  const type = params.get('tipo');
  const scope:Scope = type==='filmes' || type==='series' ? type : 'todos';
  const setScope=(value:Scope)=>{
    const next=new URLSearchParams(params);
    if(value==='todos') next.delete('tipo');
    else next.set('tipo',value);
    setParams(next,{replace:true});
  };
  const bands = [4,5,6,7,8,9,10].map(bucket=>{
    const raw=stats.distribution.find(item=>item.bucket===bucket);
    const movies=scope==='series'?0:raw?.movies??0;
    const series=scope==='filmes'?0:raw?.series??0;
    return {bucket,movies,series,total:movies+series};
  });
  const max=Math.max(...bands.map(b=>b.total));
  return <section className="ds-panel ds-notes">
    <header>
      <h2>Distribuição das notas</h2>
      <div role="group" aria-label="Filtrar notas por tipo" className="ds-picker">
        {scopes.map(([value,text])=><button key={value} aria-pressed={scope===value}
          onClick={()=>setScope(value)}>{text}</button>)}
      </div>
    </header>
    {max>0 ? <>
      <div className="ds-bars" role="group" aria-label="Títulos por faixa de nota">
        {bands.map(({bucket,movies,series,total})=>{
          const label = count(total,'título','títulos')+' com nota '+scoreLabel(bucket);
          const bar = <>
            <span className="ds-plot">
              <b className={total>=1000?'ds-long':undefined} style={{bottom:(total/max*100)+'%'}}>{number.format(total)}</b>
              <span className="ds-bar" style={{height:(total/max*100)+'%'}}>
                {!!series && <i style={{flex:series}} className="ds-series"/>}
                {!!movies && <i style={{flex:movies}} className="ds-movies"/>}
              </span>
            </span>
            <span className="ds-tick">{bucket===4?'< 5':bucket}</span>
          </>;
          return total ? <Link key={bucket} to={ratingsLink(scope,year,bucket)} aria-label={'Ver '+label}
            title={label+' · '+count(movies,'filme','filmes')+' e '+count(series,'série','séries')}>{bar}</Link> :
            <span key={bucket} aria-label={label}>{bar}</span>;
        })}
      </div>
      <footer>
        {scope!=='series' && <span><i className="ds-movies"/>Filmes</span>}
        {scope!=='filmes' && <span><i className="ds-series"/>Séries</span>}
        <span>Selecione uma barra para ver os títulos</span>
      </footer>
    </> : <p className="ds-none" role="status">Nenhuma avaliação desse tipo no período.</p>}
  </section>;
}

function Mix({stats:s,year}:Report) {
  const total=s.totalMoviesRated+s.totalSeries;
  const percent=s.totalMoviesRated*100/total;
  const share = Math.round(percent);
  const shareLabel = (pct:number, amount:number) =>
    pct===0 && amount>0 ? '<1%' : pct===100 && amount<total ? '>99%' : pct+'%';
  return <section className="ds-panel ds-mix">
    <header><h2>Filmes e séries</h2>
      <Link to={ratingsLink('todos',year)}>Ver avaliações <ArrowRight size={15}/></Link>
    </header>
    <div>
      <div className="ds-ring">
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="44" fill="none" strokeWidth="8" stroke="var(--ds-tv)"/>
          <circle cx="50" cy="50" r="44" fill="none" strokeWidth="8" stroke="var(--lm-gold)"
            pathLength="100" strokeDasharray={percent+' 100'} transform="rotate(-90 50 50)"/>
        </svg>
        <strong className={total>=10000?'ds-long':undefined}>{number.format(total)}</strong><small>{total===1?'título':'títulos'}</small>
      </div>
      <div className="ds-split">
        {([['filmes','Filmes',share,s.totalMoviesRated,s.averageMovieRating],
          ['series','Séries',100-share,s.totalSeries,s.averageSerieRating]] as const).map(([type,label,pct,n,avg])=>
          <Link key={type} to={ratingsLink(type,year)}>
            <span><i className={type==='filmes'?'ds-movies':'ds-series'}/>{label}<b>{shareLabel(pct,n)}</b></span>
            <small>{number.format(n)}<span>Média {n?decimal.format(avg):'—'}</span></small>
          </Link>)}
      </div>
    </div>
    <footer>Média geral <strong><Star size={17} fill="currentColor"/>{decimal.format(s.averageRating)} <small>/ 10</small></strong></footer>
  </section>;
}

function Recent({stats,year}:Report) {
  const {visible,cards,isLoading}=useGenreIndex(stats.recent.map(({type,id})=>({type,id})),missingCards(stats.recent));
  const recent=stats.recent.filter(item=>visible(item.type,item.id));
  if (!recent.length) return null;
  return <section className="ds-recent">
    <header>
      <h2>Avaliações recentes</h2>
      <Link to={'/historico'+(year?'?ano='+year:'')}>Ver histórico <ArrowRight size={16}/></Link>
    </header>
    <div>
      {recent.map(item=>{
        const movie=item.type==='movie';
        const type=movie?'Filme':'Série';
        const {title,posterPath}=catalogTitle(item,cards,isLoading);
        return <Link key={item.type+item.id} to={(movie?'/filmes/':'/series/')+encodeURIComponent(item.id)}>
          <div>
            <CatalogImage src={posterPath?'https://image.tmdb.org/t/p/w342'+posterPath:''} alt="" width="342" height="513"/>
            <span><Star size={14} fill="currentColor"/>{decimal.format(item.rating)}</span>
          </div>
          <strong title={title}>{title}</strong>
          <small>{type}</small>
        </Link>;
      })}
    </div>
  </section>;
}

function Library({data}:{data:DashboardStats['library']}) {
  return <section className="ds-library">
    <h2>Minha biblioteca <small>Agora</small></h2>
    <div>
      <Link to="/watchlist"><Bookmark/><span>Watchlist</span><b>{number.format(data.watchlist)}</b><ChevronRight/></Link>
      <Link to="/watchlist?aba=acompanhando"><Radio/><span>Acompanhando</span><b>{number.format(data.tracking)}</b><ChevronRight/></Link>
      <Link to="/listas"><Layers/><span>Minhas listas <small>{count(data.items,'item','itens')}</small></span>
        <b>{number.format(data.lists)}</b><ChevronRight/></Link>
    </div>
  </section>;
}

function ReportBody({stats,year}:Report) {
  const hasRatings=stats.totalMoviesRated+stats.totalSeries>0;
  return <>
    <Overview stats={stats} year={year}/>
    {hasRatings ? <>
      <div className="ds-grid">
        <Distribution stats={stats} year={year}/>
        <Mix stats={stats} year={year}/>
      </div>
      <Recent stats={stats} year={year}/>
    </> : <div className="ds-message">
      <Film size={36}/>
      <h2>{year?'Nenhuma avaliação em '+year:'Sua primeira avaliação começa aqui'}</h2>
      <p>As notas de filmes e séries vão aparecer aqui conforme você avaliar os títulos.</p>
      {year ? <Link className="lm-primary" to="/estatisticas">Ver todo o período</Link> :
        <Link className="lm-primary" to="/filmes">Explorar filmes <ArrowRight size={16}/></Link>}
    </div>}
    <Link className="ds-year" to={'/retrospectiva'+(year?'?ano='+year:'')}>
      <Clapperboard aria-hidden/>Ver retrospectiva {year||'anual'}<ArrowRight size={18}/>
    </Link>
    <Library data={stats.library}/>
  </>;
}

export function DashboardPage() {
  const owner = useAuthStore(state=>state.user?.id);
  const [params,setParams] = useSearchParams();
  const year=statsYear(params.get('ano'));
  const selectYear=(value:string)=>{
    const next=new URLSearchParams(params);
    if(value) next.set('ano',value);
    else next.delete('ano');
    setParams(next,{replace:true});
  };
  const {data, isPending, isFetching, isError, refetch} = useQuery({
    queryKey:['dashboard',owner,year],
    queryFn:async ({signal})=>{
      const {data}=await dashboardApi.getStats(year,signal);
      if (!data?.library || !Array.isArray(data.distribution) || !Array.isArray(data.years) || !Array.isArray(data.recent)) {
        throw new Error('Resumo indisponível');
      }
      return data;
    },
    gcTime:0, staleTime:0, retry:false, networkMode:'always',
  });
  const options = [...new Set([...(year?[year]:[]),...(data?.years||[])])].sort((a,b)=>b-a);
  return <div className="lm-wrap lm-library lm-stats">
    <header className="ds-head">
      <h1>Estatísticas</h1>
      <div>
        <label>
          <CalendarDays size={17}/>
          <select aria-label="Ano das estatísticas" value={year||''}
            onChange={e=>selectYear(e.target.value)}>
            <option value="">Todo o período</option>
            {options.map(n=><option key={n} value={n}>{n}</option>)}
          </select>
          <ChevronDown size={16}/>
        </label>
        <button onClick={()=>refetch()} disabled={isFetching} title="Atualizar estatísticas" aria-label="Atualizar estatísticas">
          <RefreshCw size={17}/>
        </button>
      </div>
    </header>
    {isPending && <div className="ds-loading" role="status">
      <span>Carregando estatísticas…</span><div/><div/>
    </div>}
    {isError && <div className="ds-message" role="alert">
      <h2>{data?'Não foi possível atualizar as estatísticas':'Não foi possível carregar as estatísticas'}</h2>
      {data && <p>Os números abaixo são da última consulta.</p>}
      <button className="lm-primary" disabled={isFetching} onClick={()=>refetch()}>Tentar novamente</button>
    </div>}
    {data && <ReportBody stats={data} year={year}/>}
  </div>;
}
