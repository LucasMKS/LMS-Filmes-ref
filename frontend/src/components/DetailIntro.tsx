import { useState } from 'react';
import { ArrowLeft, Film, Star, Tv, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { calendarDate, calendarYear } from '../utils/calendar';
import type { TmdbMovie, TmdbSerie } from '../types';
import { Modal } from './Modal';

type Title = TmdbMovie | TmdbSerie;

export function Backdrop({ item }: { item: Title }) {
  const navigate = useNavigate();
  const path = item.backdrop_path;
  return <div className="lm-scene">
    {path && <img src={'https://image.tmdb.org/t/p/w1280'+path}
      srcSet={'https://image.tmdb.org/t/p/w780'+path+' 780w, https://image.tmdb.org/t/p/w1280'+path+' 1280w'}
      sizes="100vw" decoding="async" alt="" onError={e=>{e.currentTarget.hidden=true;}}/>}
    <div className="lm-wrap">
      <button onClick={() => {
        if (window.history.state?.idx > 0) navigate(-1);
        else navigate('title' in item ? '/' : '/series');
      }}><ArrowLeft size={17}/>Voltar</button>
    </div>
  </div>;
}

export function Poster({ path }: { path?:string|null }) {
  const [failed,setFailed]=useState(false);
  return <div className="lm-cover">{path && !failed ?
    <img src={'https://image.tmdb.org/t/p/w342'+path} width="342" height="513" alt=""
      srcSet={'https://image.tmdb.org/t/p/w185'+path+' 185w, https://image.tmdb.org/t/p/w342'+path+' 342w, https://image.tmdb.org/t/p/w500'+path+' 500w'}
      sizes="(max-width: 699px) 28vw, 265px" decoding="async" onError={()=>setFailed(true)}/> : <Film size={34}/>}</div>;
}

const statuses: Record<string,string> = {
  'Returning Series':'Em andamento', Ended:'Finalizada', Canceled:'Cancelada',
  'In Production':'Em produção', Planned:'Planejada', Pilot:'Piloto'
};
function period(item: TmdbSerie) {
  const start = calendarYear(item.first_air_date);
  const end = calendarYear(item.last_air_date);
  if (!start) return '';
  if (item.status === 'Returning Series') return start + ' – presente';
  return end && end !== start ? start + ' – ' + end : start;
}

export function TitleIntro({ item }: { item: Title }) {
  const film = 'title' in item;
  const total = film ? 0 : item.number_of_episodes || item.seasons?.reduce((n,s)=>n+(s.episode_count || 0),0);
  const facts = film
    ? [calendarDate(item.release_date), item.runtime && item.runtime+' min']
    : [period(item), item.number_of_seasons && item.number_of_seasons+(item.number_of_seasons===1?' temporada':' temporadas'),
      total && total+(total===1?' episódio':' episódios')];
  return <div className="lm-detail-title">
    <span className="lm-kind">{film?<Film size={16}/>:<Tv size={16}/>}{film?'Filme':'Série'}
      {!film && item.status && <span>{statuses[item.status] || item.status}</span>}</span>
    <h1>{film?item.title:item.name}</h1>
    <div className="lm-detail-meta">
      {item.vote_average>0&&<strong title={item.vote_count?item.vote_count.toLocaleString('pt-BR')+' votos no TMDB':'Nota no TMDB'}>
        <Star size={15} fill="currentColor"/>{Number(item.vote_average).toFixed(1)}</strong>}
      {facts.filter(Boolean).map(value=><span key={value}>{value}</span>)}
    </div>
    {item.tagline && <p>{item.tagline}</p>}
  </div>;
}

export function Trailer({ video, close }: {video:string, close:()=>void}) {
  return <Modal title="Trailer" className="lm-video" close={close}>
    <div className="lm-dialog-head"><h2>Trailer</h2><button aria-label="Fechar trailer" onClick={close}><X/></button></div>
    <iframe title="Trailer no YouTube" referrerPolicy="strict-origin" src={'https://www.youtube-nocookie.com/embed/'+encodeURIComponent(video)+'?autoplay=1'}
      allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen/>
  </Modal>;
}
