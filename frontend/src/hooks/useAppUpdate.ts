import { useEffect, useRef, useState } from 'react';

type CheckState='idle'|'checking'|'current'|'error';

/** A ativação não pode recarregar outra aba com alterações em andamento. */
export function useAppUpdate(enabled:boolean) {
  const supported=enabled && 'serviceWorker' in navigator;
  const [waiting,setWaiting]=useState<ServiceWorker>();
  const [dismissed,dismiss]=useState<ServiceWorker>();
  const [applying,setApplying]=useState(false);
  const [status,setStatus]=useState<CheckState>('idle');
  const request=useRef<()=>void>(()=>{});

  useEffect(()=>{
    if(!supported)return;
    const workers=navigator.serviceWorker;
    let registration:ServiceWorkerRegistration|undefined;
    let registering:Promise<ServiceWorkerRegistration>|undefined;
    let installing:ServiceWorker|undefined;
    let disposed=false;
    let lastCheck=Date.now();

    function installed(){
      if(workers.controller && installing?.state==='installed'){
        setWaiting(installing);
        setStatus('idle');
      }else if(installing?.state==='redundant'){
        setStatus('error');
      }else if(installing?.state==='activated'){
        setStatus('current');
      }
    }
    function detect(){
      installing?.removeEventListener('statechange',installed);
      installing=registration?.installing??undefined;
      installing?.addEventListener('statechange',installed);
      if(workers.controller && registration?.waiting){
        setWaiting(registration.waiting);
        setStatus('idle');
      }else installed();
    }
    function register(){
      return registering??=workers.register('/sw.js',{updateViaCache:'none'}).then(result=>{
        if(!disposed){
          registration=result;
          registration.addEventListener('updatefound',detect);
          detect();
        }
        return result;
      }).finally(()=>{ registering=undefined; });
    }
    const start=()=>{if(!registration)void register().catch(()=>{});};
    async function check(manual:boolean){
      if(document.hidden||!navigator.onLine||disposed)return;
      if(!manual && registration && Date.now()-lastCheck<45*60*1000)return;
      if(manual)setStatus('checking');
      lastCheck=Date.now();
      try {
        if(!registration)await register();
        else if(!registration.installing&&!registration.waiting)await registration.update();
        if(disposed)return;
        detect();
        if(manual&&!registration?.waiting&&!registration?.installing)setStatus('current');
      } catch {
        if(!disposed)setStatus('error');
      }
    }
    request.current=()=>{void check(true);};
    const resume=()=>{void check(false);};
    if(document.readyState==='complete')start();
    else window.addEventListener('load',start,{once:true});
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    return ()=>{
      disposed=true;
      window.removeEventListener('load',start);
      window.removeEventListener('online',resume);
      document.removeEventListener('visibilitychange',resume);
      registration?.removeEventListener('updatefound',detect);
      installing?.removeEventListener('statechange',installed);
    };
  },[supported]);

  useEffect(()=>{
    if(status!=='checking')return;
    const timer=window.setTimeout(()=>setStatus('error'),12000);
    return ()=>window.clearTimeout(timer);
  },[status]);

  useEffect(()=>{
    if(!applying||!waiting)return;
    const workers=navigator.serviceWorker;
    const refresh=()=>window.location.reload();
    if(waiting.state!=='installed'){refresh();return;}
    workers.addEventListener('controllerchange',refresh,{once:true});
    const timeout=window.setTimeout(()=>{setApplying(false);setStatus('error');},8000);
    waiting.postMessage('APPLY_UPDATE');
    return ()=>{
      workers.removeEventListener('controllerchange',refresh);
      window.clearTimeout(timeout);
    };
  },[waiting,applying]);
  return {supported,status,check:()=>request.current(),available:!!waiting,notify:!!waiting&&waiting!==dismissed,
    applying,apply:()=>setApplying(true),defer:()=>dismiss(waiting)};
}
