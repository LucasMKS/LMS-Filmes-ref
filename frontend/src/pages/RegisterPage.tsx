import { isAxiosError } from 'axios';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AccountForm, Field, NewPassword, useDestination, validatePassword } from '../components/AccountForm';
import { useAuthStore, SessionError } from '../store/useAuthStore';

export function RegisterPage() {
  const navigate = useNavigate();
  const from = useDestination();
  const register = useAuthStore(s => s.register);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim();
    const warning = name ? validatePassword(data) : 'Preencha seu nome.';
    setError(warning);
    if (warning) return;
    setLoading(true);
    try {
      await register(name, String(data.get('email')).trim(), String(data.get('password')));
      navigate(from, { replace:true });
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 429) setError('Muitas tentativas. Aguarde um minuto antes de tentar novamente.');
      else setError(err instanceof SessionError ? 'Conta criada. ' + err.message : 'Não foi possível criar a conta. Confira os dados ou tente entrar com seu e-mail.');
    } finally { setLoading(false); }
  }

  return <AccountForm title="Crie sua conta" intro="Salve filmes, acompanhe séries e registre suas avaliações."
    loading={loading} onSubmit={submit} submit="Criar conta" error={error}
    footer={<>Já tem uma conta? <Link to="/login" state={{from}}>Entrar</Link></>}>
    <Field title="Nome" name="name" autoComplete="name" placeholder="Seu nome"/>
    <Field title="E-mail" name="email" type="email" autoComplete="username" placeholder="seu@email.com"/>
    <NewPassword/>
  </AccountForm>;
}
