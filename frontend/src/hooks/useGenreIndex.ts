import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { movieApi, serieApi } from '../services/api';
import { useProfile } from './useProfile';

type ID=string|number;
type Entry={type:string; id:ID};

// O histórico, os relatórios e as capas de listas não trazem os gêneros.
// Reutiliza os cartões públicos em lote apenas quando há exclusões no perfil.
export async function getGenreIndex(entries:Entry[],signal:AbortSignal) {
  const movies:ID[]=[], series:ID[]=[];
  for(const entry of entries) {
    (entry.type.toLowerCase()==='movie'?movies:series).push(entry.id);
  }
  const [film,tv]=await Promise.all([movieApi.getBatch(movies,signal),serieApi.getBatch(series,signal)]);
  return {movies:film.data,series:tv.data};
}

export function useGenreIndex(entries:Entry[]) {
  const {settings,allows,loading}=useProfile();
  const enabled=settings.hiddenGenres.length>0 && entries.length>0;
  const query=useQuery({
    queryKey:['genre-index',enabled?entries:null], enabled, staleTime:300000, gcTime:0, retry:false,
    queryFn:({signal})=>getGenreIndex(entries,signal),
  });
  const checking=loading || (enabled && query.isPending);
  const visible=useMemo(()=> (type:string,id:ID)=>{
    if(!enabled||!query.data) return !checking;
    return allows((type.toLowerCase()==='movie'?query.data.movies:query.data.series)[id]);
  },[allows,enabled,checking,query.data]);
  return {checking,visible};
}
