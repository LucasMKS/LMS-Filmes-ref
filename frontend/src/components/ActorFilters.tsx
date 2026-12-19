import { useMemo, useState } from 'react';
import { Ban, Check, EyeOff, Plus, Search, SlidersHorizontal, Tags, X } from 'lucide-react';
import { genres } from '../utils/genres';
import { categories, mediaTypes, normalize, orders, releases, resetTitles, selections,
  type ActorFilters, type Patch } from '../utils/actorLibrary';
import type { TmdbCreditItem } from '../types';
import { Modal } from './Modal';

type Props={filters:ActorFilters; change:(patch:Patch)=>void; items:TmdbCreditItem[]};

function CategoryPicker({filters,change,items,close}:Props & {close:()=>void}){
  const [include,setInclude]=useState(filters.include);
  const [exclude,setExclude]=useState(filters.exclude);
  const [search,setSearch]=useState('');
  const counts=useMemo(()=>{
    const result=new Map<number,number>();
    for(const item of items)for(const id of item.genre_ids||[])result.set(id,(result.get(id)||0)+1);
    return result;
  },[items]);
  const query=normalize(search);
  const visible=categories.filter(id=>counts.has(id)&&normalize(genres[id]).includes(query));
  function toggle(id:number,positive:boolean){
    setInclude(prev=>positive && !prev.includes(id)?[...prev,id]:prev.filter(n=>n!==id));
    setExclude(prev=>!positive && !prev.includes(id)?[...prev,id]:prev.filter(n=>n!==id));
  }
  return <Modal title="Categorias" className="ac-modal" close={close}>
    <div>
      <div className="lm-dialog-head"><h2>Categorias</h2><button aria-label="Fechar" onClick={close}><X size={18}/></button></div>
      <p>Inclua uma ou mais categorias. Títulos com qualquer categoria excluída ficam de fora.</p>
      <label className="ac-search"><Search size={17}/><input type="search" aria-label="Buscar categoria"
        placeholder="Buscar categoria" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <div className="ac-genre-list">
        {visible.map(id=><div key={id}>
          <span>{genres[id]} <small>{counts.get(id)??0}</small></span>
          <button aria-label={'Incluir '+genres[id]} aria-pressed={include.includes(id)} onClick={()=>toggle(id,true)}>
            {include.includes(id)?<Check size={16}/>:<Plus size={16}/>}Incluir
          </button>
          <button className="ac-negative" aria-label={'Excluir '+genres[id]} aria-pressed={exclude.includes(id)}
            onClick={()=>toggle(id,false)}><Ban size={15}/>Excluir</button>
        </div>)}
        {!visible.length&&<p>{query?'Nenhuma categoria encontrada.':'Não há categorias disponíveis nesta filmografia.'}</p>}
      </div>
      <div className="ac-end">
        <button onClick={()=>{setInclude([]);setExclude([]);}}>Limpar</button>
        <button className="lm-primary" onClick={()=>{
          change({generos:include.join(','),excluir:exclude.join(',')});close();
        }}>Aplicar{include.length+exclude.length>0?' ('+(include.length+exclude.length)+')':''}</button>
      </div>
    </div>
  </Modal>;
}

export function CategoryTags({filters,items,change}:Props){
  const [open,setOpen]=useState(false);
  return <>
    <button className="ac-button" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Tags size={17}/>Categorias</button>
    {open&&<CategoryPicker filters={filters} items={items} change={change} close={()=>setOpen(false)}/>}
  </>;
}

export function SelectedCategories({filters,change}:Omit<Props,'items'>){
  return <>{[...filters.include,...filters.exclude].map(id=>{
    const negative=filters.exclude.includes(id);
    const label=(negative?'Sem ':'')+genres[id];
    const key=negative?'excluir':'generos';
    return <button key={id} className={'ac-chip'+(negative?' ac-negative':'')} aria-label={'Remover '+label}
      onClick={()=>change({[key]:(negative?filters.exclude:filters.include).filter(n=>n!==id).join(',')})}>
      {negative&&<Ban size={14}/>}{label}<X size={15}/>
    </button>;
  })}</>;
}

export function ActorToolbar(props:Props){
  const {filters:f,change}=props;
  const [more,setMore]=useState(false);
  const extra=[
    f.minRating && {label:'TMDB '+f.minRating+'+',key:'nota'},
    f.releaseFilter!=='all' && {label:releases[f.releaseFilter],key:'estreia'},
    f.hideRated && {label:'Ocultar avaliados',key:'ocultar'},
    f.mediaSortBy!=='default' && {label:orders[f.mediaSortBy],key:'ordem'}
  ].filter((i):i is {label:string;key:string}=>!!i);
  const active=extra.length||f.include.length||f.exclude.length||f.titleFilter||f.activeTab!=='recommended'||f.mediaTypeFilter!=='all';
  return <section className="ac-toolbar" aria-label="Filtros da filmografia">
    <div className="ac-primary-row">
      <label className="ac-search"><Search size={18}/><input type="search" placeholder="Título, ator ou personagem"
        aria-label="Título, ator ou personagem" value={f.titleFilter} maxLength={100} onChange={e=>change({titulo:e.target.value})}/></label>
      <select aria-label="Seleção" value={f.activeTab} onChange={e=>change({aba:e.target.value==='recommended'?'':e.target.value,ordem:''})}>
        {Object.entries(selections).map(([id,title])=><option key={id} value={id}>{title}</option>)}
      </select>
      <select aria-label="Tipo de produção" value={f.mediaTypeFilter} onChange={e=>change({tipo:e.target.value==='all'?'':e.target.value})}>
        {Object.entries(mediaTypes).map(([id,title])=><option key={id} value={id}>{title}</option>)}
      </select>
      <CategoryTags {...props}/>
      <button className="ac-button" aria-expanded={more} aria-controls="ac-extra" onClick={()=>setMore(v=>!v)}>
        <SlidersHorizontal size={16}/>Filtros{extra.length?' ('+extra.length+')':''}
      </button>
    </div>
    {more&&<div id="ac-extra" className="ac-extra">
      <label>Estreia<select value={f.releaseFilter} onChange={e=>change({estreia:e.target.value==='all'?'':e.target.value})}>
        {Object.entries(releases).map(([id,title])=><option key={id} value={id}>{title}</option>)}
      </select></label>
      <label>Nota mínima<select value={f.minRating} onChange={e=>change({nota:Number(e.target.value)})}>
        {[0,6,7,8,9].map(n=><option key={n} value={n}>{n?'TMDB '+n+'+':'Todas'}</option>)}
      </select></label>
      <label>Ordenar por<select value={f.mediaSortBy} onChange={e=>change({ordem:e.target.value==='default'?'':e.target.value})}>
        {Object.entries(orders).map(([id,title])=><option key={id} value={id}>{title}</option>)}
      </select></label>
      <button className="ac-button" aria-pressed={f.hideRated} onClick={()=>change({ocultar:!f.hideRated})}>
        <EyeOff size={16}/>Ocultar avaliados
      </button>
    </div>}
    {!!active&&<div className="ac-tags">
      <SelectedCategories {...props}/>
      {!more&&extra.map(({label,key})=><button className="ac-chip" key={key} onClick={()=>change({[key]:''})}
        aria-label={'Remover '+label}>{label}<X size={15}/></button>)}
      <button className="ac-link" onClick={()=>change(resetTitles)}>Limpar filtros</button>
    </div>}
  </section>;
}
