import { useEffect, useState } from 'react';

/** A ativação não pode recarregar outra aba com alterações em andamento. */
export function useAppUpdate(enabled:boolean) {
  const [waiting,setWaiting]=useState<ServiceWorker>();
  const [applying,setApplying]=useState(false);

  useEffect(()=>{
    if (!enabled || !('serviceWorker' in navigator)) return;
    const workers=navigator.serviceWorker;
    let registration:ServiceWorkerRegistration|undefined;
    let installing:ServiceWorker|undefined;
    let disposed=false;
    let lastCheck=Date.now();
    function installed(){
      if (workers.controller && installing?.state==='installed') setWaiting(installing);
    }
    function detect(){
      installing?.removeEventListener('statechange',installed);
      installing=registration?.installing??undefined;
      installing?.addEventListener('statechange',installed);
      if (workers.controller && registration?.waiting) setWaiting(registration.waiting);
      else installed();
    }
    async function register(){
      try {
        const result=await workers.register('/sw.js',{updateViaCache:'none'});
        if(disposed)return;
        registration=result;
        registration.addEventListener('updatefound',detect);
        detect();
      } catch { /* O site continua funcionando sem o armazenamento do navegador. */ }
    }
    function check(){
      if(document.hidden || !navigator.onLine)return;
      if(!registration){ void register(); return; }
      if(Date.now()-lastCheck<45*60*1000)return;
      lastCheck=Date.now();
      void registration.update().catch(()=>{ /* Uma próxima visita tenta de novo. */ });
    }
    if(document.readyState==='complete')void register();
    else window.addEventListener('load',register,{once:true});
    document.addEventListener('visibilitychange',check);
    window.addEventListener('online',check);
    return ()=>{
      disposed=true;
      window.removeEventListener('load',register);
      window.removeEventListener('online',check);
      document.removeEventListener('visibilitychange',check);
      registration?.removeEventListener('updatefound',detect);
      installing?.removeEventListener('statechange',installed);
    };
  },[enabled]);

  useEffect(()=>{
    if(!applying||!waiting)return;
    const workers=navigator.serviceWorker;
    const refresh=()=>window.location.reload();
    if(waiting.state!=='installed'){refresh();return;}
    workers.addEventListener('controllerchange',refresh,{once:true});
    // Se a troca não for concluída, libera uma nova tentativa sem perder a página.
    const timeout=window.setTimeout(()=>setApplying(false),8000);
    waiting.postMessage('APPLY_UPDATE');
    return ()=>{
      workers.removeEventListener('controllerchange',refresh);
      window.clearTimeout(timeout);
    };
  },[waiting,applying]);

  return {available:!!waiting,applying,apply:()=>setApplying(true),defer:()=>setWaiting(undefined)};
}
