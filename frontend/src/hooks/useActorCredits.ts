import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { actorApi } from '../services/api';
import type { TmdbCreditItem, TmdbPerson } from '../types';

type Credits=Record<number,TmdbCreditItem[]>;
const empty={credits:{} as Credits, failed:0, pending:0};
const lifetime=5*60*1000;

// Créditos públicos por pessoa. A lista privada e os filtros não entram neste cache.
export function useActorCredits(actors:TmdbPerson[],enabled:boolean) {
  const client=useQueryClient();
  const [state,setState]=useState(empty);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!enabled || !actors.length){setState(empty);return;}
    const controller=new AbortController();
    const {signal}=controller;
    const credits:Credits={};
    const queue:number[]=[];
    let failed=0;
    for(const {id} of actors){
      const entry=client.getQueryState<TmdbCreditItem[]>(['actor-cast',id]);
      if(entry?.data && Date.now()-entry.dataUpdatedAt<lifetime) credits[id]=entry.data;
      else queue.push(id);
    }
    setState({credits:{...credits},failed,pending:queue.length});
    const load=async(id:number)=>{
      try {
        const {data}=await actorApi.getCredits(id,signal);
        if(signal.aborted)return;
        if(!Array.isArray(data?.cast))throw new Error('Filmografia indisponível');
        credits[id]=data.cast.map(item=>({...item,media_type:item.media_type || (item.first_air_date?'tv':'movie')}));
        client.setQueryData(['actor-cast',id],credits[id]);
      } catch { if(!signal.aborted)failed++; }
    };
    async function run(){
      for(let i=0;i<queue.length;i+=3){
        await Promise.all(queue.slice(i,i+3).map(load));
        if(signal.aborted)return;
        setState({credits:{...credits},failed,pending:Math.max(0,queue.length-i-3)});
      }
    }
    void run();
    return ()=>controller.abort();
  },[client,actors,enabled,attempt]);
  return {...state,retry:()=>retry(n=>n+1)};
}
