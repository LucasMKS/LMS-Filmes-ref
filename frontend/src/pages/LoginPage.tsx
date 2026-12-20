import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { useAuthStore, SessionError } from '../store/useAuthStore';
import { AccountForm, Field, useDestination } from '../components/AccountForm';

export function LoginPage() {
  const navigate = useNavigate();
  const from = useDestination();
  const login = useAuthStore(s => s.login);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const data = new FormData(event.currentTarget);
    setLoading(true);
    setError('');
    try {
      await login(String(data.get('email')).trim(), String(data.get('password')));
      navigate(from, { replace:true });
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 429) setError('Muitas tentativas. Aguarde um minuto antes de tentar novamente.');
      else if (err instanceof SessionError) setError(err.message);
      else if (isAxiosError(err) && [400,401,403].includes(err.response?.status ?? 0)) setError('Confira o e-mail e a senha e tente novamente.');
      else setError('Não foi possível entrar agora. Tente novamente em instantes.');
    } finally { setLoading(false); }
  }

  return <AccountForm title="Boas-vindas de volta" intro="Entre para retomar suas séries e acessar suas listas."
    loading={loading} onSubmit={submit} submit="Entrar" error={error}
    footer={<>Ainda não tem conta? <Link to="/cadastro" state={{from}}>Criar conta</Link></>}>
    <Field title="E-mail" name="email" type="email" autoComplete="username" placeholder="seu@email.com"/>
    <Field title="Senha" name="password" type="password" autoComplete="current-password"
      action={<Link to="/recuperar-senha" state={{from}}>Esqueceu a senha?</Link>}/>
  </AccountForm>;
}
