import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronDown, RotateCw } from 'lucide-react';

interface Props {
  load: () => void;
  label?: string;
  busy?: boolean;
  failed?: boolean;
  automatic?: boolean;
}

export function LoadMore({load,label='Buscar mais títulos',busy=false,failed=false,automatic=true}:Props) {
  const target=useRef<HTMLDivElement>(null);
  const latest=useRef({load,busy,failed,automatic});
  useLayoutEffect(()=>{ latest.current={load,busy,failed,automatic}; });

  // Uma entrada na zona de leitura dispara no máximo um lote. Se o fim
  // continuar à vista, não fazemos uma sequência de buscas sem interação.
  useEffect(()=>{
    if (!target.current || !window.IntersectionObserver) return;
    const request=()=>{
      const state=latest.current;
      if (state.automatic && !state.busy && !state.failed && !document.hidden) state.load();
    };
    const observer=new IntersectionObserver(entries=>{
      window.removeEventListener('scroll',request);
      if(!entries[entries.length-1]?.isIntersecting)return;
      if(window.scrollY>0) request();
      // Em uma grade curta o botão já pode estar visível na abertura.
      else window.addEventListener('scroll',request,{once:true,passive:true});
    },{rootMargin:'0px 0px 200px 0px'});
    observer.observe(target.current);
    return ()=>{
      window.removeEventListener('scroll',request);
      observer.disconnect();
    };
  },[]);

  return <div className="lm-more" ref={target}>
    <span role="status">{failed?'Não foi possível carregar mais resultados.':busy?'Carregando…':''}</span>
    <button type="button" disabled={busy} onClick={load}>
      {failed?<RotateCw size={16}/>:<ChevronDown size={17}/>}
      {failed?'Tentar novamente':label}
    </button>
  </div>;
}
