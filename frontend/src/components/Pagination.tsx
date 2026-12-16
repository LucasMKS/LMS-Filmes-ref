import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

interface PaginationProps {
  currentPage:number;
  totalPages:number;
  onPageChange:(page:number)=>void;
}

export function Pagination({currentPage,totalPages,onPageChange}:PaginationProps) {
  const last=Math.min(totalPages,500);
  if(last<=1)return null;
  const start=Math.max(1,Math.min(currentPage-2,last-4));
  const pages=Array.from({length:Math.min(last,5)},(_,i)=>start+i);
  function go(page:number){
    if(page!==currentPage && page>=1 && page<=last)onPageChange(page);
  }
  return <nav className="lm-pages" aria-label="Paginação">
    <div>
      <button disabled={currentPage<=1} onClick={()=>go(currentPage-1)} aria-label="Página anterior"><ChevronLeft size={19}/></button>
      {pages.map(n=><button key={n} aria-current={currentPage===n?'page':undefined}
        aria-label={'Página '+n} onClick={()=>go(n)}>{n}</button>)}
      <button disabled={currentPage>=last} onClick={()=>go(currentPage+1)} aria-label="Próxima página"><ChevronRight size={19}/></button>
    </div>
    <form key={currentPage} onSubmit={event=>{
      event.preventDefault();
      go(Number(new FormData(event.currentTarget).get('page')));
    }}>
      <label>Página <input type="number" inputMode="numeric" name="page" aria-label="Ir para a página"
        min={1} max={last} required defaultValue={currentPage} onFocus={e=>e.target.select()}/> de {last}</label>
      <button aria-label="Ir" type="submit"><ArrowRight size={17}/></button>
    </form>
  </nav>;
}
