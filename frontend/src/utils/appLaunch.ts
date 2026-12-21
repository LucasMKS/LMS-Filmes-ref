import { preferences } from './storage';

export const display=window.matchMedia('(display-mode: standalone)');
export const standalone=()=>display.matches || !!(navigator as Navigator & {standalone?:boolean}).standalone;

export const destinations=[
  ['/','Filmes'],['/series','Séries'],['/para-voce','Para você'],['/watchlist','Watchlist'],
  ['/watchlist?aba=acompanhando','Séries acompanhadas'],['/favoritos','Favoritos'],
  ['/listas','Minhas listas'],['/listas/atores','Lista de atores'],['/avaliados','Avaliados']
] as const;

const key=(owner:number)=>'lms:app:inicio:'+owner;
const allowed=(value:string|null)=>destinations.some(([path])=>path===value);

export function launchPage(owner:number){
  const path=preferences.getItem(key(owner));
  return path && allowed(path)?path:'/';
}
export function saveLaunchPage(owner:number,path:string){
  return allowed(path)&&preferences.setItem(key(owner),path);
}

// Executa uma única vez antes do roteador. Atalhos, links e recargas mantêm a URL.
export function openInstalledApp(owner?:number){
  if(owner==null||!standalone()||location.pathname!=='/'||location.search||location.hash)return;
  const navigation=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
  if(navigation && navigation.type!=='navigate')return;
  const target=launchPage(owner);
  if(target!=='/')history.replaceState(history.state,'',target);
}
