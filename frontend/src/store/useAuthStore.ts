import { create } from 'zustand';
import Cookies from 'js-cookie';
import { User, AuthResponse } from '../types';
import { preferences, temporary, forgetAccount } from '../utils/storage';
import { authApi } from '../services/api';
import { useUserRatingsStore } from './useUserRatingsStore';
import { useFavoritesStore } from './useFavoritesStore';
import { useWatchlistStore } from './useWatchlistStore';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
}

const getInitialAuth = () => {
  preferences.removeItem('auth_token');
  const token = Cookies.get('auth_token');
  for (const key of ['lms_fav_movies','lms_fav_series','lms_watchlist_movies','lms_watchlist_series','lms_watchlist_series_statuses']) {
    preferences.removeItem(key);
  }
  for (const key of ['lms_fav_cached_movies','lms_fav_cached_series']) temporary.removeItem(key);
  if (!token) forgetAccount();
  const storedUser = preferences.getItem('user_data');
  if (token && storedUser) {
    try {
      const user:User = JSON.parse(storedUser);
      if (user?.id == null) throw new Error('Conta ausente');
      return { token, user, isAuthenticated: true };
    } catch {
      return { token: null, user: null, isAuthenticated: false };
    }
  }
  return { token: null, user: null, isAuthenticated: false };
};

export class SessionError extends Error {}

function saveSession(response: AuthResponse) {
  const {token, id, name, email, nickname, role} = response;
  if (!token || id == null) throw new Error('Sessão incompleta');
  const user: User = {id, name, email, nickname, role};
  Cookies.set('auth_token', token, { expires:7, path:'/', sameSite:'lax', secure:location.protocol === 'https:' });
  if (Cookies.get('auth_token') !== token || !preferences.setItem('user_data',JSON.stringify(user))) {
    Cookies.remove('auth_token', {path:'/'});
    forgetAccount();
    throw new SessionError('Permita cookies e armazenamento local para entrar.');
  }
  return {token, user, isAuthenticated:true};
}

export const useAuthStore = create<AuthState>((set) => ({
  ...getInitialAuth(),
  login: async (email, password) => {
    const res = await authApi.login(email, password);
    set(saveSession(res.data));
  },
  register: async (name, email, password) => {
    const res = await authApi.register(name, email, password);
    set(saveSession(res.data));
  },

  logout: () => {
    Cookies.remove('auth_token', { path: '/' });
    forgetAccount();
    set({ token: null, user: null, isAuthenticated: false });
    useUserRatingsStore.getState().clearRatings();
    useFavoritesStore.getState().clearFavorites();
    useWatchlistStore.getState().clearWatchlist();
  },

  updateUser: (fields) =>
    set((state) => {
      if (!state.user) return state;
      const updated = { ...state.user, ...fields };
      preferences.setItem('user_data', JSON.stringify(updated));
      return { user: updated };
    }),
}));
