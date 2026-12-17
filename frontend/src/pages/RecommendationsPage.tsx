import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Eye, Film, Info, RotateCw, Tv, X } from 'lucide-react';
import { toast } from 'sonner';
import { LoadMore } from '../components/LoadMore';
import { SuggestedCard, SuggestedFeature } from '../components/RecommendationCards';
import { recommendationApi } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import type { Recommendation, RecommendationType } from '../types';
import { genres, genreOptions } from '../utils/genres';
import { hiddenIds, mergeRecommendations } from '../utils/recommendations';
import { preferences } from '../utils/storage';
import './recommendations.css';

const STEP = 12;

function useHidden(key:string) {
  const [ids,setIds] = useState(()=>hiddenIds(preferences.getItem(key)));
  const message = useRef<string | number>(undefined);
  const [temporary,setTemporary] = useState(false);
  const changed = useRef(false);
  useEffect(()=>{
    if (!changed.current) return;
    setTemporary(!preferences.setItem(key,JSON.stringify(ids)));
  },[ids,key]);
  useEffect(()=>()=>{if (message.current!=null) toast.dismiss(message.current);},[]);
  const hide=(item:Recommendation)=>{
    changed.current=true;
    setIds(prev=>[...prev,item.id].slice(-200));
    message.current=toast('Sugestão ocultada',{
      id:message.current,
      action:{label:'Desfazer',onClick:()=>setIds(prev=>prev.filter(id=>id!==item.id))},
    });
  };
  const reset=()=>{
    changed.current=true;
    if (message.current!=null) toast.dismiss(message.current);
    setIds([]);
  };
  return {hidden:useMemo(()=>new Set(ids),[ids]),hide,reset,temporary};
}

function Picks({owner,type}:{owner:number;type:RecommendationType}) {
  const [params,setParams]=useSearchParams();
  const [info,setInfo]=useState(false);
  const [visible,setVisible]=useState(STEP);
  const [featured,setFeatured]=useState<number>();
  const {hidden,hide,reset,temporary}=useHidden('lms:ocultos:'+owner+':'+type);
  const genre=genreOptions[type].find(id=>id===Number(params.get('genero'))) || 0;
  const minimum=[7,8].find(n=>n===Number(params.get('nota'))) || 0;
  const filtered=!!(genre||minimum);
  const movie=type==='movie';
  const catalog=movie?'/filmes':'/series';

  const client=useQueryClient();
  const queryKey=['personal',owner,type];
  const query=useInfiniteQuery({
    queryKey,
    initialPageParam:1,
    queryFn:async ({pageParam,signal})=>{
      const {data}=await recommendationApi.get(type,pageParam,signal);
      if (!Array.isArray(data?.items) || !Array.isArray(data.references)) throw new Error('Seleção indisponível');
      return data;
    },
    getNextPageParam:page=>page.nextPage ?? undefined,
    gcTime:0, retry:false, networkMode:'always', refetchOnWindowFocus:false, refetchOnReconnect:false,
  });

  const {items,references}=useMemo(()=>mergeRecommendations(query.data?.pages||[]),[query.data]);
  const results=useMemo(()=>items.filter(item=>!hidden.has(item.id) && item.voteAverage>=minimum &&
    (!genre||item.genreIds.includes(genre))),[items,hidden,minimum,genre]);
  const popular=query.data?.pages[0]?.popular;
  const partial=query.data?.pages.some(page=>page.partial);
  const selection=results.slice(0,visible+1);
  const index=Math.max(0,selection.findIndex(item=>item.id===featured));
  const feature=selection[index];
  const remaining=selection.filter(item=>item!==feature);
  const localMore=results.length>selection.length;
  const update=(nextGenre:number,nextMinimum:number)=>{
    const next=new URLSearchParams();
    if (!movie) next.set('tipo','series');
    if (nextGenre) next.set('genero',String(nextGenre));
    if (nextMinimum) next.set('nota',String(nextMinimum));
    setVisible(STEP);
    setFeatured(undefined);
    setParams(next,{replace:true});
  };
  const refresh=()=>{
    setVisible(STEP);
    setFeatured(undefined);
    client.resetQueries({queryKey,exact:true});
  };
  const move=(step:number)=>setFeatured(selection[(index+step+selection.length)%selection.length].id);

  return <div className="lm-wrap lm-library rc-page">
    <header className="rc-top">
      <h1>Para você</h1>
      <nav aria-label="Tipo de sugestão">
        <Link to="/para-voce" aria-current={movie?'page':undefined}><Film size={16}/>Filmes</Link>
        <Link to="/para-voce?tipo=series" aria-current={!movie?'page':undefined}><Tv size={16}/>Séries</Link>
      </nav>
      <button aria-expanded={info} aria-controls="rc-info" onClick={()=>setInfo(!info)}>
        <Info size={17}/>Como funciona
      </button>
    </header>
    <div className="rc-info" id="rc-info" hidden={!info}>
      <p>Usamos suas notas a partir de 7 e seus favoritos sem nota para buscar títulos semelhantes no TMDB.
        Quando várias obras apontam para a mesma sugestão, ela ganha prioridade.</p>
      <p>Não sugerimos títulos que você já avaliou, favoritou ou salvou na watchlist, nem séries com progresso.
        O botão de ocultar guarda até 200 títulos por categoria neste navegador.</p>
    </div>
    {query.isPending&&<div className="rc-loading" role="status">
      <span className="sr-only">Preparando suas sugestões…</span>
      <div/><div/><div/>
    </div>}
    {query.isError&&!query.data&&<div className="lm-feedback" role="alert">
      <h2>Não foi possível carregar as sugestões</h2>
      <button onClick={()=>query.refetch()}><RotateCw size={16}/>Tentar novamente</button>
    </div>}
    {query.data&&<>
      {popular&&<div className="rc-notice">
        <strong>Comece pelos populares</strong>
        <p>Favorite ou dê nota 7 ou mais a {movie?'um filme':'uma série'} para receber indicações personalizadas.</p>
      </div>}
      {partial&&!!items.length&&<p className="rc-notice" role="status">Algumas referências não retornaram sugestões. As demais estão disponíveis.</p>}
      {feature&&<SuggestedFeature item={feature} references={references} type={type} current={index}
        total={selection.length} move={move} hide={hide}/>}
      <div className="rc-tools">
        <h2>{filtered?'Resultados':popular?'Populares':'Sua seleção'}</h2>
        <div>
          <label>
            <select value={genre} aria-label="Gênero" onChange={e=>update(Number(e.target.value),minimum)}>
              <option value={0}>Todos os gêneros</option>
              {genreOptions[type].map(id=><option key={id} value={id}>{genres[id]}</option>)}
            </select><ChevronDown size={16}/>
          </label>
          <label>
            <select value={minimum} aria-label="Nota mínima do TMDB" onChange={e=>update(genre,Number(e.target.value))}>
              <option value={0}>Todas as notas</option>
              <option value={7}>TMDB 7+</option>
              <option value={8}>TMDB 8+</option>
            </select><ChevronDown size={16}/>
          </label>
        </div>
        {filtered&&<button onClick={()=>update(0,0)}><X size={16}/>Limpar filtros</button>}
        {hidden.size>0&&<button onClick={reset}><Eye size={16}/>Restaurar ocultos ({hidden.size})</button>}
      </div>
      {temporary&&<p role="status">O navegador bloqueou o armazenamento. As ocultações só valem enquanto esta página estiver aberta.</p>}
      {remaining.length>0&&<div className="lm-posters">
        {remaining.map(item=><SuggestedCard key={item.id} item={item} type={type} references={references} hide={hide}/>)}
      </div>}
      {!feature&&<div className="lm-feedback" role="status">
        <h2>{filtered?'Nenhum título com esses filtros':'Nenhuma nova sugestão nesta seleção'}</h2>
        {!query.hasNextPage&&<>
          {!filtered&&<button onClick={refresh} disabled={query.isFetching}>
            <RotateCw size={16}/>Atualizar sugestões
          </button>}
          <Link className="lm-primary" to={catalog}>{movie?'Explorar filmes':'Explorar séries'}</Link>
        </>}
      </div>}
      {(localMore||query.hasNextPage)&&<LoadMore label="Ver mais sugestões" visibleCount={remaining.length}
        busy={query.isFetching} failed={query.isFetchNextPageError} automatic={remaining.length>0}
        load={()=>{
          if (localMore) setVisible(n=>n+STEP);
          else query.fetchNextPage({cancelRefetch:false}).then(result=>{
            if (result.isSuccess) setVisible(n=>n+STEP);
          });
        }}/>}
      {feature&&!remaining.length&&!query.hasNextPage&&<p className="rc-single" role="status">
        {filtered?'Apenas o destaque corresponde aos filtros.':'O destaque é a única sugestão disponível no momento.'}
      </p>}
    </>}
  </div>;
}

export default function RecommendationsPage() {
  const owner=useAuthStore(s=>s.user?.id);
  const [params]=useSearchParams();
  const type=params.get('tipo')==='series'?'serie':'movie';
  return owner!=null?<Picks key={owner+':'+type} owner={owner} type={type}/>:null;
}
