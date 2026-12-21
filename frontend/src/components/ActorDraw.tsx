import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronLeft, Dices, Plus, Search, X } from 'lucide-react';
import { Modal } from './Modal';
import { CatalogImage } from './CatalogImage';
import { PosterScore } from './MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import type { TmdbPerson } from '../types';
import { categories, matchingTitles, normalize, readActorFilters, selections,
  type ActorFilters, type AggregatedMediaItem } from '../utils/actorLibrary';
import { calendarYear } from '../utils/calendar';
import { genres } from '../utils/genres';
import './actorDraw.css';

type Props={
  members:TmdbPerson[]; items:AggregatedMediaItem[]; filters?:ActorFilters;
  hideRated:boolean; loading:boolean; failed:number; retry:()=>void; close:()=>void;
};
const defaults=readActorFilters(new URLSearchParams());
const titleKey=(item:AggregatedMediaItem)=>item.media_type+'-'+item.id;
const toggle=(values:number[],id:number)=>values.includes(id)?values.filter(n=>n!==id):[...values,id];

export default function ActorDraw({members,items,filters,hideRated,loading,failed,retry,close}:Props){
  const {movieRatings,serieRatings,isLoading:loadingRatings}=useUserRatingsStore();
  const [options,setOptions]=useState<ActorFilters>(()=>filters??{...defaults,hideRated});
  const [search,setSearch]=useState('');
  const [cast,setCast]=useState<number[]>([]);
  const [limit,setLimit]=useState(6);
  const [together,setTogether]=useState(false);
  const [picked,setPicked]=useState<string>();
  const drawn=useRef(new Set<string>());
  const heading=useRef<HTMLHeadingElement>(null);
  const {include,mediaTypeFilter,releaseFilter,activeTab}=options;
  const pending=loading||(options.hideRated&&loadingRatings);
  const releaseChoice=filters?.releaseFilter==='upcoming'?'upcoming':'released';

  // A lista inteira participa do sorteio, inclusive os títulos fora da grade visível.
  const eligible=useMemo(()=>{
    const base=matchingTitles(items,{...options,include:[]},movieRatings,serieRatings);
    if(!cast.length)return base;
    const selected=new Set(cast);
    return base.filter(item=>together
      ? item.matchedActors.filter(a=>selected.has(a.id)).length===selected.size
      : item.matchedActors.some(a=>selected.has(a.id)));
  },[items,options,movieRatings,serieRatings,cast,together]);
  const counts=useMemo(()=>{
    const result=new Map<number,number>();
    for(const title of eligible)for(const id of title.genre_ids??[])result.set(id,(result.get(id)??0)+1);
    return result;
  },[eligible]);
  const choices=useMemo(()=>include.length
    ?eligible.filter(item=>item.genre_ids?.some(id=>include.includes(id))):eligible,[eligible,include]);
  const item=picked?choices.find(t=>titleKey(t)===picked):undefined;
  const query=normalize(search);
  const people=useMemo(()=>members.filter(a=>!query||normalize(a.name).includes(query)),[query,members]);
  const visible=useMemo(()=>{
    if(people.length<=limit)return people;
    const selected=new Set(cast);
    return people.filter((person,i)=>i<limit||selected.has(person.id));
  },[cast,limit,people]);
  const categoryIds=categories.filter(id=>counts.has(id)||include.includes(id));
  const inherited=[options.titleFilter && '“'+options.titleFilter+'”',options.minRating>0&&'Nota '+options.minRating+'+',
    (activeTab==='gems'||activeTab==='crossover')&&selections[activeTab],
    ...options.exclude.map(id=>'Sem '+genres[id])].filter(Boolean).join(' · ');

  function change(patch:Partial<ActorFilters>){
    drawn.current.clear();
    setOptions(prev=>({...prev,...patch}));
  }
  function clear(){
    change(defaults);setCast([]);setTogether(false);setSearch('');setLimit(6);
  }
  function choose(id:number){
    const next=toggle(cast,id);
    drawn.current.clear();
    setCast(next);
    if(next.length<2)setTogether(false);
    setSearch('');
  }
  function combine(value:boolean){
    drawn.current.clear();
    setTogether(value);
  }
  function show(key?:string){
    setPicked(key);
    heading.current?.focus({preventScroll:true});
  }
  function draw(){
    if(!choices.length)return;
    let pool=choices.filter(title=>!drawn.current.has(titleKey(title)));
    if(!pool.length){
      drawn.current.clear();
      pool=choices.filter(title=>titleKey(title)!==picked);
    }
    if(!pool.length)return;
    const key=titleKey(pool[Math.floor(Math.random()*pool.length)]);
    drawn.current.add(key);
    show(key);
  }
  return <Modal title="Sortear título" className="ac-draw-modal" close={close}>
    <div>
      <div className="lm-dialog-head">
        <Dices className="ac-draw-icon" size={22} aria-hidden/>
        <h2 tabIndex={-1} ref={heading}>{item?'Escolha do sorteio':'Sortear título'}</h2>
        <button onClick={close} aria-label="Fechar sorteio"><X size={19}/></button>
      </div>
      {item?<div className="ac-draw-body ac-draw-result" key={picked} role="status">
        <div className="lm-poster">
          <CatalogImage alt="" src={item.poster_path?'https://image.tmdb.org/t/p/w342'+item.poster_path:''}/>
          <PosterScore vote={item.vote_average}/>
        </div>
        <div>
          <small>{[item.media_type==='tv'?'Série':'Filme',calendarYear(item.release_date||item.first_air_date)].filter(Boolean).join(' · ')}</small>
          <h3>{item.title||item.name||'Sem título'}</h3>
          <p>{item.genre_ids?.map(id=>genres[id]).filter(Boolean).join(' · ')}</p>
        </div>
        <p><strong>Com </strong>{item.matchedActors.map(a=>a.name+(a.character?' ('+a.character+')':'')).join(', ')}</p>
        {item.overview&&<p>{item.overview}</p>}
        <Link className="lm-primary" to={(item.media_type==='tv'?'/series/':'/filmes/')+item.id}>Ver detalhes</Link>
      </div>:<div className="ac-draw-body">
        <div role="group" aria-label="Tipo de título" className="ac-switch">
          {(['all','movie','tv'] as const).map((kind,i)=><button key={kind} aria-pressed={mediaTypeFilter===kind}
            onClick={()=>change({mediaTypeFilter:kind})}>{['Todos','Filmes','Séries'][i]}</button>)}
        </div>
        {inherited&&<button className="ac-draw-inherited" onClick={()=>change({exclude:[],titleFilter:'',minRating:0,activeTab:'recommended'})}>
          {inherited}<X size={15} aria-label="Remover filtros da página"/></button>}
        <div className="ac-draw-flags">
          <label><input type="checkbox" checked={options.hideRated}
            onChange={e=>change({hideRated:e.target.checked})}/>Ocultar avaliados</label>
          <label><input type="checkbox" checked={releaseFilter!=='all'}
            onChange={e=>change({releaseFilter:e.target.checked?releaseChoice:'all'})}/>
            {releaseChoice==='upcoming'?'Em breve':'Já lançados'}</label>
        </div>
        <section aria-label="Atores da lista">
          <div className="ac-draw-label"><h3>Atores</h3>
            <span>{!cast.length?'Toda a lista':cast.length===1?'1 selecionado':cast.length+' selecionados'}</span>
          </div>
          {members.length>6&&<label className="ac-search"><Search size={16}/>
            <input type="search" aria-label="Filtrar atores da lista" placeholder="Buscar na lista" maxLength={100}
              value={search} onChange={e=>{setSearch(e.target.value);setLimit(6);}}/></label>}
          <div className="ac-draw-people">
            {visible.map(a=>{
              const selected=cast.includes(a.id);
              return <button key={a.id} aria-pressed={selected} title={a.name} onClick={()=>choose(a.id)}>
                <CatalogImage person alt="" src={a.profile_path?'https://image.tmdb.org/t/p/w185'+a.profile_path:''}/>
                <span>{a.name}</span>{selected&&<Check size={16}/>}
              </button>;
            })}
            {!people.length&&<p>Nenhum ator encontrado.</p>}
          </div>
          {people.length>visible.length&&<button className="ac-draw-more" onClick={()=>setLimit(n=>n+12)}>
            Ver mais atores ({people.length-visible.length})<ChevronDown size={15}/>
          </button>}
          {cast.length>1&&<div role="group" aria-label="Combinar atores" className="ac-switch ac-draw-together">
            <button aria-pressed={!together} onClick={()=>combine(false)}>Qualquer um</button>
            <button aria-pressed={together} onClick={()=>combine(true)}>Todos juntos</button>
          </div>}
        </section>
        {failed>0&&!loading&&<p role="alert">Algumas filmografias não carregaram. <button onClick={retry}>Tentar novamente</button></p>}
        {categoryIds.length>0&&<section aria-label="Categorias">
          <div className="ac-draw-label"><h3>Categorias</h3><span>{include.length?'Qualquer uma das marcadas':'Todas'}</span></div>
          <div className="ac-draw-genres">
            {categoryIds.map(id=>{
              const selected=include.includes(id);
              return <button key={id} aria-pressed={selected} aria-label={genres[id]} onClick={()=>change({include:toggle(include,id)})}>
                {selected?<Check size={14}/>:<Plus size={14}/>}{genres[id]} <span>{counts.get(id)??0}</span>
              </button>;
            })}
          </div>
        </section>}
        {!pending&&!choices.length&&<p className="ac-draw-empty">Nenhum título com essa combinação. Remova um filtro ou escolha outros atores.</p>}
      </div>}
      <div className="ac-draw-foot">
        {item?<button onClick={()=>show()}><ChevronLeft size={17}/>Editar filtros</button>:<div>
          <strong role="status">{pending?'Carregando…':choices.length===1?'1 título':choices.length+' títulos'}</strong>
          <button onClick={clear}>Limpar filtros</button>
        </div>}
        <button className="lm-primary" onClick={draw} disabled={pending||choices.length<(item?2:1)}>
          <Dices size={17}/>{item?'Sortear outro':'Sortear'}
        </button>
      </div>
    </div>
  </Modal>;
}
