import { useCatalogCards, useGenreIndex } from '../hooks/useGenreIndex';
import { useRef, useState, type TouchEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { CalendarDays, ChartColumn, ChevronDown, ChevronLeft, ChevronRight, Clapperboard,
  Download, Film, History, Layers, PlayCircle, RotateCcw, Star, Tv } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { dashboardApi, serieApi } from '../services/api';
import { CatalogImage } from '../components/CatalogImage';
import type { Retrospective, RetrospectiveTitle } from '../types';
import { statsYear, ratingsLink } from '../utils/stats';
import './retrospective.css';

const integer=new Intl.NumberFormat('pt-BR');
const decimal=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const amount=(n:number,singular:string,plural:string)=>integer.format(n)+' '+(n===1?singular:plural);
const chapters={summary:'Resumo',ratings:'Notas',series:'Séries',months:'Ritmo'};
type Chapter=keyof typeof chapters;

function Summary({data:d}:{data:Retrospective}) {
  const hours=Math.floor(d.estimatedMinutes/60);
  const minutes=d.estimatedMinutes%60;
  return <div className="yr-cover">
    <div className="yr-scene" aria-hidden="true"><b>{d.year}</b></div>
    <div className="yr-summary">
      <span className="yr-kicker"><Clapperboard size={17}/>Seu ano em cena</span>
      <h2>
        {d.estimatedMinutes>0?<>{hours>0&&<>{integer.format(hours)}<small> h</small></>}
          {minutes>0&&<> {minutes}<small> min</small></>}</>:
          <>{d.activeDays}<small> {d.activeDays===1?'dia':'dias'}</small></>}
      </h2>
      <p>{d.estimatedMinutes?'Tempo de tela estimado':'Com atividade registrada'}</p>
      <div className="yr-numbers">
        <Link to={ratingsLink('filmes',d.year)}><Film/><b>{integer.format(d.movies)}</b>
          <span>{d.movies===1?'Filme avaliado':'Filmes avaliados'}</span></Link>
        <Link to={ratingsLink('series',d.year)}><Tv/><b>{integer.format(d.series)}</b>
          <span>{d.series===1?'Série avaliada':'Séries avaliadas'}</span></Link>
        <Link to={'/historico?tipo=vistos&ano='+d.year}><PlayCircle/><b>{integer.format(d.watched)}</b>
          <span>{d.watched===1?'Episódio visto':'Episódios vistos'}</span></Link>
      </div>
    </div>
  </div>;
}

const categories=[
  {type:'movie',label:'Filmes',icon:Film},
  {type:'serie',label:'Séries',icon:Tv},
  {type:'season',label:'Temporadas',icon:Layers},
  {type:'episode',label:'Episódios',icon:PlayCircle},
] as const;

type RankedItem=RetrospectiveTitle|Retrospective['mostWatched'][number];

function rankLink(item:RankedItem) {
  const id=encodeURIComponent(item.id);
  if ('type' in item && item.type==='movie') return '/filmes/'+id;
  let path='/series/'+id;
  if ('season' in item && item.season!=null) path+='/season/'+item.season;
  if ('episode' in item && item.episode!=null) path+='#episodio-'+item.episode;
  return path;
}

function ratingLabel(item:RetrospectiveTitle) {
  if (item.type==='episode') {
    const season=item.season===0?'Especial':'Temporada '+item.season;
    return <><span className="sr-only">{season}, episódio {item.episode}</span>
      <span aria-hidden="true">{item.season===0?'Especial':'T'+item.season} · E{item.episode}</span></>;
  }
  if (item.type==='season') return item.season===0?'Especiais':'Temporada '+item.season;
  return item.type==='movie'?'Filme':'Série';
}

function localRankTitle(item:RankedItem) {
  const title=item.title?.trim();
  // O catálogo antigo pode ter "Item 123" mesmo com capa. Só descarte se o ID for o do próprio título.
  const placeholderId=title?.match(/^(?:item|filme|s[ée]rie)\s+#?(\d+)$/i)?.[1];
  return placeholderId===String(item.id)?undefined:title;
}

function RankedCards({items}:{items:RankedItem[]}) {
  // Só busca detalhes da categoria aberta, uma vez por temporada, mesmo com vários episódios.
  const seasons=new Map<string,{id:number;season:number}>();
  const rows=items.map(item=>{
    const type='type' in item && item.type==='movie'?'movie':'serie';
    const fallback=(type==='movie'?'Filme':'Série')+' #'+item.id;
    const season='season' in item?item.season:null;
    const key=item.id+'-'+season;
    if (season!=null) seasons.set(key,{id:Number(item.id),season});
    return {item,type,fallback,title:localRankTitle(item),poster:item.posterPath?.trim(),key};
  });
  const keys=[...seasons.keys()];
  const details=useQueries({queries:[...seasons.values()].map(({id,season})=>({
    queryKey:['retrospective-season',id,season],
    queryFn:async({signal}:{signal:AbortSignal})=>(await serieApi.getSeasonDetails(id,season,signal)).data,
    staleTime:300000, retry:false, refetchOnWindowFocus:false,
  }))});
  const missing=rows.filter(row=>!row.title||!row.poster).map(({type,item})=>({type,id:item.id}));
  const {data:cards,isLoading}=useCatalogCards(missing);
  return <ol className="yr-rank" aria-busy={isLoading}>
    {rows.map(({item,type,fallback,title:localTitle,poster,key},i)=>{
      const movie=type==='movie'?cards?.movies[item.id]:undefined;
      const serie=type==='serie'?cards?.series[item.id]:undefined;
      const name=movie?.title||serie?.name;
      const title=localTitle||name?.trim()||(isLoading?'Carregando…':fallback);
      const season='season' in item && item.season!=null?details[keys.indexOf(key)]?.data:undefined;
      const episode='episode' in item && item.episode!=null
        ?season?.episodes?.find(e=>e.episode_number===item.episode)?.name?.trim():undefined;
      const posterPath=season?.poster_path||poster||movie?.poster_path||serie?.poster_path;
      const path=rankLink(item);
      return <li key={path}>
        <Link to={path}>
          <div>
            <CatalogImage src={posterPath?'https://image.tmdb.org/t/p/w342'+posterPath:''} alt="" width="342" height="513"/>
            <b>0{i+1}</b>
          </div>
          <strong title={episode||title}>{episode||title}</strong>
          {episode&&<em title={title}>{title}</em>}
          <span>{'rating' in item?<><Star fill="currentColor" size={15}/>{decimal.format(item.rating)}
            <small>{ratingLabel(item)}</small></>:amount(item.episodes,'episódio','episódios')}</span>
        </Link>
      </li>;
    })}
  </ol>;
}

function Ranking({data,byRating}:{data:Retrospective;byRating:boolean}) {
  const [selected,select]=useState<RetrospectiveTitle['type']>('movie');
  const tabs=byRating?categories.filter(c=>data.topRated?.some(item=>item.type===c.type)):[];
  const active=tabs.find(tab=>tab.type===selected)??tabs[0];
  const items=byRating?(data.topRated?.filter(item=>item.type===active?.type)??data.bestRated):data.mostWatched;
  return <div className="yr-panel">
    <span className="yr-kicker">{byRating?<Star size={16}/>:<Tv size={17}/>}{data.year}</span>
    <h2>{byRating?'Suas maiores notas':'Séries mais vistas'}</h2>
    {byRating?data.averageRating!=null&&<p>Sua média para filmes e séries foi {decimal.format(data.averageRating)}.</p>:
      <p>{amount(data.watched,'episódio marcado como visto','episódios marcados como vistos')} no ano.</p>}
    {tabs.length>1&&<div className="yr-tabs" role="tablist" aria-label="Maiores notas por categoria">
      {tabs.map(({type,label,icon:Icon},i)=><button key={type} id={'yr-'+type} role="tab"
        aria-selected={type===active.type} aria-controls="yr-ranking" tabIndex={type===active.type?0:-1}
        onClick={()=>select(type)} onKeyDown={event=>{
          if (event.altKey||event.ctrlKey||event.metaKey) return;
          const next=event.key==='ArrowRight'?i+1:event.key==='ArrowLeft'?i-1:
            event.key==='Home'?0:event.key==='End'?tabs.length-1:null;
          if (next===null) return;
          event.preventDefault();
          event.stopPropagation();
          const tab=tabs[(next+tabs.length)%tabs.length];
          select(tab.type);
          document.getElementById('yr-'+tab.type)?.focus();
        }}><Icon size={16} aria-hidden="true"/>{label}</button>)}
    </div>}
    {tabs.length===1&&<p className="yr-category">{active.label}</p>}
    {tabs.length>1?<div id="yr-ranking" role="tabpanel" aria-labelledby={'yr-'+active.type}>
      <RankedCards items={items}/>
    </div>:<RankedCards items={items}/>}
  </div>;
}

function Rhythm({data:d}:{data:Retrospective}) {
  const peak=d.months.reduce((a,b)=>a.activities>=b.activities?a:b);
  const [selected,setSelected]=useState(peak.month);
  const month=d.months[selected-1];
  const start=d.streakStart?.slice(5,10).split('-').reverse().join('/');
  return <div className="yr-panel yr-rhythm">
    <span className="yr-kicker"><CalendarDays size={17}/>{d.year}</span>
    <h2>{amount(d.activeDays,'dia com atividade','dias com atividade')}</h2>
    <p>{d.longestStreak>1?'Sua maior sequência foi de '+d.longestStreak+' dias, a partir de '+start+'.':
      'Cada dia conta uma vez, mesmo com várias atividades.'}</p>
    <div className="yr-chart" role="group" aria-label="Atividades por mês">
      {d.months.map(m=><button key={m.month} aria-pressed={m.month===selected} onClick={()=>setSelected(m.month)}
        aria-label={monthNames[m.month-1]+', '+amount(m.activities,'atividade','atividades')}>
        <span><i style={{height:(m.activities?Math.max(2,m.activities/peak.activities*100):0)+'%'}}/></span>
        <b>{monthNames[m.month-1].slice(0,3)}</b>
      </button>)}
    </div>
    <div className="yr-month" aria-live="polite">
      <strong>{monthNames[selected-1]}</strong>
      <span>{amount(month.activities,'atividade','atividades')} em {amount(month.activeDays,'dia','dias')}</span>
      {month.activities===peak.activities&&<b>Pico do ano</b>}
    </div>
    <p>Inclui avaliações de filmes, séries, temporadas e episódios, além das marcações de episódios vistos.</p>
  </div>;
}

function Story({data}:{data:Retrospective}) {
  const steps:Chapter[]=['summary'];
  if ((data.topRated??data.bestRated).length) steps.push('ratings');
  if (data.mostWatched.length) steps.push('series');
  steps.push('months');
  const [index,go]=useState(0);
  const [saving,setSaving]=useState(false);
  const [failed,setFailed]=useState(false);
  const start=useRef<{x:number;y:number}|null>(null);
  const current=steps[index];
  const last=index===steps.length-1;
  const move=(n:number)=>go(Math.max(0,Math.min(steps.length-1,index+n)));
  const swipe=(event:TouchEvent)=>{
    const point=start.current;
    start.current=null;
    if (!point||!event.changedTouches.length) return;
    const dx=event.changedTouches[0].clientX-point.x;
    const dy=event.changedTouches[0].clientY-point.y;
    if (Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.6) move(dx<0?1:-1);
  };
  const download=async()=>{
    setSaving(true);
    setFailed(false);
    try {
      const {savePoster}=await import('../utils/yearPoster');
      await savePoster(data);
    } catch { setFailed(true); }
    finally { setSaving(false); }
  };
  return <>
    <section aria-label={'Retrospectiva de '+data.year} className="yr-book" tabIndex={0}
      onKeyDown={event=>{
        if (event.altKey||event.metaKey||event.ctrlKey) return;
        if (event.key==='ArrowLeft'||event.key==='ArrowRight') {
          event.preventDefault();
          move(event.key==='ArrowRight'?1:-1);
        }
      }}>
      <div className="yr-stage" onTouchStart={e=>{
        const point=e.touches[0];
        start.current=e.touches.length===1?{x:point.clientX,y:point.clientY}:null;
      }} onTouchEnd={swipe} onTouchCancel={()=>{start.current=null;}}>
        {current==='summary'?<Summary data={data}/>:current==='months'?<Rhythm data={data}/>:
          <Ranking data={data} byRating={current==='ratings'}/>}
      </div>
      <nav className="yr-controls" aria-label="Capítulos">
        <button aria-label="Capítulo anterior" disabled={!index} onClick={()=>move(-1)}><ChevronLeft size={19}/></button>
        <div>{steps.map((step,i)=><button key={step} aria-current={step===current?'step':undefined}
          aria-label={chapters[step]} onClick={()=>go(i)}><span>{chapters[step]}</span></button>)}</div>
        <span className="sr-only" aria-live="polite">{chapters[current]}, capítulo {index+1} de {steps.length}</span>
        <button className="lm-primary" onClick={()=>last?go(0):move(1)}>
          {last?<>Rever<RotateCcw size={16}/></>:<>Avançar<ChevronRight size={17}/></>}
        </button>
      </nav>
    </section>
    <div className="yr-actions">
      <Link to={'/historico?ano='+data.year}><History size={17}/>Histórico de {data.year}</Link>
      <button onClick={download} disabled={saving}><Download size={17}/>{saving?'Preparando…':'Baixar pôster'}</button>
    </div>
    {failed&&<p role="alert">Não foi possível gerar o pôster. Tente novamente.</p>}
    <details className="yr-help">
      <summary>Como calculamos os números</summary>
      <p>Em Notas, mostramos até três destaques por categoria. Usamos a nota atual e o ano da primeira avaliação.
        Em caso de empate, a avaliação mais recente vem primeiro.</p>
      <p>Temporadas e episódios usam suas próprias notas. Eles contam no gráfico de atividade, mas a média considera apenas filmes e séries.</p>
      <p>Estimamos 2 horas por filme ou reprise e 45 minutos por episódio marcado como visto.
        Reprises de filmes entram no ano da primeira avaliação e não criam dias de atividade. O cálculo inclui {amount(data.movieReplays,'reprise','reprises')}.</p>
      <p>O pôster contém apenas os números do ano e é gerado neste dispositivo.</p>
    </details>
  </>;
}

export default function RetrospectivePage() {
  const owner=useAuthStore(s=>s.user?.id);
  const [params,setParams]=useSearchParams();
  const year=statsYear(params.get('ano'));
  const {data:report,isPending,isError,refetch}=useQuery({
    queryKey:['retrospective',owner,year],
    queryFn:async({signal})=>{
      const {data}=await dashboardApi.getRetrospective(year,signal);
      if (!Array.isArray(data?.months)||data.months.length!==12||!Array.isArray(data.years)
        ||!Array.isArray(data.bestRated)||!Array.isArray(data.mostWatched)
        ||(data.topRated!=null&&!Array.isArray(data.topRated))) throw new Error('Retrospectiva indisponível');
      return data;
    },
    gcTime:0,retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false,networkMode:'always',
  });
  const {checking,visible}=useGenreIndex(report?[
    ...(report.topRated??report.bestRated).map(({type,id})=>({type:type==='movie'?'movie':'serie',id})),
    ...report.mostWatched.map(item=>({type:'serie',id:item.id})),
  ]:[]);
  const data=report && {
    ...report,
    bestRated:report.bestRated.filter(item=>visible(item.type,item.id)),
    topRated:report.topRated?.filter(item=>visible(item.type,item.id)),
    mostWatched:report.mostWatched.filter(item=>visible('serie',item.id)),
  };
  const chosen=year??data?.year;
  const years=[...new Set([...(chosen?[chosen]:[]),...(data?.years||[])])].sort((a,b)=>b-a);
  return <div className="lm-wrap lm-library yr-page">
    <header className="yr-head">
      <h1>Retrospectiva</h1>
      <label>
        <CalendarDays size={17}/>
        <select aria-label="Ano da retrospectiva" value={chosen||''} disabled={!data}
          onChange={event=>setParams({ano:event.target.value})}>
          {!years.length&&<option value="">Ano</option>}
          {years.map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        <ChevronDown size={16}/>
      </label>
      <Link to={'/estatisticas'+(chosen?'?ano='+chosen:'')} aria-label="Estatísticas"><ChartColumn size={18}/><span>Estatísticas</span></Link>
    </header>
    {(isPending||checking)&&<div className="yr-loading" role="status">Preparando sua retrospectiva…</div>}
    {isError&&<div className="lm-feedback" role="alert"><h2>Não foi possível carregar a retrospectiva</h2>
      <button onClick={()=>refetch()}>Tentar novamente</button></div>}
    {data&&!checking&&(data.activeDays?<Story key={data.year} data={data}/>:<div className="lm-feedback yr-empty">
      <Clapperboard size={37}/><h2>Nenhuma atividade em {data.year}</h2>
      {data.years.length?<Link className="lm-primary" to={'/retrospectiva?ano='+data.years[0]}>Ver {data.years[0]}</Link>:<>
        <p>Avalie um título ou marque um episódio como visto para começar.</p>
        <Link className="lm-primary" to="/filmes">Explorar filmes</Link>
      </>}
    </div>)}
  </div>;
}
