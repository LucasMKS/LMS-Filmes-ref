import { useQuery, useQueryClient } from '@tanstack/react-query';
import { actorListApi } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import type { ActorList } from '../types';

const empty:ActorList[]=[];

// A busca, a lista aberta e o diálogo compartilham os dados da conta.
export function useActorLists(){
  const owner=useAuthStore(state=>state.user?.id);
  const client=useQueryClient();
  const key=['actor-lists',owner];
  const query=useQuery({
    queryKey:key,enabled:owner!=null,retry:false,refetchOnWindowFocus:false,refetchOnMount:false,gcTime:0,
    queryFn:async({signal})=>{
      const {data}=await actorListApi.getUserLists(signal);
      if(!Array.isArray(data))throw new Error('Listas de atores indisponíveis');
      return data;
    }
  });
  function setLists(update:ActorList[]|((current:ActorList[])=>ActorList[])){
    if(owner==null||useAuthStore.getState().user?.id!==owner)return;
    client.setQueryData<ActorList[]>(key,current=>current&&
      (typeof update==='function'?update(current):update));
  }
  return {owner,query,lists:query.data??empty,setLists};
}
