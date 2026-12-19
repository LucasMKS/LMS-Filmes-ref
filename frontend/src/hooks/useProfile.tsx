import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import { genres } from '../utils/genres';

export interface Settings {
  hiddenGenres:number[];
  hideRated:boolean;
  hideHighlights:boolean;
  reduceMotion:boolean;
}
export const defaults:Settings={hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false};

function validate(data:Settings) {
  if(!Array.isArray(data?.hiddenGenres)||data.hiddenGenres.some(id=>!Number.isInteger(id)||!genres[id])||
     [data.hideRated,data.hideHighlights,data.reduceMotion].some(v=>typeof v!=='boolean')) {
    throw new Error('Preferências indisponíveis');
  }
  return data;
}

type Tagged={
  genre_ids?:number[];
  genres?:{id:number}[];
  genreIds?:number[];
};
function visibility(settings:Settings){
  const hidden=new Set(settings.hiddenGenres);
  const blocked=(id:number)=>hidden.has(id);
  const allows=(item?:Tagged|null)=>!hidden.size || !item ||
    !(item.genre_ids?.some(blocked)||item.genreIds?.some(blocked)||item.genres?.some(g=>blocked(g.id)));
  const reduceMotion=()=>settings.reduceMotion||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {settings,blocked,allows,reduceMotion};
}

function useAccountSettings(){
  const owner=useAuthStore(s=>s.user?.id);
  const client=useQueryClient();
  const key=['profile-settings',owner];
  const result=useQuery({
    queryKey:key,enabled:owner!=null,retry:false,staleTime:300000,gcTime:0,
    queryFn:async({signal})=>validate((await apiClient.get<Settings>('/rate/preferences',{signal})).data)
  });
  const settings=owner!=null && result.data || defaults;
  const filters=useMemo(()=>visibility(settings),[settings]);
  useLayoutEffect(()=>{
    const root=document.documentElement;
    root.classList.toggle('lm-reduce-motion',settings.reduceMotion);
    return ()=>root.classList.remove('lm-reduce-motion');
  },[settings.reduceMotion]);
  async function save(next:Settings){
    const {data}=await apiClient.put<Settings>('/rate/preferences',next);
    const saved=validate(data);
    await client.cancelQueries({queryKey:key});
    if(useAuthStore.getState().user?.id===owner)client.setQueryData(key,saved);
  }
  return {...filters,save,loading:owner!=null&&result.isPending,failed:result.isError,retry:result.refetch};
}

const ProfileContext=createContext<ReturnType<typeof useAccountSettings>|null>(null);
export const useProfile=()=>useContext(ProfileContext)!;

export function ProfileProvider({children}:{children:ReactNode}){
  const value=useAccountSettings();
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
