import { useSearchParams } from 'react-router-dom';
import { preferences } from '../utils/storage';
import type { MinRatingFilter, ReleaseFilter, SortOption } from '../components/LibraryHeader';

type Patch=Record<string,string|number|boolean|null>;

export function useLibraryParams(){
  const [params,setParams]=useSearchParams();
  function update(values:Patch){
    const next=new URLSearchParams(params);
    for(const [key,value] of Object.entries(values)){
      if(!value) next.delete(key);
      else next.set(key,value===true?'1':String(value));
    }
    setParams(next,{replace:true});
  }
  function choice<const T extends readonly string[]>(key:string, options:T):T[number]{
    const raw=params.get(key);
    return raw&&options.includes(raw)?raw:options[0];
  }
  return {params,update,choice,searchQuery:params.get('q')||'',setSearchQuery:(q:string)=>update({q})};
}

export function useLibraryFilters(page:'watchlist'|'favoritos'){
  const {params,update,choice,...search}=useLibraryParams();
  const releaseFilter=choice('estreia',['all','released','upcoming']);
  const minRating=choice('tmdb',['all','6','7','8','9']);
  const sortBy=choice('ordem',['added-desc','added-asc','release-desc','release-asc','rating-desc','rating-asc','title-asc']);
  const resetFilters=()=>update({q:null,estreia:null,tmdb:null,ordem:null,...(page==='watchlist'?{aba:null}:{})});
  const key='lms_'+page+'_view_mode';
  const stored=preferences.getItem(key);
  const fallback=stored==='split'||stored==='unified'?stored:page==='favoritos'?'split':'unified';
  const tab=params.get('aba');
  const mode=params.get('modo');
  const viewMode:'split'|'unified'=page==='favoritos'&&tab==='todos'?'split':
    page==='favoritos'&&(tab==='filmes'||tab==='series')?'unified':
    mode==='split'||mode==='unified'?mode:fallback;
  const handleViewModeChange=(value:'split'|'unified',selected:'filmes'|'series'='filmes')=>{
    preferences.setItem(key,value);
    update(page==='favoritos'?{aba:value==='split'?'todos':selected}:{modo:value});
  };
  return {...search,tab,update,releaseFilter,minRating,sortBy,resetFilters,viewMode,handleViewModeChange,
    setReleaseFilter:(value:ReleaseFilter)=>update({estreia:value==='all'?null:value}),
    setMinRating:(value:MinRatingFilter)=>update({tmdb:value==='all'?null:value}),
    setSortBy:(value:SortOption)=>update({ordem:value==='added-desc'?null:value}),
  };
}
