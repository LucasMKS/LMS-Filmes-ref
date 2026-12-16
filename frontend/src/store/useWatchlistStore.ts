import { create } from 'zustand';
import type { WatchlistMovieItem, WatchlistSerieItem } from '../types';
import { watchlistApi } from '../services/api';

interface WatchlistState {
  watchlistMovieIds: Set<number>;
  pendingMovieIds: Set<number>;
  watchlistSerieIds: Set<number>;
  serieStatuses: Record<number, string>;
  isLoaded: boolean;
  isLoading: boolean;
  applySnapshot: (movies: WatchlistMovieItem[], series: WatchlistSerieItem[]) => void;
  fetchWatchlist: (force?: boolean) => Promise<void>;
  inWatchlist: (id: number, type: 'movie' | 'serie') => boolean;
  getSerieStatus: (id: number) => string | null;
  toggleWatchlist: (id: number, type: 'movie' | 'serie') => Promise<boolean>;
  setSerieTrackingStatus: (id: number, status: 'PLAN_TO_WATCH' | 'WATCHING' | 'COMPLETED') => Promise<void>;
  setMovieWatchlist: (id: number, inList: boolean) => void;
  setSerieWatchlist: (id: number, inList: boolean, status?: string | null) => void;
  markSerieCompleted: (id: number) => void;
  removeMovieWatchlist: (id: number) => void;
  removeSerieWatchlist: (id: number) => void;
  clearWatchlist: () => void;
}

// A resposta de uma sessão anterior nunca deve substituir a da conta atual.
let session = 0;
let revision = 0;
export const useWatchlistStore = create<WatchlistState>((set, get) => ({
  watchlistMovieIds: new Set<number>(),
  pendingMovieIds: new Set<number>(),
  watchlistSerieIds: new Set<number>(),
  serieStatuses: {},
  isLoaded: false,
  isLoading: false,

  fetchWatchlist: async (force = false) => {
    if (get().isLoading) return;
    if (get().isLoaded && !force) return;

    const started = revision;
    const account = session;
    set({ isLoading: true });
    try {
      const [movies, series] = await Promise.all([watchlistApi.getUserMovies(), watchlistApi.getUserSeries()]);
      if (account !== session) return;
      if (started !== revision) {
        set({ isLoading: false });
        return get().fetchWatchlist(true);
      }
      get().applySnapshot(movies.data, series.data);
    } catch {
      if (account === session) set({ isLoading: false });
    }
  },

  applySnapshot: (movies, series) => {
    const serieStatuses: Record<number, string> = {};
    for (const item of series) {
      if (item.status !== 'DROPPED') serieStatuses[Number(item.serieId)] = item.status || 'PLAN_TO_WATCH';
    }
    set({
      pendingMovieIds: new Set(movies.filter(item =>
        ['PLAN_TO_WATCH','PLANNING','WATCHING'].includes(item.status)
      ).map(item=>Number(item.movieId))),
      watchlistMovieIds: new Set(movies.map(item => Number(item.movieId))),
      watchlistSerieIds: new Set(Object.keys(serieStatuses).map(Number)),
      serieStatuses, isLoaded: true, isLoading: false,
    });
  },

  inWatchlist: (id: number, type: 'movie' | 'serie') => {
    return type === 'movie'
      ? get().watchlistMovieIds.has(Number(id))
      : get().watchlistSerieIds.has(Number(id));
  },

  getSerieStatus: (id: number) => {
    const numId = Number(id);
    if (!get().watchlistSerieIds.has(numId)) return null;
    return get().serieStatuses[numId] || 'PLAN_TO_WATCH';
  },

  toggleWatchlist: async (id, type) => {
    const key = Number(id);
    const account = session;
    const remove = get().inWatchlist(key, type);
    if (type === 'serie' && !remove) {
      await get().setSerieTrackingStatus(key, 'PLAN_TO_WATCH');
      return get().inWatchlist(key, type);
    }
    if (type === 'movie') {
      if (remove) await watchlistApi.removeMovie(key);
      else await watchlistApi.setMovieStatus(key, 'PLAN_TO_WATCH');
      if (account === session) get().setMovieWatchlist(key, !remove);
    } else {
      await watchlistApi.removeSerie(key);
      if (account === session) get().removeSerieWatchlist(key);
    }
    return !remove;
  },

  setSerieTrackingStatus: async (id, status) => {
    const account = session;
    const { data } = await watchlistApi.setSerieStatus(Number(id), status);
    if (account === session) get().setSerieWatchlist(id, data.isWatchlist ?? !!data.status, data.status);
  },

  setMovieWatchlist: (id, inList) => set(state => {
    revision++;
    const next = new Set(state.watchlistMovieIds);
    const pending = new Set(state.pendingMovieIds);
    for (const ids of [next,pending]) {
      if (inList) ids.add(Number(id));
      else ids.delete(Number(id));
    }
    return { watchlistMovieIds: next, pendingMovieIds: pending };
  }),

  setSerieWatchlist: (id, inList, status) => set(state => {
    revision++;
    const next = new Set(state.watchlistSerieIds);
    const statuses = { ...state.serieStatuses };
    if (inList && status !== 'DROPPED') {
      next.add(Number(id));
      statuses[id] = status || 'PLAN_TO_WATCH';
    } else {
      next.delete(Number(id));
      delete statuses[id];
    }
    return { watchlistSerieIds: next, serieStatuses: statuses };
  }),

  markSerieCompleted: (id: number) => {
    get().setSerieWatchlist(Number(id), true, 'COMPLETED');
  },

  removeMovieWatchlist: id => get().setMovieWatchlist(id, false),
  removeSerieWatchlist: id => get().setSerieWatchlist(id, false),

  clearWatchlist: () => {
    session++;
    revision++;
    try {
      localStorage.removeItem('lms_watchlist_movies');
      localStorage.removeItem('lms_watchlist_series');
      localStorage.removeItem('lms_watchlist_series_statuses');
    } catch {}
    set({
      watchlistMovieIds: new Set<number>(),
      pendingMovieIds: new Set<number>(),
      watchlistSerieIds: new Set<number>(),
      serieStatuses: {},
      isLoaded: false,
      isLoading: false,
    });
  },
}));
