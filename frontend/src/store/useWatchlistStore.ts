import { create } from 'zustand';
import { watchlistApi } from '../services/api';

interface WatchlistState {
  watchlistMovieIds: Set<number>;
  watchlistSerieIds: Set<number>;
  serieStatuses: Record<number, string>;
  isLoaded: boolean;
  isLoading: boolean;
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

const getStoredIds = (key: string): Set<number> => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set<number>();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set<number>(parsed.map(Number).filter(Boolean));
    }
  } catch {}
  return new Set<number>();
};

const saveStoredIds = (key: string, setIds: Set<number>) => {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(setIds)));
  } catch {}
};

const getStoredStatuses = (key: string): Record<number, string> => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<number, string>;
    }
  } catch {}
  return {};
};

const saveStoredStatuses = (key: string, statuses: Record<number, string>) => {
  try {
    localStorage.setItem(key, JSON.stringify(statuses));
  } catch {}
};

export const useWatchlistStore = create<WatchlistState>((set, get) => ({
  watchlistMovieIds: getStoredIds('lms_watchlist_movies'),
  watchlistSerieIds: getStoredIds('lms_watchlist_series'),
  serieStatuses: getStoredStatuses('lms_watchlist_series_statuses'),
  isLoaded: false,
  isLoading: false,

  fetchWatchlist: async (force = false) => {
    if (get().isLoading) return;
    if (get().isLoaded && !force) return;

    set({ isLoading: true });
    try {
      const [moviesRes, seriesRes] = await Promise.all([
        watchlistApi.getUserMovies().catch(() => ({ data: [] })),
        watchlistApi.getUserSeries().catch(() => ({ data: [] })),
      ]);

      const movieIds = new Set<number>();
      (moviesRes.data || []).forEach((m: any) => {
        const id = Number(m.movieId || m.id);
        if (id) movieIds.add(id);
      });

      const serieIds = new Set<number>();
      const serieStatuses: Record<number, string> = {};
      (seriesRes.data || []).forEach((s: any) => {
        const id = Number(s.serieId || s.id);
        if (id) {
          serieIds.add(id);
          serieStatuses[id] = String(s.status || 'PLAN_TO_WATCH').toUpperCase();
        }
      });

      saveStoredIds('lms_watchlist_movies', movieIds);
      saveStoredIds('lms_watchlist_series', serieIds);
      saveStoredStatuses('lms_watchlist_series_statuses', serieStatuses);

      set({
        watchlistMovieIds: movieIds,
        watchlistSerieIds: serieIds,
        serieStatuses,
        isLoaded: true,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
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

  toggleWatchlist: async (id: number, type: 'movie' | 'serie') => {
    const numId = Number(id);
    const currentlyIn = get().inWatchlist(numId, type);
    const prevStatus = type === 'serie' ? get().serieStatuses[numId] : undefined;
    const nextState = !currentlyIn;

    // Optimistic update
    if (type === 'movie') {
      get().setMovieWatchlist(numId, nextState);
    } else {
      get().setSerieWatchlist(numId, nextState, nextState ? 'PLAN_TO_WATCH' : null);
    }

    try {
      if (currentlyIn) {
        if (type === 'movie') {
          await watchlistApi.removeMovie(numId);
        } else {
          await watchlistApi.removeSerie(numId);
        }
        return false;
      } else {
        if (type === 'movie') {
          await watchlistApi.setMovieStatus(numId, 'PLANNING');
        } else {
          await watchlistApi.setSerieStatus(numId, 'PLANNING');
        }
        return true;
      }
    } catch (e) {
      // Revert on error
      if (type === 'movie') {
        get().setMovieWatchlist(numId, currentlyIn);
      } else {
        get().setSerieWatchlist(numId, currentlyIn, prevStatus ?? null);
      }
      throw e;
    }
  },

  setSerieTrackingStatus: async (id: number, status: 'PLAN_TO_WATCH' | 'WATCHING' | 'COMPLETED') => {
    const numId = Number(id);
    const prevIn = get().watchlistSerieIds.has(numId);
    const prevStatus = get().serieStatuses[numId] ?? null;

    get().setSerieWatchlist(numId, true, status);
    try {
      await watchlistApi.setSerieStatus(numId, status);
    } catch (e) {
      get().setSerieWatchlist(numId, prevIn, prevStatus);
      throw e;
    }
  },

  setMovieWatchlist: (id: number, inList: boolean) =>
    set((state) => {
      const next = new Set(state.watchlistMovieIds);
      if (inList) next.add(Number(id));
      else next.delete(Number(id));
      saveStoredIds('lms_watchlist_movies', next);
      return { watchlistMovieIds: next };
    }),

  setSerieWatchlist: (id: number, inList: boolean, status?: string | null) =>
    set((state) => {
      const numId = Number(id);
      const next = new Set(state.watchlistSerieIds);
      const nextStatuses = { ...state.serieStatuses };
      if (inList) {
        next.add(numId);
        nextStatuses[numId] = status ? String(status).toUpperCase() : (nextStatuses[numId] || 'PLAN_TO_WATCH');
      } else {
        next.delete(numId);
        delete nextStatuses[numId];
      }
      saveStoredIds('lms_watchlist_series', next);
      saveStoredStatuses('lms_watchlist_series_statuses', nextStatuses);
      return { watchlistSerieIds: next, serieStatuses: nextStatuses };
    }),

  markSerieCompleted: (id: number) => {
    get().setSerieWatchlist(Number(id), true, 'COMPLETED');
  },

  removeMovieWatchlist: (id: number) => {
    const numId = Number(id);
    watchlistApi.removeMovie(numId).catch(() => {});
    set((state) => {
      const next = new Set(state.watchlistMovieIds);
      next.delete(numId);
      saveStoredIds('lms_watchlist_movies', next);
      return { watchlistMovieIds: next };
    });
  },

  removeSerieWatchlist: (id: number) => {
    const numId = Number(id);
    watchlistApi.removeSerie(numId).catch(() => {});
    set((state) => {
      const next = new Set(state.watchlistSerieIds);
      const nextStatuses = { ...state.serieStatuses };
      next.delete(numId);
      delete nextStatuses[numId];
      saveStoredIds('lms_watchlist_series', next);
      saveStoredStatuses('lms_watchlist_series_statuses', nextStatuses);
      return { watchlistSerieIds: next, serieStatuses: nextStatuses };
    });
  },

  clearWatchlist: () => {
    try {
      localStorage.removeItem('lms_watchlist_movies');
      localStorage.removeItem('lms_watchlist_series');
      localStorage.removeItem('lms_watchlist_series_statuses');
    } catch {}
    set({
      watchlistMovieIds: new Set<number>(),
      watchlistSerieIds: new Set<number>(),
      serieStatuses: {},
      isLoaded: false,
      isLoading: false,
    });
  },
}));
