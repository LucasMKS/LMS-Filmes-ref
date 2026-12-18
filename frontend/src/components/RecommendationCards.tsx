import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, Ellipsis, Heart, Sparkles, Star, Users } from 'lucide-react';
import type { Recommendation, RecommendationReference, RecommendationType } from '../types';
import { genres } from '../utils/genres';
import { MediaActions, MediaCard } from './MediaCard';

const score = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const details = (type:RecommendationType,id:number)=>(type==='movie'?'/filmes/':'/series/')+id;

interface Props {
  item:Recommendation;
  type:RecommendationType;
  references:Map<number,RecommendationReference>;
  options:(item:Recommendation)=>void;
}

function Reason({item,type,references,expanded=false}:Omit<Props,'options'> & {expanded?:boolean}) {
  const ref=references.get(item.referenceIds[0]);
  if (!ref) return expanded?<span className="rc-popular"><Sparkles size={16}/>Descoberta do catálogo</span>:null;
  const title=ref.title || (type==='movie'?'Filme':'Série')+' #'+ref.id;
  const Icon=ref.rating!=null?Star:Heart;
  const label=ref.rating!=null?'Você deu '+score.format(ref.rating)+' a ':ref.favorite?'Você favoritou ':'Você pediu mais como ';
  return <Link className="rc-reason" to={details(type,ref.id)} title={label+title} aria-label={label+title}>
    <Icon size={14} fill="currentColor" aria-hidden/>
    <span>{expanded?<>{label}<strong>{title}</strong></>:<>Similar a <strong>{title}</strong></>}</span>
    {expanded&&<ArrowUpRight size={14} aria-hidden/>}
  </Link>;
}

function Options({item,options}:Pick<Props,'item'|'options'>) {
  return <button className="rc-hide" aria-haspopup="dialog" onClick={()=>options(item)} aria-label={'Opções de recomendação — '+item.title}
    title="Ajustar recomendações"><Ellipsis size={17}/></button>;
}

export function SuggestedCard(props:Props) {
  const {item,type}=props;
  return <div className="rc-card">
    <MediaCard id={item.id} type={type} title={item.title} posterPath={item.posterPath}
      voteAverage={item.voteAverage} releaseDate={item.releaseDate}/>
    <Options {...props}/>
    <Reason {...props}/>
  </div>;
}

interface FeatureProps extends Props {
  current:number;
  total:number;
  move:(step:number)=>void;
}

export function SuggestedFeature(props:FeatureProps) {
  const {item,type,current,total,move}=props;
  const image=item.backdropPath || item.posterPath;
  const genre=item.genreIds.map(id=>genres[id]).find(Boolean);
  return <section className="rc-feature" aria-label="Sugestão em destaque">
    {image&&<img className="rc-art" key={image} alt="" fetchPriority="high" decoding="async"
      src={'https://image.tmdb.org/t/p/w780'+image}
      srcSet={item.backdropPath?'https://image.tmdb.org/t/p/w780'+image+' 780w, https://image.tmdb.org/t/p/w1280'+image+' 1280w':undefined}
      sizes="(max-width: 700px) 100vw, (max-width: 1280px) 80vw, 1024px"
      onError={event=>{event.currentTarget.hidden=true;}}/>}
    <div className="rc-story">
      <div aria-live="polite" aria-atomic="true">
        <Reason {...props} expanded/>
        <h2>{item.title}</h2>
        <div className="rc-meta">
          {item.voteAverage>0&&<span title="Nota do TMDB"><Users size={15}/>TMDB {score.format(item.voteAverage)}</span>}
          <span>{item.releaseDate.slice(0,4)}</span>
          {genre&&<span>{genre}</span>}
        </div>
      </div>
      <div className="rc-buttons">
        <Link className="lm-primary" to={details(type,item.id)}>Ver detalhes <ArrowUpRight size={17}/></Link>
        <MediaActions key={item.id} id={item.id} type={type} title={item.title} expanded/>
      </div>
    </div>
    <Options {...props}/>
    {total>1&&<div className="rc-cycle">
      <button aria-label="Sugestão anterior" onClick={()=>move(-1)}><ChevronLeft size={19}/></button>
      <span>{current+1} / {total}</span>
      <button aria-label="Próxima sugestão" onClick={()=>move(1)}><ChevronRight size={19}/></button>
    </div>}
  </section>;
}
