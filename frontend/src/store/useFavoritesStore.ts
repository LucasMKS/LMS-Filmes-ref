import type { FavoriteMovieItem, FavoriteSerieItem } from '../types';
import { create } from 'zustand';
import { favoriteApi } from '../services/api';

interface FavoritesState {
  favoriteMovieIds: Set<number>;
  favoriteSerieIds: Set<number>;
  isLoaded: boolean;
  isLoading: boolean;
  applySnapshot: (movies: FavoriteMovieItem[], series: FavoriteSerieItem[]) => void;
  fetchFavorites: (force?: boolean) => Promise<void>;
  isFavorite: (id: number, type: 'movie' | 'serie') => boolean;
  toggleFavorite: (id: number, type: 'movie' | 'serie') => Promise<boolean>;
  setMovieFavorite: (id: number, isFav: boolean) => void;
  setSerieFavorite: (id: number, isFav: boolean) => void;
  clearFavorites: () => void;
}

let generation = 0;

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  favoriteMovieIds: new Set<number>(),
  favoriteSerieIds: new Set<number>(),
  isLoaded: false,
  isLoading: false,

  fetchFavorites: async (force = false) => {
    if (get().isLoading) return;
    if (get().isLoaded && !force) return;

    const session = generation;
    set({ isLoading: true });
    try {
      const [moviesRes, seriesRes] = await Promise.all([
        favoriteApi.getUserMovies().catch(() => ({ data: [] })),
        favoriteApi.getUserSeries().catch(() => ({ data: [] })),
      ]);
      if (session !== generation) return;

      get().applySnapshot(moviesRes.data || [], seriesRes.data || []);
    } catch {
      if (session === generation) set({ isLoading: false });
    }
  },

  applySnapshot: (movies, series) => {
    const movieIds = new Set<number>();
    movies.forEach((m: any) => {
      const id = Number(m.movieId || m.id);
      if (id && (m.isFavorite == null || m.isFavorite || m.favorite == null || m.favorite)) {
        movieIds.add(id);
      }
    });

    const serieIds = new Set<number>();
    series.forEach((s: any) => {
      const id = Number(s.serieId || s.id);
      if (id && (s.isFavorite == null || s.isFavorite || s.favorite == null || s.favorite)) {
        serieIds.add(id);
      }
    });


    set({
      favoriteMovieIds: movieIds,
      favoriteSerieIds: serieIds,
      isLoaded: true,
      isLoading: false,
    });
  },

  isFavorite: (id: number, type: 'movie' | 'serie') => {
    return type === 'movie'
      ? get().favoriteMovieIds.has(Number(id))
      : get().favoriteSerieIds.has(Number(id));
  },

  toggleFavorite: async (id: number, type: 'movie' | 'serie') => {
    const numId = Number(id);
    const session = generation;
    const currentlyFav = get().isFavorite(numId, type);
    const nextState = !currentlyFav;

    // Optimistic update
    if (type === 'movie') {
      get().setMovieFavorite(numId, nextState);
    } else {
      get().setSerieFavorite(numId, nextState);
    }

    try {
      if (type === 'movie') {
        const res = await favoriteApi.addMovie(numId, nextState);
        if (session !== generation) return false;
        const actualFav = (res.data as any).isFavorite ?? (res.data as any).favorite ?? nextState;
        get().setMovieFavorite(numId, actualFav);
        return actualFav;
      } else {
        const res = await favoriteApi.addSerie(numId, nextState);
        if (session !== generation) return false;
        const actualFav = (res.data as any).isFavorite ?? (res.data as any).favorite ?? nextState;
        get().setSerieFavorite(numId, actualFav);
        return actualFav;
      }
    } catch (e) {
      // Revert on error
      if (session !== generation) throw e;
      if (type === 'movie') {
        get().setMovieFavorite(numId, currentlyFav);
      } else {
        get().setSerieFavorite(numId, currentlyFav);
      }
      throw e;
    }
  },

  setMovieFavorite: (id: number, isFav: boolean) =>
    set((state) => {
      const next = new Set(state.favoriteMovieIds);
      if (isFav) next.add(Number(id));
      else next.delete(Number(id));
      return { favoriteMovieIds: next };
    }),

  setSerieFavorite: (id: number, isFav: boolean) =>
    set((state) => {
      const next = new Set(state.favoriteSerieIds);
      if (isFav) next.add(Number(id));
      else next.delete(Number(id));
      return { favoriteSerieIds: next };
    }),

  clearFavorites: () => {
    generation++;
    try {
      localStorage.removeItem('lms_fav_movies');
      localStorage.removeItem('lms_fav_series');
    } catch {}
    set({
      favoriteMovieIds: new Set<number>(),
      favoriteSerieIds: new Set<number>(),
      isLoaded: false,
      isLoading: false,
    });
  },
}));
