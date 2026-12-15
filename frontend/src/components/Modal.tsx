import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** A camada nativa mantém o foco no diálogo e o devolve ao controle que o abriu. */
export function Modal({ title, close, className='', children }: {
  title:string, close:()=>void, className?:string, children:ReactNode
}) {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
    };
  },[]);
  return <dialog ref={ref} className={'lm-modal '+className} aria-label={title}
    onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{if(event.target===event.currentTarget)close();}}>
    {children}
  </dialog>;
}
