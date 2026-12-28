import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bookmark, ChartColumn, Check, ChevronDown, Clapperboard, EyeOff, Heart, History,
  Layers, MonitorPlay, RefreshCw, RotateCcw, Settings2, Smartphone, Sparkles, Star, Tags, Users, X, Zap } from 'lucide-react';
import { useDevice, useProtectPreferences, InstallButton } from '../components/Pwa';
import { destinations, launchPage, saveLaunchPage } from '../utils/appLaunch';
import { useAuthStore } from '../store/useAuthStore';
import { defaults, useProfile, type Settings } from '../hooks/useProfile';
import { genres } from '../utils/genres';
import './profile.css';

const activity=[
  ['Estatísticas','/estatisticas',ChartColumn],
  ['Retrospectiva','/retrospectiva',Clapperboard],
  ['Histórico','/historico',History],
] as const;
const library=[
  ['Para você','/para-voce',Sparkles],['Minhas listas','/listas',Layers],['Lista de atores','/listas/atores',Users],
  ['Watchlist','/watchlist',Bookmark],['Favoritos','/favoritos',Heart],['Avaliados','/avaliados',Star],
] as const;
const switches=[
  ['hideRated','Ocultar avaliados ao explorar','Nos catálogos, nas listas de atores e nas sugestões de títulos semelhantes.',EyeOff],
  ['hideHighlights','Ocultar o destaque','Abra Filmes e Séries direto na grade de títulos.',MonitorPlay],
  ['reduceMotion','Reduzir animações','Diminua o movimento nas transições. A preferência do dispositivo também é respeitada.',Zap],
] as const;
const choices=Object.keys(genres).map(Number).sort((a,b)=>genres[a].localeCompare(genres[b],'pt-BR'));

function Shortcuts({links}:{links:typeof activity|typeof library}){
  return <div className="pf-links">{links.map(([title,url,Icon])=>
    <Link key={url} to={url}><Icon size={18}/>{title}<ArrowUpRight size={16}/></Link>)}</div>;
}

function Preferences(){
  const {settings,save,loading,failed,retry}=useProfile();
  const [draft,edit]=useState<Settings>();
  const [open,expand]=useState(false);
  const [status,report]=useState<'saving'|'error'|'saved'>();
  const values=draft??settings;
  const hidden=values.hiddenGenres;
  const busy=status==='saving';
  const changed=switches.some(([key])=>settings[key]!==values[key])||
    hidden.length!==settings.hiddenGenres.length||hidden.some(id=>!settings.hiddenGenres.includes(id));
  useProtectPreferences(changed||busy);
  function update(patch:Partial<Settings>){
    edit({...values,...patch});
    report(undefined);
  }
  function toggle(id:number){
    update({hiddenGenres:hidden.includes(id)?hidden.filter(n=>n!==id):[...hidden,id]});
  }
  async function submit(){
    if(!changed||busy)return;
    report('saving');
    try {
      await save(values);
      edit(undefined);
      expand(false);
      report('saved');
    } catch {report('error');}
  }
  return <section className="pf-card pf-settings" aria-labelledby="pf-heading">
    <h2 id="pf-heading"><Settings2 size={20}/>Preferências</h2>
    {loading?<p role="status">Carregando preferências…</p>:failed?
      <p role="alert">Não foi possível carregar as preferências. <button onClick={()=>retry()}>Tentar novamente</button></p>:<>
      <p>Suas escolhas valem para esta conta em todos os dispositivos.</p>
      <div className="pf-categories">
        <button className="pf-edit" disabled={busy} aria-expanded={open} aria-controls="pf-genres" onClick={()=>expand(!open)}>
          <Tags size={18}/><strong>Categorias ocultas</strong>
          <span>{hidden.length||'Nenhuma'}</span><ChevronDown size={16}/>
        </button>
        <p>Oculte filmes e séries que tenham qualquer gênero marcado. Os títulos continuam salvos e contam nas estatísticas.</p>
        <div id="pf-genres" hidden={!open}>
          <div className="pf-choices">
            {choices.map(id=><button key={id} disabled={busy} aria-pressed={hidden.includes(id)}
              onClick={()=>toggle(id)}><span>{hidden.includes(id)&&<Check size={13}/>}</span>{genres[id]}</button>)}
          </div>
          <button disabled={!hidden.length||busy} onClick={()=>update({hiddenGenres:[]})}>Limpar categorias</button>
        </div>
        {!open&&!!hidden.length&&<div className="pf-chips">
          {hidden.map(id=><button key={id} disabled={busy} aria-label={'Voltar a mostrar '+genres[id]} onClick={()=>toggle(id)}>
            {genres[id]}<X size={14}/></button>)}
        </div>}
      </div>
      {switches.map(([key,label,info,Icon])=><button key={key} className="pf-toggle" role="switch"
        aria-label={label} aria-describedby={'pf-'+key} aria-checked={values[key]} disabled={busy}
        onClick={()=>update({[key]:!values[key]})}>
        <Icon size={18}/><span><strong>{label}</strong><small id={'pf-'+key}>{info}</small></span><i/>
      </button>)}
      <div className="pf-save">
        <button disabled={busy} onClick={()=>update(defaults)}><RotateCcw size={15}/>Restaurar padrão</button>
        <button className="lm-primary" disabled={!changed||busy} onClick={submit}>{busy?'Salvando…':'Salvar alterações'}</button>
      </div>
      {status==='error'?<p role="alert">Não foi possível salvar. Tente novamente.</p>:
       <p className="pf-status" role="status">{status==='saved'?'Preferências salvas.':changed?'Alterações ainda não salvas.':''}</p>}
    </>}
  </section>;
}

function DeviceSettings({owner}:{owner:number}){
  const app=useDevice();
  const [page,setPage]=useState(()=>launchPage(owner));
  const [error,setError]=useState(false);
  if(!app)return null;
  const {version,installed,offline,editing}=app;
  const checking=version.status==='checking';
  const status=offline?'Sem conexão. Tente novamente quando estiver online.':
    version.available&&editing?'Salve ou desfaça suas alterações antes de atualizar.':
    version.status==='error'?'Não foi possível concluir. Tente novamente.':
    version.available?'Uma nova versão está disponível.':
    checking?'Procurando uma nova versão…':version.status==='current'?'Seu app está atualizado.':
    'Você pode buscar uma nova versão a qualquer momento.';
  function choose(path:string){
    const saved=saveLaunchPage(owner,path);
    setError(!saved);
    if(saved)setPage(path);
  }
  return <section className="pf-card pf-device" aria-labelledby="device-heading">
    <div className="pf-device-head">
      <h2 id="device-heading"><Smartphone size={20}/>App neste dispositivo</h2>
      {installed?<span><Check size={16}/>Instalado</span>:<InstallButton/>}
    </div>
    <div className="pf-device-body">
      <div>
        <label htmlFor="app-start">Tela inicial do app</label>
        <p id="app-start-info">Ao abrir pelo ícone, com sua conta conectada.</p>
        <select id="app-start" aria-describedby="app-start-info" value={page} onChange={e=>choose(e.target.value)}>
          {destinations.map(([path,label])=><option key={path} value={path}>{label}</option>)}
        </select>
        {error&&<p role="alert">Não foi possível salvar neste dispositivo.</p>}
      </div>
      {version.supported&&<div>
        <h3>Atualizações</h3>
        <p role="status">{status}</p>
        <button className={version.available?'lm-primary':'pf-check'}
          disabled={offline||checking||version.applying||(editing&&version.available)}
          onClick={version.available?version.apply:version.check}>
          <RefreshCw size={16}/>{version.applying?'Atualizando…':version.available?'Atualizar agora':
            checking?'Verificando…':'Verificar atualizações'}
        </button>
      </div>}
    </div>
  </section>;
}

export default function ProfilePage(){
  const user=useAuthStore(s=>s.user);
  const name=user?.name||user?.nickname||'Minha conta';
  return <div className="lm-wrap pf-page">
    <header>
      <div className="pf-avatar" aria-hidden="true">{(user?.nickname||name).slice(0,1).toUpperCase()}</div>
      <div><h1>Perfil</h1><strong>{name}</strong>
        {user?.nickname&&user.nickname!==name&&<span> · {user.nickname}</span>}
        {user?.email&&<p>{user.email}</p>}
      </div>
    </header>
    <nav className="pf-card" aria-label="Minha atividade">
      <h2>Minha atividade</h2><Shortcuts links={activity}/>
    </nav>
    <Preferences key={user?.id}/>
    <nav className="pf-card pf-library" aria-label="Minha biblioteca">
      <h2>Minha biblioteca</h2><Shortcuts links={library}/>
    </nav>
    {user&&<DeviceSettings key={user.id} owner={user.id}/>}
  </div>;
}
