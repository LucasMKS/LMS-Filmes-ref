import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronDown, RotateCw } from 'lucide-react';

interface Props {
  load: () => void;
  label?: string;
  busy?: boolean;
  failed?: boolean;
  automatic?: boolean;
  visibleCount?: number;
}

export function LoadMore({load,label='Buscar mais títulos',busy=false,failed=false,automatic=true,visibleCount}:Props) {
  const target=useRef<HTMLDivElement>(null);
  const lastRequestY=useRef(0);
  const latest=useRef({load,busy,failed,automatic});
  useLayoutEffect(()=>{ latest.current={load,busy,failed,automatic}; });

  // Uma entrada na zona de leitura dispara no máximo um lote. Se o fim
  // continuar à vista, não fazemos uma sequência de buscas sem interação.
  useEffect(()=>{
    if (!target.current || !window.IntersectionObserver) return;
    const request=()=>{
      const state=latest.current;
      if (!state.automatic || state.busy || state.failed || document.hidden) return;
      lastRequestY.current=window.scrollY;
      state.load();
    };
    const onScroll=()=>{
      if (window.scrollY<=lastRequestY.current) return;
      window.removeEventListener('scroll',onScroll);
      request();
    };
    const observer=new IntersectionObserver(entries=>{
      window.removeEventListener('scroll',onScroll);
      if(!entries[entries.length-1]?.isIntersecting){
        lastRequestY.current=0;
        return;
      }
      // Um lote curto pode manter o botão na mesma zona. Depois de atualizar a
      // quantidade, aguarda outro movimento da página antes de pedir mais.
      if(window.scrollY>lastRequestY.current) request();
      else window.addEventListener('scroll',onScroll,{passive:true});
    },{rootMargin:'0px 0px 200px 0px'});
    observer.observe(target.current);
    return ()=>{
      window.removeEventListener('scroll',onScroll);
      observer.disconnect();
    };
  },[visibleCount]);

  return <div className="lm-more" ref={target}>
    <span role="status">{failed?'Não foi possível carregar mais resultados.':busy?'Carregando…':''}</span>
    <button type="button" disabled={busy} onClick={load}>
      {failed?<RotateCw size={16}/>:<ChevronDown size={17}/>}
      {failed?'Tentar novamente':label}
    </button>
  </div>;
}
