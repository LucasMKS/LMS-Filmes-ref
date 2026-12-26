import type { MovieCard, SerieCard } from '../types';

type Source = {title:string|null; posterPath:string|null} & (
  {id:string; type?:string} | {mediaId:string; type:string}
);
export type CatalogCards = {movies:Record<string,MovieCard>;series:Record<string,SerieCard>};

function localTitle(title:string|null,id:string) {
  const name=title?.trim();
  const placeholder=name?.match(/^(?:item|filme|s[ée]rie)\s+#?(\d+)$/i)?.[1];
  return placeholder===id ? undefined : name;
}

// Só os IDs públicos entram nas consultas. Uma série pode aparecer em dezenas de episódios.
export function missingCards(items:Source[]) {
  const seen=new Set<string>();
  const entries=[];
  for (const item of items) {
    const id=String('mediaId' in item?item.mediaId:item.id);
    if (localTitle(item.title,id) && item.posterPath?.trim()) continue;
    const type=item.type==='movie'?'movie':'serie';
    const key=type+':'+id;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({type,id});
  }
  return entries;
}

export function catalogTitle(item:Source,cards?:CatalogCards,loading=false) {
  const id=String('mediaId' in item?item.mediaId:item.id);
  const movie=item.type==='movie';
  const film=movie?cards?.movies[id]:undefined;
  const series=movie?undefined:cards?.series[id];
  const title=localTitle(item.title,id)||film?.title?.trim()||series?.name?.trim()
    ||(loading?'Carregando…':(movie?'Filme':'Série')+' #'+id);
  const posterPath=item.posterPath?.trim()||film?.poster_path||series?.poster_path||null;
  return {title,posterPath};
}
