import Cookies from 'js-cookie';

// Este identificador não autentica sozinho. A credencial HttpOnly fica no navegador.
export const sessionHeader = 'X-LMS-Session';
const markerCookie = '__Host-lms_sid';
export const readSessionId = () => Cookies.get(markerCookie) || null;
export const clearMarker = () => Cookies.remove(markerCookie, {path:'/', secure:true});
export const hasLegacyCookie = () => document.cookie.split(';').some(item=>item.trimStart().startsWith('auth_token='));
export const clearLegacyCookie = () => Cookies.remove('auth_token', {path:'/'});

let active: string | null = null;
export const bindSession = (id: string | null) => { active = id; };
export const currentSession = () => active;
