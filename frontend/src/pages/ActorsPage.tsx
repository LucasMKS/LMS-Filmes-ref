import { usePageLimit } from '../hooks/usePagePosition';
import { useProfile } from '../hooks/useProfile';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, Copy, Dices, Ellipsis, Film, ListChecks, Pencil, Plus, Search, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { actorApi, actorListApi } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useActorCredits } from '../hooks/useActorCredits';
import { useActorLists } from '../hooks/useActorLists';
import { actorOrders, aggregate, changeFilters, filterTitles, normalize, readActorFilters, type Patch } from '../utils/actorLibrary';
import { temporary } from '../utils/storage';
import type { ActorList, TmdbPerson } from '../types';
import type { ListAction } from '../components/ActorDialogs';
import { ActorToolbar } from '../components/ActorFilters';
import { CatalogImage } from '../components/CatalogImage';
import { MediaCard } from '../components/MediaCard';
import { LoadMore } from '../components/LoadMore';
import './actors.css';

const Dialogs=lazy(()=>import('../components/ActorDialogs'));
const Draw=lazy(()=>import('../components/ActorDraw'));
const ActorLists=lazy(()=>import('../components/AddActorToListModal').then(m=>({default:m.AddActorToListModal})));
const photo=(path?:string|null)=>path?'https://image.tmdb.org/t/p/w185'+path:'';

function ListBadge({actor,count,manage}:{actor:TmdbPerson;count:number;manage:(person:TmdbPerson)=>void}){
  const quantity=count===1?'1 lista':count+' listas';
  const label=count?'Gerenciar listas de '+actor.name+' ('+quantity+')':'Adicionar '+actor.name+' a uma lista';
  return <button className="ac-membership" data-listed={count>0} type="button" aria-haspopup="dialog"
    aria-label={label} title={label} onClick={()=>manage(actor)}>
    <span aria-hidden="true">{count?<><ListChecks size={15}/>{count}</>:<Plus size={17}/>}</span>
  </button>;
}

function Directory({people,remove,busy,counts,memberships,manage}:{
  people:TmdbPerson[];remove?:(person:TmdbPerson)=>void;busy?:boolean;counts?:Record<number,unknown[]>
  memberships?:Map<number,number>;manage?:(person:TmdbPerson)=>void;
}){
  return <div className="ac-people">
    {people.map(actor=><div key={actor.id}>
      <Link to={'/atores/'+actor.id}>
        <CatalogImage person src={photo(actor.profile_path)} alt=""/>
        <strong>{actor.name}</strong>
        <small>{counts?.[actor.id]?counts[actor.id].length+' produções':
          actor.known_for_department==='Acting'?'Atuação':actor.known_for_department||'Atuação'}</small>
      </Link>
      {memberships&&manage&&<ListBadge actor={actor} count={memberships.get(actor.id)??0} manage={manage}/>}
      {remove&&<button aria-label={'Remover '+actor.name+' da lista'} title="Remover da lista"
        disabled={busy} onClick={()=>remove(actor)}><UserMinus size={16}/></button>}
    </div>)}
  </div>;
}

function Explore({query,search,lists}:{query:string;search:(q:string)=>void;lists?:ActorList[]}){
  const [input,setInput]=useState(query);
  const [selected,select]=useState<TmdbPerson>();
  const memberships=useMemo(()=>{
    if(!lists)return;
    const counts=new Map<number,number>();
    for(const list of lists){
      const members=new Set((list.items??[]).map(item=>Number(item.actorId)));
      for(const id of members)counts.set(id,(counts.get(id)??0)+1);
    }
    return counts;
  },[lists]);
  useEffect(()=>{setInput(query);},[query]);
  const catalog=useInfiniteQuery({
    queryKey:['actors',query], initialPageParam:1, retry:false,staleTime:120000,
    queryFn:async ({pageParam,signal})=>{
      const {data}=query?await actorApi.search(query,pageParam,signal):await actorApi.getPopular(pageParam,signal);
      return {people:data.results,next:pageParam<Math.min(500,data.total_pages)?pageParam+1:undefined};
    },
    getNextPageParam:last=>last.next,
  });
  const people=useMemo(()=>Array.from(new Map(catalog.data?.pages.flatMap(group=>group.people)
    .map(person=>[person.id,person] as const)).values()),[catalog.data]);
  return <>
    <form className="ac-row" onSubmit={e=>{e.preventDefault();search(input.trim());}}>
      <label className="ac-search"><Search size={18}/><input type="search" aria-label="Buscar atores no catálogo" maxLength={100}
        placeholder="Buscar por nome no TMDB" value={input} onChange={e=>setInput(e.target.value)}/></label>
      <button className="lm-primary">Buscar</button>
      {query&&<button className="ac-link" type="button" onClick={()=>search('')}>Limpar</button>}
    </form>
    <h2 className="ac-caption">{query?'Resultados para “'+query+'”':'Populares no TMDB'}</h2>
    {catalog.isPending?<p className="lm-feedback" role="status">Buscando atores…</p>:
     catalog.isError&&!catalog.data?<div className="lm-feedback" role="alert">Não foi possível buscar atores.
       <button onClick={()=>catalog.refetch()}>Tentar novamente</button></div>:
     !people.length?<p className="lm-feedback">Nenhum ator encontrado.</p>:
      <Directory people={people} memberships={memberships} manage={select}/>}
    {catalog.hasNextPage&&<LoadMore label="Buscar mais artistas" busy={catalog.isFetching}
      failed={catalog.isFetchNextPageError} load={()=>catalog.fetchNextPage({cancelRefetch:false})}/>}
    {selected&&<Suspense fallback={null}>
      <ActorLists actorId={selected.id} actorName={selected.name} profilePath={selected.profile_path}
        department={selected.known_for_department} onClose={()=>select(undefined)}/>
    </Suspense>}
  </>;
}

function ListMenu({open,hasPeople}:{open:(a:ListAction)=>void;hasPeople:boolean}){
  const ref=useRef<HTMLDetailsElement>(null);
  function pick(action:ListAction){
    ref.current!.open=false;
    ref.current!.querySelector('summary')?.focus();
    open(action);
  }
  useEffect(()=>{
    const dismiss=(e:PointerEvent)=>{if(ref.current&&!ref.current.contains(e.target as Node))ref.current.open=false;};
    document.addEventListener('pointerdown',dismiss);
    return ()=>document.removeEventListener('pointerdown',dismiss);
  },[]);
  return <details className="ac-menu" ref={ref}
    onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}}
    onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}>
    <summary aria-label="Opções da lista" className="ac-button"><Ellipsis size={19}/></summary>
    <div>
      <button onClick={()=>pick('create')}><Plus size={16}/>Nova lista</button>
      <button onClick={()=>pick('edit')}><Pencil size={16}/>Editar lista</button>
      {hasPeople&&<button onClick={()=>pick('clear')}><UserMinus size={16}/>Remover todos os atores</button>}
      <button className="ac-danger" onClick={()=>pick('delete')}><Trash2 size={16}/>Excluir lista</button>
    </div>
  </details>;
}

export function ActorsPage(){
  const {id}=useParams();
  const navigate=useNavigate();
  const [params,setParams]=useSearchParams();
  const {owner,query,lists,setLists}=useActorLists();
  const {movieRatings,serieRatings}=useUserRatingsStore();
  const {settings,allows,loading:readingProfile}=useProfile();
  const filters=useMemo(()=>{
    const parsed=readActorFilters(params);
    if(!params.has('ocultar'))parsed.hideRated=settings.hideRated;
    return parsed;
  },[params,settings.hideRated]);
  const {explore,actors,actorSortBy,simpleActorSearch}=filters;
  const update=(patch:Patch,replace=true)=>setParams(changeFilters(
    settings.hideRated&&(patch.ocultar===false||patch.ocultar==='')?{...patch,ocultar:'0'}:patch),{replace});
  const [dialog,open]=useState<ListAction>();
  const [draw,setDraw]=useState(false);
  const [removing,setRemoving]=useState(false);
  const [visible,show]=usePageLimit(18);
  const lastList='lms:actor-list:'+owner;
  const target=Number(id||temporary.getItem(lastList));
  const list=lists.find(l=>l.id===target)||lists[0];
  const select=(listId?:number,replace=false)=>{
    navigate({pathname:'/listas/atores'+(listId?'/'+listId:''),search:params.toString()},{replace});
  };
  useEffect(()=>{
    if(!explore && list){
      temporary.setItem(lastList,String(list.id));
      if(String(list.id)!==id)select(list.id,true);
    }
  },[id,list?.id,explore]);
  useEffect(()=>{open(undefined);setDraw(false);},[id,explore]);
  const members=useMemo<TmdbPerson[]>(()=>[...(list?.items||[])].sort((a,b)=>
    (b.addedAt||'').localeCompare(a.addedAt||'')).map(a=>({
      id:Number(a.actorId),name:a.name||'Ator #'+a.actorId,profile_path:a.profilePath||null,
      known_for_department:a.department
    })),[list?.items]);
  const credits=useActorCredits(members,!explore&&String(list?.id)===id&&(!actors||draw||actorSortBy==='credits-desc'));
  const needTitles=!explore&&(!actors||draw);
  const titles=useMemo(()=>needTitles?aggregate(members,credits.credits).filter(allows):[],[members,credits.credits,needTitles,allows]);
  const results=useMemo(()=>actors?[]:filterTitles(titles,filters,movieRatings,serieRatings),[actors,titles,filters,movieRatings,serieRatings]);
  const people=useMemo(()=>{
    const text=normalize(simpleActorSearch);
    const sorted=members.filter(m=>normalize(m.name).includes(text));
    if(actorSortBy==='name-asc')sorted.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    if(actorSortBy==='credits-desc')sorted.sort((a,b)=>(credits.credits[b.id]?.length||0)-(credits.credits[a.id]?.length||0));
    return sorted;
  },[simpleActorSearch,members,credits.credits,actorSortBy]);
  const together=useMemo(()=>titles.filter(t=>t.matchedActors.length>1).length,[titles]);

  function save(next:ActorList|null,done:boolean){
    const updated=dialog==='create'&&next?[next,...lists]:
      next?lists.map(l=>l.id===next.id?next:l):lists.filter(l=>l.id!==list.id);
    setLists(updated);
    if(done)open(undefined);
    if(dialog==='create'&&next)select(next.id);
    if(!next)select(updated[0]?.id,true);
    if(done)toast.success(dialog==='clear'?'Atores removidos':next?'Lista salva':'Lista excluída');
  }
  async function remove(person:TmdbPerson){
    if(removing||!list)return;
    setRemoving(true);
    try {
      await actorListApi.removeActor(list.id,person.id);
      setLists(old=>old.map(l=>l.id===list.id?
        {...l,items:l.items.filter(a=>Number(a.actorId)!==person.id)}:l));
      toast.success(person.name+' foi removido da lista.',{
        action:{label:'Desfazer',onClick:async()=>{
          if(useAuthStore.getState().user?.id!==owner)return;
          try {
            const {data}=await actorListApi.addActor(list.id,person.id,{
              name:person.name,profilePath:person.profile_path,department:person.known_for_department
            });
            if(useAuthStore.getState().user?.id!==owner)return;
            setLists(old=>old.map(l=>l.id===list.id?data:l));
            toast.success('Ator restaurado');
          } catch {toast.error('Não foi possível restaurar esse ator.');}
        }}
      });
    } catch {toast.error('Não foi possível remover esse ator.');}
    finally {setRemoving(false);}
  }
  async function copy(){
    try {
      await navigator.clipboard.writeText(members.map(a=>a.name).join(', '));
      toast.success('Nomes copiados');
    } catch {toast.error('O navegador não permitiu copiar os nomes.');}
  }

  return <div className="lm-wrap ac-page">
    <header>
      <div className="ac-title">
        <Link className="ac-back" to="/listas" aria-label="Voltar para todas as listas" title="Todas as listas"><ArrowLeft size={19}/></Link>
        <h1>Atores</h1>
      </div>
      <div className="ac-switch">
        <button aria-pressed={!explore} onClick={()=>update({vista:'',q:''},false)}>Minhas listas</button>
        <button aria-pressed={explore} onClick={()=>update({vista:'explorar'},false)}><Search size={15} aria-hidden="true"/>Buscar atores</button>
      </div>
    </header>
    {explore?<>{query.isError&&!query.data&&<p className="ac-alert" role="alert">Listas indisponíveis. <button className="ac-link" onClick={()=>query.refetch()}>Tentar novamente</button></p>}
      <Explore lists={query.data} query={params.get('q')?.slice(0,100)||''} search={q=>update({vista:'explorar',q},false)}/></>:
     query.isPending?<p role="status" className="lm-feedback">Carregando listas…</p>:
     query.isError&&!query.data?<div role="alert" className="lm-feedback">Não foi possível carregar as listas.
       <button onClick={()=>query.refetch()}>Tentar novamente</button></div>:
     !list?<div className="ac-empty">
       <Users size={34}/><h2>Crie sua primeira lista de atores</h2>
       <p>Reúna seus artistas favoritos e descubra em quais produções eles atuaram juntos.</p>
       <button className="lm-primary" onClick={()=>open('create')}><Plus size={17}/>Nova lista</button>
     </div>:<>
       <section className="ac-list" aria-label="Lista atual">
         <div className="ac-list-top">
           <div className="ac-faces" aria-hidden="true">
             {members.length?members.slice(0,3).map(a=><CatalogImage key={a.id} person src={photo(a.profile_path)} alt=""/>):<Users/>}
           </div>
           <div className="ac-current">
             <label><strong>{list.name}</strong><ChevronDown size={18}/>
               <select aria-label="Lista de atores" value={list.id} onChange={e=>e.target.value==='new'?open('create'):select(Number(e.target.value))}>
                 {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
                 <option value="new">＋ Nova lista</option>
               </select>
             </label>
             <p>{members.length===1?'1 ator':members.length+' atores'}
               {!actors&&!!titles.length&&<> · {titles.length} produções{together>0?' · '+together+' em comum':''}</>}</p>
           </div>
           <button className="lm-primary" onClick={()=>open('add')}><UserPlus size={17}/>Adicionar atores</button>
           <ListMenu open={open} hasPeople={!!members.length}/>
         </div>
         {list.description&&<p className="ac-description">{list.description}</p>}
         <div className="ac-views">
           <button aria-pressed={!actors} onClick={()=>update({modo:''})}><Film size={17}/>Produções</button>
           <button aria-pressed={actors} onClick={()=>update({modo:'atores'})}><Users size={17}/>Atores</button>
           {members.length>0&&<button className="ac-link ac-dice" aria-label="Sortear título" aria-haspopup="dialog" disabled={readingProfile} onClick={()=>setDraw(true)}>
             <Dices size={17}/>Sortear<span> título</span></button>}
         </div>
       </section>
       {!!credits.pending&&<p className="ac-progress" role="status">Carregando filmografias · {members.length-credits.pending} de {members.length}</p>}
       {!credits.pending&&!!credits.failed&&<p className="ac-progress" role="alert">
         Algumas filmografias não carregaram. <button onClick={credits.retry}>Tentar novamente</button>
       </p>}
       {!members.length?<div className="ac-empty"><h2>Esta lista está vazia</h2>
         <p>Adicione atores para ver a filmografia e descobrir títulos em comum.</p>
         <button className="ac-button" onClick={()=>open('add')}><Search size={17}/>Escolher atores</button>
       </div>:actors?<>
         <div className="ac-row">
           <label className="ac-search"><Search size={17}/><input type="search" aria-label="Buscar na lista" placeholder="Buscar na lista"
             value={simpleActorSearch} maxLength={100} onChange={e=>update({ator:e.target.value})}/></label>
           <select aria-label="Ordenar atores" value={actorSortBy}
             onChange={e=>update({ordemAtores:e.target.value==='recent'?'':e.target.value})}>
             {Object.entries(actorOrders).map(([key,label])=><option value={key} key={key}>{label}</option>)}
           </select>
           <button className="ac-button" onClick={copy}><Copy size={16}/>Copiar nomes</button>
         </div>
         {!people.length?<div className="lm-feedback">Nenhum ator encontrado.<button onClick={()=>update({ator:''})}>Limpar busca</button></div>:
          <Directory people={people.slice(0,visible)} remove={remove} busy={removing} counts={credits.credits}/>}
         {people.length>visible&&<LoadMore label="Ver mais atores" load={()=>show(n=>n+24)}/>}
       </>:<>
         <ActorToolbar filters={filters} change={update} items={titles}/>
         {!!results.length&&<h2 className="ac-caption">{results.length===1?'1 título':results.length+' títulos'}</h2>}
         {!results.length&&!credits.pending&&<p className="lm-feedback">Nenhum título encontrado para esta seleção.</p>}
         <div className="lm-posters ac-grid">
           {results.slice(0,visible).map(item=>{
             const tv=item.media_type==='tv';
             const cast=item.matchedActors.map(a=>a.name).join(' · ');
             const role=item.matchedActors.length===1?item.matchedActors[0].character:'';
             return <div key={item.media_type+item.id}>
               <MediaCard id={item.id} title={item.title||item.name||'Sem título'} type={tv?'serie':'movie'}
                 posterPath={item.poster_path} voteAverage={item.vote_average||0} releaseDate={item.release_date||item.first_air_date}
                 userRating={(tv?serieRatings:movieRatings)[item.id]||null}/>
               <p title={cast+(role?' · '+role:'')}><strong>{cast}</strong>{role&&' · '+role}</p>
             </div>;
           })}
         </div>
         {visible<results.length&&<LoadMore label="Carregar mais títulos" visibleCount={visible} load={()=>show(n=>n+24)}/>}
       </>}
     </>}
    <Suspense fallback={null}>
      {dialog&&<Dialogs action={dialog} list={list} close={()=>open(undefined)} save={save}/>}
      {draw&&list&&<Draw key={list.id} items={titles} members={members} filters={actors?undefined:filters}
          hideRated={settings.hideRated} loading={readingProfile||!!credits.pending}
          failed={credits.failed} retry={credits.retry} close={()=>setDraw(false)}/>}
    </Suspense>
  </div>;
}
