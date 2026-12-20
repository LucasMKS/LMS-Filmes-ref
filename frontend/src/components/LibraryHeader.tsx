import { useId, useState, type ReactNode } from 'react';
import { Columns2, Dices, LayoutGrid, Search, SlidersHorizontal, X } from 'lucide-react';

export type ReleaseFilter = 'all' | 'released' | 'upcoming';
export type MinRatingFilter = 'all' | '9' | '8' | '7' | '6';
export type SortOption = 'added-desc' | 'added-asc' | 'rating-desc' | 'rating-asc' | 'release-desc' | 'release-asc' | 'title-asc';
type Mode = 'split' | 'unified';

interface Props {
  title:string;
  count:number;
  search:string;
  onSearch:(value:string)=>void;
  searching:boolean;
  actors:string[];
  tabs:ReactNode;
  children:ReactNode;
  mode?:Mode;
  onMode?:(mode:Mode)=>void;
  active:boolean;
  reset:()=>void;
  surprise?:()=>void;
  actions?:ReactNode;
  placeholder?:string;
}

export function LibraryHeader({title,count,search,onSearch,actors,searching,tabs,children,mode,onMode,
  active,reset,surprise,actions,placeholder='Buscar por título ou artista'}:Props) {
  const [expanded,setExpanded]=useState(false);
  const id=useId();
  return <header className="lm-library-head">
    <div className="lm-library-title">
      <h1>{title} <span>({count})</span></h1>
      <div className="lm-lib-search">
        <Search size={17} aria-hidden/>
        <input type="search" value={search} aria-label={placeholder} placeholder={placeholder}
          onChange={e=>onSearch(e.target.value)}/>
      </div>
    </div>
    {search.trim().length>=3 && (searching || actors.length>0) &&
      <div role="status">{searching ? 'Buscando no elenco…' : 'Elenco encontrado: '+actors.join(', ')}</div>}
    <div className="lm-library-tools">
      <div className="lm-library-tabs" role="group" aria-label="Exibir títulos">{tabs}</div>
      <div className="lm-library-actions">
        {actions}
        {mode && onMode && <div className="lm-mode" role="group" aria-label="Visualização">
          <button aria-label="Separar por tipo" title="Separar por tipo" aria-pressed={mode==='split'} onClick={()=>onMode('split')}><Columns2 size={16}/></button>
          <button aria-label="Grade única" title="Grade única" aria-pressed={mode==='unified'} onClick={()=>onMode('unified')}><LayoutGrid size={16}/></button>
        </div>}
        {surprise && <button onClick={surprise}><Dices size={16}/>Roleta</button>}
        <button data-filtered={active} aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(!expanded)}>
          <SlidersHorizontal size={16}/>Filtros
        </button>
        {active && <button className="lm-clear" onClick={reset}><X size={15}/>Limpar</button>}
      </div>
    </div>
    <div id={id} role="group" aria-label="Filtros da biblioteca" hidden={!expanded} className="lm-lib-options">{children}</div>
  </header>;
}

export function MediaFilters({release,onRelease,rating,onRating,sort,onSort,upcoming}:{
  release:ReleaseFilter; onRelease:(value:ReleaseFilter)=>void;
  rating:MinRatingFilter; onRating:(value:MinRatingFilter)=>void;
  sort:SortOption; onSort:(value:SortOption)=>void; upcoming?:number
}) {
  return <>
    <label>Estreia
      <select value={release} onChange={e=>onRelease(e.target.value as ReleaseFilter)}>
        <option value="all">Qualquer data</option>
        <option value="released">Já lançados</option>
        <option value="upcoming">Não lançados{upcoming ? ' ('+upcoming+')':''}</option>
      </select>
    </label>
    <label>Nota no TMDB
      <select value={rating} onChange={e=>onRating(e.target.value as MinRatingFilter)}>
        <option value="all">Todas as notas</option>
        {[9,8,7,6].map(n=><option key={n} value={n}>{n} ou mais</option>)}
      </select>
    </label>
    <label>Ordenar por
      <select value={sort} onChange={e=>onSort(e.target.value as SortOption)}>
        <option value="added-desc">Adição mais recente</option>
        <option value="added-asc">Adição mais antiga</option>
        <option value="rating-desc">Maior nota TMDB</option>
        <option value="rating-asc">Menor nota TMDB</option>
        <option value="release-desc">Estreia mais recente</option>
        <option value="release-asc">Estreia mais antiga</option>
        <option value="title-asc">Título de A a Z</option>
      </select>
    </label>
  </>;
}
