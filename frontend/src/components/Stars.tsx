import { Star } from 'lucide-react';

interface Props {
  value:number;
  display:number;
  preview:(score:number|null)=>void;
  choose:(score:number)=>void;
}

// Contagem visível em qualquer largura. A escolha por teclado usa passos de meia estrela.
export function Stars({value,display,preview,choose}:Props) {
  return <div className="lm-stars" role="slider" aria-label="Sua nota" tabIndex={0}
    aria-valuemin={0} aria-valuemax={10} aria-valuenow={value}
    aria-valuetext={value ? value.toLocaleString('pt-BR')+' de 10' : 'Sem nota'}
    onPointerLeave={()=>preview(null)} onKeyDown={event=>{
      let score=value;
      switch (event.key) {
        case 'ArrowRight': case 'ArrowUp': score+=0.5; break;
        case 'ArrowLeft': case 'ArrowDown': score-=0.5; break;
        case 'Home': score=0.5; break;
        case 'End': score=10; break;
        default: return;
      }
      event.preventDefault();
      preview(null);
      choose(Math.max(.5,Math.min(10,score)));
    }}>
    {Array.from({length:10},(_,i)=>i+1).map(n=>
      <div key={n} className="lm-star">
        <Star aria-hidden/>
        {display>=n-.5 && <Star aria-hidden fill="currentColor" className={display<n?'lm-half':''}/>}
        {[n-.5,n].map(score=><span key={score} title={'Nota '+score}
          onPointerEnter={e=>{if(e.pointerType==='mouse') preview(score);}}
          onClick={()=>{preview(null);choose(score);}}/>)}
      </div>)}
  </div>;
}
