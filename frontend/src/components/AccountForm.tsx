import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, ArrowRight, Check } from 'lucide-react';
import { useLocation } from 'react-router-dom';

export function useDestination() {
  const { state } = useLocation();
  const from = state?.from;
  return typeof from === 'string' && /^\/(?:watchlist|favoritos|avaliados|listas|filmes|series|atores|perfil|historico|retrospectiva|estatisticas|para-voce)(?:[/?#]|$)/.test(from) ? from : '/';
}

export function AccountForm({ title, intro, children, onSubmit, loading, submit, footer, error }: {
  title:string; intro:string; children?:ReactNode; onSubmit?:(event:FormEvent<HTMLFormElement>)=>void;
  loading?:boolean; submit?:string; footer:ReactNode; error?:string
}) {
  return <section className="lm-account">
    <div className="lm-account-panel">
      <span className="lm-kicker">Minha conta</span>
      <h1>{title}</h1>
      <p>{intro}</p>
      {onSubmit ? <form onSubmit={onSubmit} aria-busy={loading}>
        {children}
        {error && <p role="alert">{error}</p>}
        <button className="lm-submit" type="submit" disabled={loading}>
          {loading ? 'Aguarde…' : <>{submit}<ArrowRight size={17}/></>}
        </button>
      </form> : <div role="status" className="lm-sent"><Check size={20}/>{children}</div>}
      <div className="lm-account-foot">{footer}</div>
    </div>
  </section>;
}

export function Field({ title, name, autoComplete, type='text', placeholder, action, minLength }: {
  title:string; name:string; autoComplete:string; type?:'password'|'text'|'email';
  placeholder?:string; action?:ReactNode; minLength?:number
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = type === 'password';
  return <div className="lm-field">
    <div><label htmlFor={id}>{title}</label>{action}</div>
    <div>
      <input id={id} name={name} type={secret && shown ? 'text' : type} required minLength={minLength}
        placeholder={placeholder} autoComplete={autoComplete} autoCapitalize={type === 'text' ? 'words' : 'none'}
        spellCheck={false}/>
      {secret && <button type="button" aria-controls={id} aria-label={(shown ? 'Ocultar ' : 'Mostrar ') + title.toLowerCase()}
        onClick={()=>setShown(!shown)}>{shown ? <EyeOff size={18}/> : <Eye size={18}/>}</button>}
    </div>
  </div>;
}

export function NewPassword() {
  return <>
    <Field title="Nova senha" name="password" type="password" autoComplete="new-password" minLength={6} placeholder="Mínimo de 6 caracteres"/>
    <Field title="Confirmar senha" name="confirm" type="password" autoComplete="new-password" minLength={6}/>
  </>;
}

export function validatePassword(data: FormData) {
  const password = String(data.get('password') ?? '');
  if (!password.trim() || password.length < 6) return 'Use ao menos 6 caracteres na senha.';
  if (new TextEncoder().encode(password).length > 72) return 'A senha ultrapassa o limite de 72 bytes. Use menos caracteres.';
  if (password !== data.get('confirm')) return 'As senhas não coincidem.';
  return '';
}
