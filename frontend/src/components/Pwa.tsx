import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { display, standalone } from '../utils/appLaunch';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { Modal } from './Modal';

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
const Install = createContext<(() => void) | undefined>(undefined);
const Device = createContext<{
  version:ReturnType<typeof useAppUpdate>; offline:boolean; installed:boolean;
  editing:boolean; setEditing:(value:boolean)=>void;
}|null>(null);

export const useDevice=()=>useContext(Device);

export function useProtectPreferences(changed:boolean){
  const setEditing=useDevice()?.setEditing;
  useEffect(()=>{
    if(!changed)return;
    setEditing?.(true);
    return ()=>setEditing?.(false);
  },[changed,setEditing]);
}
const enabled = import.meta.env.PROD && window.isSecureContext;
let pending: InstallPrompt | undefined;

if (enabled) {
  // O navegador pode oferecer a instalação antes de o usuário abrir o menu.
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pending = event as InstallPrompt;
  });
}

export function InstallButton({ close }: { close?: () => void }) {
  const install = useContext(Install);
  if (!install) return null;
  return <button className="lm-install" type="button" onClick={() => { close?.(); install(); }}>
    <Download size={18} aria-hidden="true"/>Instalar app
  </button>;
}

function InstallHelp({ close }: { close: () => void }) {
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  return <Modal title="Instalar LMS Filmes" close={close} className="lm-install-help">
    <div>
      <div className="lm-dialog-head">
        <h2>Instalar LMS Filmes</h2>
        <button onClick={close} aria-label="Fechar"><X size={19}/></button>
      </div>
      {apple ? <p>No Safari, toque em <b>Compartilhar</b>, escolha <b>Adicionar à Tela de Início</b> e confirme em <b>Adicionar</b>.</p>
        : android ? <p>Abra o menu do navegador e procure <b>Instalar aplicativo</b> ou <b>Adicionar à tela inicial</b>.</p>
        : <p>Procure o ícone de instalação na barra de endereço ou a opção <b>Instalar</b> no menu do navegador.</p>}
      <p>Se a opção não aparecer, confira se o app já está instalado ou tente outro navegador.</p>
      <small>O catálogo e a sua biblioteca precisam de internet.</small>
    </div>
  </Modal>;
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const version=useAppUpdate(enabled);
  const [help, setHelp] = useState(false);
  const [installed, setInstalled] = useState(standalone);
  const [editing,setEditing]=useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    const done = () => {
      pending = undefined;
      setInstalled(true);
      setHelp(false);
    };
    const mode = () => { if (display.matches) done(); };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    window.addEventListener('appinstalled', done);
    display.addEventListener?.('change', mode);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      window.removeEventListener('appinstalled', done);
      display.removeEventListener?.('change', mode);
    };
  }, []);
  async function install() {
    const request = pending;
    pending = undefined;
    if (request) {
      try { await request.prompt(); return; }
      catch { /* Prompt expirado ou indisponível. */ }
    }
    setHelp(true);
  }
  return <Install.Provider value={enabled && !installed ? install : undefined}>
    {offline && <p role="status" className="lm-offline">
      <WifiOff size={17} aria-hidden="true"/>Sem conexão. Reconecte-se para salvar alterações.
    </p>}
    <Device.Provider value={enabled?{version,installed,editing,setEditing,offline}:null}>{children}</Device.Provider>
    {version.notify&&!offline&&!editing&&<aside className="lm-version" aria-label="Atualização do aplicativo">
      <p role="status">Nova versão disponível</p>
      <button disabled={version.applying} onClick={version.defer}>Depois</button>
      <button disabled={version.applying} className="lm-primary" onClick={version.apply}>
        {version.applying?'Atualizando…':'Atualizar'}
      </button>
    </aside>}
    {help && <InstallHelp close={() => setHelp(false)}/>}
  </Install.Provider>;
}
