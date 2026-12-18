import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Dices, Plus, Search, Star, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { actorApi, actorListApi } from '../services/api';
import type { ActorList, TmdbPerson } from '../types';
import type { AggregatedMediaItem } from '../utils/actorLibrary';
import { calendarYear } from '../utils/calendar';
import { POPULAR_SUGGESTIONS } from '../utils/actorSuggestions';
import { Modal } from './Modal';
import { CatalogImage } from './CatalogImage';

const titles={create:'Nova lista de atores',edit:'Editar lista',delete:'Excluir lista',clear:'Remover todos os atores',add:'Adicionar atores'};
export type ListAction=keyof typeof titles;
interface Props {
  action:ListAction; list?:ActorList; close:()=>void;
  save:(next:ActorList|null,done:boolean)=>void;
}

function FindActors({list,add,busy}:{list:ActorList;add:(person:TmdbPerson)=>void;busy:boolean}){
  const [value,setValue]=useState('');
  const [query,search]=useState('');
  const term=value.trim();
  useEffect(()=>{
    const id=setTimeout(()=>search(term),300);
    return ()=>clearTimeout(id);
  },[term]);
  const result=useQuery({
    queryKey:['actor-search',query],enabled:query.length>=2&&query===term,staleTime:120000,retry:false,
    queryFn:async({signal})=>(await actorApi.search(query,1,signal)).data.results
  });
  const people:TmdbPerson[]=term?result.data||[]:POPULAR_SUGGESTIONS;
  return <>
    <p>Adicionar à lista <strong>{list.name}</strong></p>
    <label className="ac-search"><Search size={17}/><input type="search" autoFocus value={value} maxLength={100}
      aria-label="Buscar ator para adicionar" placeholder="Nome do ator ou da atriz" onChange={e=>setValue(e.target.value)}/></label>
    <div className="ac-find">
      {!term&&<p>Sugestões</p>}
      {term.length===1?<p>Digite pelo menos duas letras.</p>:
        term && (query!==term||result.isPending)?<p role="status">Buscando…</p>:
        term && result.isError?<p role="alert">A busca falhou. <button onClick={()=>result.refetch()}>Tentar novamente</button></p>:
        !people.length?<p>Nenhum resultado para essa busca.</p>:
        people.map(actor=>{
          const added=list.items?.some(item=>Number(item.actorId)===actor.id);
          return <button key={actor.id} disabled={busy||added} onClick={()=>add(actor)} aria-label={(added?'Na lista — ':'Adicionar ')+actor.name}>
            <CatalogImage person alt="" src={actor.profile_path?'https://image.tmdb.org/t/p/w185'+actor.profile_path:''}/>
            <strong>{actor.name}</strong>
            {added?<span><Check size={15}/>Na lista</span>:<Plus size={19}/>}
          </button>;
        })}
    </div>
  </>;
}

export default function ActorDialogs({action,list,save,close}:Props){
  const [name,setName]=useState(action==='edit'?list?.name||'':'');
  const [description,setDescription]=useState(action==='edit'?list?.description||'':'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const editing=action==='create'||action==='edit';
  const cancel=()=>{if(!busy)close();};
  async function apply(event?:FormEvent,person?:TmdbPerson){
    event?.preventDefault();
    if(busy || (editing&&!name.trim()))return;
    setBusy(true);
    setError('');
    try {
      const data={name:name.trim(),description:description.trim()};
      if(action==='create')save((await actorListApi.createList(data)).data,true);
      else if(list){
        if(action==='edit')save((await actorListApi.updateList(list.id,data)).data,true);
        if(action==='delete'){await actorListApi.deleteList(list.id);save(null,true);}
        if(action==='add'&&person)save((await actorListApi.addActor(list.id,person.id,{
          name:person.name,profilePath:person.profile_path,department:person.known_for_department||'Atuação'
        })).data,false);
        if(action==='clear'){
          const remaining=[...list.items];
          try {
            for(const item of list.items){
              await actorListApi.removeActor(list.id,item.actorId);
              remaining.shift();
            }
          } finally {save({...list,items:remaining},!remaining.length);}
        }
      }
    } catch {
      setError(action==='clear'?'A remoção foi interrompida. Os nomes restantes continuam na lista.':'Não foi possível salvar. Tente novamente.');
    } finally {setBusy(false);}
  }
  return <Modal title={titles[action]} close={cancel} className="ac-modal">
    <div>
      <div className="lm-dialog-head"><h2>{titles[action]}</h2><button aria-label="Fechar" disabled={busy} onClick={cancel}><X size={19}/></button></div>
      {action==='add'&&list?<FindActors list={list} busy={busy} add={person=>apply(undefined,person)}/>:
        <form onSubmit={apply}>
          {editing?<><label>Nome da lista<input value={name} maxLength={150} required autoFocus onChange={e=>setName(e.target.value)}/></label>
            <label>Descrição (opcional)<textarea value={description} rows={3} onChange={e=>setDescription(e.target.value)}/></label></>:
            <p>{action==='delete'?'Excluir a lista ':'Remover todos os atores de '}<strong>{list?.name}</strong>? Esta ação não pode ser desfeita.</p>}
          <div className="ac-end">
            <button type="button" onClick={cancel} disabled={busy}>Cancelar</button>
            <button type="submit" className={editing?'lm-primary':'ac-button ac-danger'} disabled={busy||(editing&&!name.trim())}>
              {busy?'Salvando…':action==='create'?'Criar lista':action==='edit'?'Salvar alterações':action==='delete'?'Excluir':'Remover todos'}
            </button>
          </div>
        </form>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </Modal>;
}

export function DrawTitle({items,close}:{items:AggregatedMediaItem[];close:()=>void}){
  const [index,choose]=useState(()=>Math.floor(Math.random()*items.length));
  const item=items[index];
  if(!item)return null;
  const series=item.media_type==='tv';
  return <Modal title="Sorteio" close={close} className="ac-modal">
    <div>
      <div className="lm-dialog-head"><h2>Sorteio</h2><button onClick={close} aria-label="Fechar sorteio"><X size={19}/></button></div>
      <div className="ac-draw">
        <CatalogImage alt="" src={item.poster_path?'https://image.tmdb.org/t/p/w342'+item.poster_path:''}/>
        <div>
          <span>{series?'Série':'Filme'} · {calendarYear(item.release_date||item.first_air_date)} <Star size={14}/> {item.vote_average?.toFixed(1)}</span>
          <h3>{item.title||item.name}</h3>
          <p>{item.matchedActors.map(a=>a.name+(a.character?' ('+a.character+')':'')).join(', ')}</p>
        </div>
      </div>
      {item.overview&&<p className="ac-summary">{item.overview}</p>}
      <div className="ac-end">
        <button disabled={items.length<2} onClick={()=>choose((index+1+Math.floor(Math.random()*(items.length-1)))%items.length)}>
          <Dices size={17}/>Sortear outro
        </button>
        <Link className="lm-primary" to={(series?'/series/':'/filmes/')+item.id}>Ver detalhes</Link>
      </div>
    </div>
  </Modal>;
}
