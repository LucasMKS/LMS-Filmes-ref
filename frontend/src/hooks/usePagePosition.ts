import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';

// Guarda apenas a posição da visita nesta aba, sem persistir o conteúdo da biblioteca.
type Visit={y:number; limit?:number; seed?:number; target?:{href:string; top:number}};
const visits=new Map<string,Visit>();
function visit(key:string){
  let value=visits.get(key);
  if(!value){
    if(visits.size>=50) visits.delete(visits.keys().next().value!);
    value={y:0};
    visits.set(key,value);
  }
  return value;
}

// Uma volta à seleção personalizada usa o mesmo sorteio da visita.
export function useVisitSeed(){
  const {key}=useLocation();
  const [seed,setSeed]=useState(()=>visits.get(key)?.seed??Math.floor(Math.random()*2147483647));
  useLayoutEffect(()=>{visit(key).seed=seed;},[key,seed]);
  return [seed,setSeed] as const;
}

export function usePageLimit(initial:number){
  const {key}=useLocation();
  const action=useNavigationType();
  const [limit,setLimit]=useState(()=>action==='POP'?visits.get(key)?.limit??initial:initial);
  const last=useRef(key);
  useLayoutEffect(()=>{
    if(last.current!==key){
      last.current=key;
      setLimit(action==='POP'?visits.get(key)?.limit??initial:initial);
      return;
    }
    visit(key).limit=limit;
  },[key,action,initial,limit]);
  return [limit,setLimit] as const;
}

function restore(saved:Visit,main:HTMLElement){
  const {y,target}=saved;
  let timer=0;
  const input=['pointerdown','wheel','touchstart','keydown'] as const;
  const observer=new ResizeObserver(()=>attempt());
  function stop(){
    observer.disconnect();
    window.clearTimeout(timer);
    for(const event of input)window.removeEventListener(event,stop,true);
  }
  function attempt(final=false){
    const link=target&&main.querySelector<HTMLAnchorElement>('a[href="'+CSS.escape(target.href)+'"]');
    if(!final && target && !link)return;
    const next=link&&target?window.scrollY+link.getBoundingClientRect().top-target.top:y;
    if(!final && document.documentElement.scrollHeight-window.innerHeight<next-1)return;
    stop();
    window.scrollTo({top:next,behavior:'instant'});
    link?.focus({preventScroll:true});
  }
  for(const event of input)window.addEventListener(event,stop,{capture:true,passive:true});
  observer.observe(main);
  timer=window.setTimeout(()=>attempt(true),4000);
  attempt();
  return stop;
}

export function PagePosition(){
  const {key,pathname}=useLocation();
  const action=useNavigationType();
  const previous=useRef(pathname);
  const owner=useAuthStore(s=>s.user?.id);
  useLayoutEffect(()=>{
    const original=history.scrollRestoration;
    history.scrollRestoration='manual';
    return ()=>{history.scrollRestoration=original;visits.clear();};
  },[owner]);
  useLayoutEffect(()=>{
    const saved=visit(key);
    const changed=pathname!==previous.current;
    previous.current=pathname;
    const main=document.getElementById('conteudo')!;
    if(changed){
      document.body.style.overflow='';
      window.scrollTo({top:0,behavior:'instant'});
    }
    const stop=action==='POP'&&(saved.y||saved.target)?restore(saved,main):undefined;
    if(action!=='POP')saved.y=window.scrollY;
    const remember=()=>{
      if(Math.abs(saved.y-window.scrollY)>1)delete saved.target;
      saved.y=window.scrollY;
    };
    const mark=(event:MouseEvent)=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
      delete saved.target;
      const link=event.target instanceof Element?event.target.closest('a[href]'):null;
      const href=link?.getAttribute('href');
      if(!link||!href?.startsWith('/')||!main.contains(link))return;
      saved.y=window.scrollY;
      saved.target={href,top:link.getBoundingClientRect().top};
    };
    window.addEventListener('scroll',remember,{passive:true});
    document.addEventListener('click',mark,true);
    return ()=>{
      stop?.();
      window.removeEventListener('scroll',remember);
      document.removeEventListener('click',mark,true);
    };
  },[action,key,pathname,owner]);
  return null;
}
