import { toast } from 'sonner';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CircleUserRound, Bookmark, ChevronDown, Ellipsis, Film, Heart, Layers, LogOut, Search, Sparkles, Star, Tv, Users, X } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { InstallButton } from './Pwa';
import { useSSE } from '../hooks/useSSE';

const links = [
  ['Filmes', '/', Film], ['Séries', '/series', Tv], ['Watchlist', '/watchlist', Bookmark],
  ['Favoritos', '/favoritos', Heart], ['Avaliados', '/avaliados', Star],
] as const;

const accountLinks = [
  ['Perfil','/perfil',CircleUserRound], ['Para você','/para-voce',Sparkles],
  ['Minhas listas','/listas',Layers], ['Lista de atores','/listas/atores',Users],
] as const;

export function Navbar() {
  const {user, isAuthenticated: logged, logout} = useAuthStore();
  const route=useLocation();
  const navigate=useNavigate();
  const signOut = async () => {
    setPanel(undefined);
    setExpanded(false);
    try {
      await logout();
    } catch {
      toast.warning('Saída local concluída. O servidor não confirmou o encerramento da sessão.');
    }
    navigate('/');
  };
  const dialog=useRef<HTMLDialogElement>(null);
  const field=useRef<HTMLInputElement>(null);
  const [panel,setPanel]=useState<'search'|'menu'>();
  const [series,setSeries]=useState(false);
  useSSE();
  const desktopField=useRef<HTMLInputElement>(null);
  const account=useRef<HTMLDivElement>(null);
  const [expanded,setExpanded]=useState(false);
  const seriesRoute = route.pathname.startsWith('/series') ||
    (route.pathname==='/para-voce' && new URLSearchParams(route.search).get('tipo')==='series');
  const [scope,setScope]=useState(seriesRoute);
  const submit=(value:string, tv:boolean)=>{
    const q=value.trim();
    if(!q)return;
    const target=tv?'/series':'/filmes';
    const params=new URLSearchParams(route.search);
    const next=new URLSearchParams({q});
    if(route.pathname===target || (!tv && route.pathname==='/')){
      for(const key of ['genero','nota','ocultar'])if(params.has(key))next.set(key,params.get(key)!);
    }
    navigate(target+'?'+next);
    setPanel(undefined);
  };
  useEffect(()=>{
    setExpanded(false);
    setScope(seriesRoute);
  },[route.key,seriesRoute]);
  useEffect(()=>{
    if(!expanded)return;
    const outside=(event:Event)=>{
      if(!account.current?.contains(event.target as Node))setExpanded(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        setExpanded(false);
        account.current?.querySelector('button')?.focus();
      }
    };
    const resize=()=>setExpanded(false);
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    window.addEventListener('resize',resize);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
      window.removeEventListener('resize',resize);
    };
  },[expanded]);

  useEffect(()=>{
    const shortcuts=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
        if (document.querySelector('dialog[open]:not(.lm-dialog)')) return;
        event.preventDefault();
        if(desktopField.current?.offsetWidth){
          desktopField.current.focus();
          desktopField.current.select();
          return;
        }
        setPanel('search');
        field.current?.select();
      }
    };
    document.addEventListener('keydown',shortcuts);
    return ()=>document.removeEventListener('keydown',shortcuts);
  },[]);
  useEffect(()=>{setPanel(undefined);},[route.key]);
  useLayoutEffect(()=>{
    const el=dialog.current;
    if(!panel||!el)return;
    if(panel==='search')setSeries(seriesRoute);
    el.showModal();
    field.current?.select();
    return ()=>el.close();
  },[panel,seriesRoute]);

  const active=(path:string)=>path==='/'?route.pathname==='/'||route.pathname.startsWith('/filmes'):
    path==='/listas'?route.pathname==='/listas'||/^\/listas\/\d/.test(route.pathname):route.pathname.startsWith(path);
  const link=([name,path,Icon]:typeof links[number]|typeof accountLinks[number])=>
    <Link key={path} aria-current={active(path)?'page':undefined} to={path} onClick={()=>{setPanel(undefined);setExpanded(false);}}>
      <Icon size={19}/>{name}
    </Link>;
  const openSearch=()=>setPanel('search');
  const nick=user?.nickname||user?.name||'Conta';
  return <>
    <a href="#conteudo" className="lm-skip">Ir para o conteúdo</a>
    <header className="lm-top">
      <div className="lm-wrap">
        <Link aria-label="LMS Filmes" className="lm-brand" to="/">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <rect width="34" height="34" rx="10" fill="currentColor"/>
            <path d="M8 9v16h10v-4h-6V9zm9 0v10l10-5z" fill="#121115"/>
          </svg>
          <span>LMS <b>Filmes</b></span>
        </Link>
        <nav aria-label="Principal">{links.slice(0,logged?5:2).map(link)}</nav>
        <form className="lm-inline" role="search" onSubmit={e=>{e.preventDefault();submit(desktopField.current?.value||'',scope);}}>
          <select aria-label="Buscar em" value={scope?'series':'movies'} onChange={e=>{setScope(e.target.value==='series');desktopField.current?.focus();}}>
            <option value="movies">Filmes</option>
            <option value="series">Séries</option>
          </select>
          <input key={route.key} ref={desktopField} type="search" aria-label="Buscar títulos" placeholder="Buscar títulos"
            title="Buscar títulos (Ctrl K)" maxLength={150} defaultValue={new URLSearchParams(route.search).get('q')||''} required/>
          <button aria-label="Pesquisar"><Search size={17}/></button>
        </form>
        <button className="lm-search" onClick={openSearch} aria-label="Buscar títulos" aria-haspopup="dialog">
          <Search size={18}/><span>Buscar títulos</span><kbd>Ctrl K</kbd>
        </button>
        {logged?<div className="lm-account-anchor" ref={account}>
          <button className="lm-profile" aria-expanded={expanded||panel==='menu'}
            onClick={()=>window.matchMedia('(max-width:700px)').matches?setPanel('menu'):setExpanded(v=>!v)} aria-label="Menu da conta">
          <strong>{nick[0]?.toUpperCase()}</strong><ChevronDown size={16}/>
          </button>
          {expanded&&<div className="lm-account-dropdown" role="group" aria-label="Minha conta">
            <strong>{nick}</strong>
            {accountLinks.map(link)}
            <InstallButton close={()=>{setExpanded(false);account.current?.querySelector('button')?.focus();}}/>
            <button onClick={signOut}><LogOut size={17}/>Sair da conta</button>
          </div>}
        </div>:<><Link className="lm-sign"  to="/login">Entrar</Link><Link className="lm-primary lm-join" to="/cadastro">Criar conta</Link></>}
      </div>
    </header>
    <nav className="lm-bottom" aria-label="Navegação móvel">
      {links.slice(0,2).map(link)}
      <button onClick={openSearch}><Search size={19}/>Buscar</button>
      {logged?link(links[2]):<Link to="/login"><Heart size={19}/>Entrar</Link>}
      <button onClick={()=>setPanel('menu')}><Ellipsis size={19}/>Mais</button>
    </nav>
    {panel&&<dialog ref={dialog} className="lm-dialog" aria-labelledby="lm-title"
        onCancel={()=>setPanel(undefined)} onClick={e=>{if(e.target===e.currentTarget)setPanel(undefined);}}>
      <div>
        <div className="lm-dialog-head"><h2 id="lm-title">{panel==='menu'?(logged?nick:'Explorar'):'Buscar no catálogo'}</h2>
          <button aria-label="Fechar" onClick={()=>setPanel(undefined)}><X size={19}/></button>
        </div>
        {panel==='search'?<form onSubmit={event=>{
          event.preventDefault();
          const q=field.current?.value.trim();
          if(!q)return;
          submit(q,series);
        }}>
          <div className="lm-options">
            <button type="button" aria-pressed={!series} onClick={()=>{setSeries(false);field.current?.focus();}}>Filmes</button>
            <button type="button" aria-pressed={series} onClick={()=>{setSeries(true);field.current?.focus();}}>Séries</button>
          </div>
          <div className="lm-entry">
            <input ref={field} type="search" defaultValue={new URLSearchParams(route.search).get('q')||''}
              placeholder={series?'Nome da série':'Nome do filme'} aria-label="Título" maxLength={150} required/>
            <button className="lm-primary" aria-label="Pesquisar"><Search size={19}/></button>
          </div>
        </form>:<nav aria-label="Mais opções">
          {logged?<>{accountLinks.map(link)}{links.slice(3).map(link)}</>:links.slice(0,2).map(link)}
          <InstallButton close={()=>setPanel(undefined)}/>
          {logged?<button onClick={signOut}><LogOut size={18}/>Sair da conta</button>:<>
            <Link to="/login">Entrar</Link><Link to="/cadastro">Criar conta</Link></>}
        </nav>}
      </div>
    </dialog>}
  </>;
}
