import { isAxiosError } from 'axios';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { authApi } from '../services/api';
import { AccountForm, Field, NewPassword, useDestination, validatePassword } from '../components/AccountForm';

export function ResetPasswordPage() {
  const { hash, search, pathname } = useLocation();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token') || new URLSearchParams(search).get('token'));
  const navigate = useNavigate();
  const from = useDestination();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    // Aceita também os links antigos e remove o código do histórico desta página.
    if (token && (hash || search)) navigate(pathname, {replace:true, state:{from}});
  }, [token, hash, search, navigate, pathname, from]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const data = new FormData(event.currentTarget);
    const warning = token ? validatePassword(data) : '';
    setError(warning);
    if (warning) return;
    setLoading(true);
    try {
      if (token) {
        const res = await authApi.resetPassword({ token, newPassword:String(data.get('password')) });
        if (!res.data.success) throw new Error();
        toast.success('Senha atualizada. Entre com sua nova senha.');
        navigate('/login', {replace:true, state:{from}});
      } else {
        const res = await authApi.forgotPassword(String(data.get('email')).trim());
        if (!res.data.success) throw new Error();
        setSent(true);
      }
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 429) setError('Muitas tentativas. Aguarde um minuto antes de tentar novamente.');
      else setError(token ? 'Não foi possível trocar a senha. Tente novamente ou solicite outro link.' : 'Não foi possível solicitar o link. Tente novamente.');
    } finally { setLoading(false); }
  }

  const back = <Link to="/login" state={{from}}>Voltar para o login</Link>;
  if (sent) return <AccountForm title="Confira seu e-mail" intro="Se o endereço estiver cadastrado, você receberá as instruções para alterar sua senha."
    footer={back}>Confira também a pasta de spam.</AccountForm>;

  return <AccountForm title={token ? 'Defina uma nova senha' : 'Recupere sua senha'}
    intro={token ? 'Escolha uma senha exclusiva para esta conta.' : 'Informe seu e-mail para receber o link de recuperação.'}
    loading={loading} onSubmit={submit} submit={token ? 'Atualizar senha' : 'Enviar link'} error={error}
    footer={<>{token && error && <a href="/recuperar-senha">Solicitar outro link</a>}{back}</>}>
    {token ? <NewPassword/> : <Field title="E-mail" type="email" name="email" autoComplete="email" placeholder="seu@email.com"/>}
  </AccountForm>;
}
