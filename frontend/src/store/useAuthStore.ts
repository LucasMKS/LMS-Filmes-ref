import { create } from 'zustand';
import { bindSession, clearLegacyCookie, clearMarker, hasLegacyCookie, readSessionId } from '../utils/webSession';
import { User, AuthResponse } from '../types';
import { preferences, temporary, forgetAccount } from '../utils/storage';
import { authApi } from '../services/api';
import { useUserRatingsStore } from './useUserRatingsStore';
import { useFavoritesStore } from './useFavoritesStore';
import { useWatchlistStore } from './useWatchlistStore';

interface AuthState {
  user: User | null;
  sessionId: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: Partial<User>) => void;
}

const getInitialAuth = () => {
  preferences.removeItem('auth_token');
  const sessionId = readSessionId();
  for (const key of ['lms_fav_movies','lms_fav_series','lms_watchlist_movies','lms_watchlist_series','lms_watchlist_series_statuses']) {
    preferences.removeItem(key);
  }
  for (const key of ['lms_fav_cached_movies','lms_fav_cached_series']) temporary.removeItem(key);
  if (!sessionId && !hasLegacyCookie()) forgetAccount();
  const storedUser = preferences.getItem('user_data');
  if (sessionId && storedUser) {
    try {
      const user:User = JSON.parse(storedUser);
      if (user?.id == null) throw new Error('Conta ausente');
      bindSession(sessionId);
      return { sessionId, user, isAuthenticated: true };
    } catch {
      return { sessionId: null, user: null, isAuthenticated: false };
    }
  }
  return { sessionId: null, user: null, isAuthenticated: false };
};

export class SessionError extends Error {}

function saveSession(response: AuthResponse) {
  const {id, name, email, nickname, role} = response;
  const sessionId = readSessionId();
  if (id == null) throw new Error('Sessão incompleta');
  const user: User = {id, name, email, nickname, role};
  if (!sessionId || !preferences.setItem('user_data',JSON.stringify(user))) {
    if (sessionId) void authApi.logout(sessionId).catch(()=>{});
    bindSession(null);
    clearMarker();
    forgetAccount();
    throw new SessionError('Permita cookies e armazenamento local para entrar.');
  }
  bindSession(sessionId);
  return {sessionId, user, isAuthenticated:true};
}

export const useAuthStore = create<AuthState>((set,get) => ({
  ...getInitialAuth(),
  login: async (email, password) => {
    const res = await authApi.login(email, password);
    set(saveSession(res.data));
  },
  register: async (name, email, password) => {
    const res = await authApi.register(name, email, password);
    set(saveSession(res.data));
  },

  logout: async () => {
    const id = get().sessionId;
    if (id && id !== readSessionId()) {
      window.location.reload();
      return;
    }
    const closing = id ? authApi.logout(id) : undefined;
    bindSession(null);
    clearMarker();
    clearLegacyCookie();
    forgetAccount();
    set({ sessionId: null, user: null, isAuthenticated: false });
    useUserRatingsStore.getState().clearRatings();
    useFavoritesStore.getState().clearFavorites();
    useWatchlistStore.getState().clearWatchlist();
    await closing;
  },

  updateUser: (fields) =>
    set((state) => {
      if (!state.user) return state;
      const updated = { ...state.user, ...fields };
      preferences.setItem('user_data', JSON.stringify(updated));
      return { user: updated };
    }),
}));

// Só a primeira abertura de uma instalação antiga precisa desta troca.
// A API recebe o cookie anterior automaticamente e mantém o vencimento original.
export async function migrateLegacySession() {
  if (readSessionId() || !hasLegacyCookie()) return;
  try {
    const previous = JSON.parse(preferences.getItem('user_data') || 'null');
    if (!Number.isSafeInteger(previous?.id) || previous.id <= 0) return;
    const {data} = await authApi.migrate(previous.id);
    useAuthStore.setState(saveSession(data));
  } catch {
    // A tela de login continua acessível se a sessão antiga não for válida.
  } finally {
    clearLegacyCookie();
    if (!readSessionId()) forgetAccount();
  }
}
