import { forgetAccount } from '../utils/storage';
import axios, { type AxiosResponse } from 'axios';
import { mapLimited } from '../utils/parallel';
import { bindSession, clearMarker, currentSession, readSessionId, sessionHeader } from '../utils/webSession';
import {
  AuthResponse,
  CustomList,
  ActorList,
  Retrospective, ActivityPage, ActivityType, DashboardStats, RecommendationPage, RecommendationType, RecommendationSettings, Reaction,
  MediaBalance,
  RatedMovie,
  RatedSerie,
  RatedEpisode,
  RatedSeason,
  SimpleApiResponse,
  MovieCard,
  SerieCard,
  TmdbMovie,
  TmdbPage,
  TmdbPerson,
  TmdbPersonCredits,
  TmdbSeason,
  TmdbSerie,
  WatchedEpisode,
  WatchlistMovieItem,
  WatchlistSerieItem,
  WatchlistStatusResponse,
  FavoriteStatusResponse,
  FavoriteMovieItem,
  FavoriteSerieItem,
  FavoriteActorItem,
} from '../types';

export const apiClient = axios.create({
  timeout: 20_000,
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Apenas leituras simultâneas da mesma conta compartilham a resposta.
const pending = new Map<string, { sessionId:string|null; promise:Promise<AxiosResponse> }>();
function sharedGet<T>(path:string) {
  const sessionId = currentSession();
  const current = pending.get(path);
  if (current && current.sessionId === sessionId) return current.promise as Promise<AxiosResponse<T>>;
  const promise = apiClient.get<T>(path).finally(() => {
    if (pending.get(path)?.promise === promise) pending.delete(path);
  });
  pending.set(path, {sessionId, promise});
  return promise;
}

apiClient.interceptors.request.use((config) => {
  if (config.method !== 'get') pending.clear();
  const base = new URL(apiClient.defaults.baseURL || '/api', window.location.origin);
  const destination = new URL(apiClient.getUri(config), window.location.origin);
  if (destination.origin !== base.origin) throw new Error('Destino de API inválido');
  if (config.url?.startsWith('/auth/')) return config;
  if (config.method === 'get' && /^\/(movies|series)\//.test(config.url || '')) return config;
  const id = currentSession();
  if (id && readSessionId() !== id) throw new axios.CanceledError('Sessão alterada');
  if (id) config.headers.set(sessionHeader,id);
  return config;
});

apiClient.interceptors.response.use(
  response => {
    const sent = response.config.headers.get(sessionHeader);
    if (sent && !response.config.url?.startsWith('/auth/') &&
        (sent !== currentSession() || sent !== readSessionId())) {
      throw new axios.CanceledError('Sessão alterada');
    }
    return response;
  },
  (error) => {
    const sent = error.config?.headers?.get?.(sessionHeader);
    if (error.response?.status === 401 && sent && sent === currentSession() && sent === readSessionId()) {
      bindSession(null);
      clearMarker();
      forgetAccount();
      if (window.location.pathname !== '/login' && window.location.pathname !== '/cadastro') {
        window.location.replace('/login');
      }
    }
    return Promise.reject(error);
  }
);

const startSession = {headers:{[sessionHeader]:'start'}};
export const authApi = {
  login: (email: string, password: string) =>
    apiClient.post<AuthResponse>('/auth/login', { email, password }, startSession),
  register: (name: string, email: string, password: string) =>
    apiClient.post<AuthResponse>('/auth/register', { name, email, password }, startSession),
  migrate: (id: number) => apiClient.post<AuthResponse>('/auth/session/migrate', {id}, startSession),
  logout: (id: string) => apiClient.post('/auth/logout', {}, {headers:{[sessionHeader]:id}}),
  forgotPassword: async (email: string): Promise<{ data: SimpleApiResponse }> => {
    const res = await apiClient.post<SimpleApiResponse>('/auth/forgot-password', { email });
    return res;
  },
  resetPassword: async (payload: { token: string; newPassword: string }): Promise<{ data: SimpleApiResponse }> => {
    const res = await apiClient.post<SimpleApiResponse>('/auth/reset-password', payload);
    return res;
  },
};

// Só cartões públicos em memória. Nunca armazenamos a lista pessoal, erros ou ausências.
export const CARD_BATCH_SIZE = 40;
function catalogBatch<T extends MovieCard | SerieCard>(kind:'movies'|'series') {
  const cache = new Map<string, {card:T; expires:number}>();
  return async (ids:(number|string)[], signal?:AbortSignal) => {
    const unique = new Set(ids.map(String).filter(id => /^[1-9][0-9]{0,9}$/.test(id)));
    const data:Record<string,T> = {};
    const missing:string[] = [];
    const failed = new Set<string>();
    const now = Date.now();
    for (const id of unique) {
      const hit = cache.get(id);
      if (hit) cache.delete(id);
      if (hit && hit.expires > now) {
        data[id] = hit.card;
        cache.set(id,hit);
      }
      else missing.push(id);
    }
    const chunks:string[][] = [];
    for (let i=0; i<missing.length; i+=CARD_BATCH_SIZE) chunks.push(missing.slice(i,i+CARD_BATCH_SIZE));
    await mapLimited(chunks, 2, async chunk => {
      try {
        type Cards = {items:Record<string,T>; failed:string[]};
        // Durante o deploy o servidor anterior ainda pode devolver o mapa simples.
        const {data:body} = await apiClient.get<Cards | Record<string,T>>(
          '/'+kind+'/batch?view=card&ids='+chunk.join(','), {signal});
        if (signal?.aborted) return;
        const isCompact = (value:typeof body): value is Cards => 'items' in value && Array.isArray(value.failed);
        const compact = isCompact(body);
        const items = compact ? body.items : body;
        const errors = compact ? body.failed : [];
        for (const id of chunk) {
          if (errors.includes(id)) { failed.add(id); continue; }
          const card = items[id];
          if (!card || String(card.id) !== id) continue;
          data[id] = card;
          if (!compact) continue;
          cache.delete(id);
          cache.set(id, {card, expires:Date.now()+300_000});
          if (cache.size > 400) cache.delete(cache.keys().next().value!);
        }
      } catch {
        for (const id of chunk) failed.add(id);
      }
    }, signal);
    return {data, failed};
  };
}

// --- MOVIES API ---
export const movieApi = {
  getPopular: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbMovie>>(`/movies/popular?page=${page}`, {signal}),
  getNowPlaying: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbMovie>>(`/movies/now-playing?page=${page}`, {signal}),
  getTopRated: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbMovie>>(`/movies/top-rated?page=${page}`, {signal}),
  getUpcoming: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbMovie>>(`/movies/upcoming?page=${page}`, {signal}),
  search: async (query: string, page = 1, signal?:AbortSignal) =>
    apiClient.get<TmdbPage<TmdbMovie>>(`/movies/search?query=${encodeURIComponent(query)}&page=${page}`, {signal}),
  getDetails: async (id: number) => apiClient.get<TmdbMovie>(`/movies/${id}`),
  getRecommendations: async (id: number, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbMovie>>(`/movies/${id}/recommendations`, {signal}),
  getBatch: catalogBatch<MovieCard>('movies'),
};
export const moviesApi = movieApi;

// --- SERIES API ---
export const serieApi = {
  getPopular: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbSerie>>(`/series/popular?page=${page}`, {signal}),
  getAiringToday: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbSerie>>(`/series/airing-today?page=${page}`, {signal}),
  getOnTheAir: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbSerie>>(`/series/on-the-air?page=${page}`, {signal}),
  getTopRated: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbSerie>>(`/series/top-rated?page=${page}`, {signal}),
  search: async (query: string, page = 1, signal?:AbortSignal) =>
    apiClient.get<TmdbPage<TmdbSerie>>(`/series/search?query=${encodeURIComponent(query)}&page=${page}`, {signal}),
  getDetails: async (id: number) => apiClient.get<TmdbSerie>(`/series/${id}`),
  getSeasonDetails: async (id: number, seasonNumber: number, signal?:AbortSignal) =>
    apiClient.get<TmdbSeason>(`/series/${id}/season/${seasonNumber}`,{signal}),
  getRecommendations: async (id: number, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbSerie>>(`/series/${id}/recommendations`, {signal}),
  getBatch: catalogBatch<SerieCard>('series'),
};
export const seriesApi = serieApi;

export async function libraryCards(movieIds:(string|number)[], serieIds:(string|number)[], signal:AbortSignal, legacyFallback=true) {
  const [movies, series] = await Promise.all([
    movieApi.getBatch(movieIds,signal), serieApi.getBatch(serieIds,signal),
  ]);
  signal.throwIfAborted();
  const moviesBatch = movies.data;
  const seriesBatch = series.data;
  // Consulta o outro tipo apenas para dados legados ausentes de um lote válido.
  const missingSerieIds = !legacyFallback ? [] : serieIds.filter(id => !seriesBatch[id] && !series.failed.has(String(id)));
  const missingMovieIds = !legacyFallback ? [] : movieIds.filter(id => !moviesBatch[id] && !movies.failed.has(String(id)));
  const [movieFallback, seriesFallback] = await Promise.all([
    movieApi.getBatch(missingSerieIds,signal), serieApi.getBatch(missingMovieIds,signal),
  ]);
  signal.throwIfAborted();
  const fallbackMovies = movieFallback.data;
  const fallbackSeries = seriesFallback.data;
  const partial = [movies,series,movieFallback,seriesFallback].some(batch=>batch.failed.size>0);
  return {moviesBatch,seriesBatch,fallbackMovies,fallbackSeries,partial};
}

// --- ACTORS API ---
export const actorApi = {
  getPopular: async (page = 1, signal?:AbortSignal) => apiClient.get<TmdbPage<TmdbPerson>>(`/movies/person/popular?page=${page}`, { signal }),
  search: async (query: string, page = 1, signal?:AbortSignal) =>
    apiClient.get<TmdbPage<TmdbPerson>>(`/movies/person/search?query=${encodeURIComponent(query)}&page=${page}`, { signal }),
  getDetails: async (id: number, signal?:AbortSignal) => apiClient.get<TmdbPerson>(`/movies/person/${id}`,{signal}),
  getCredits: async (id: number, signal?:AbortSignal) => apiClient.get<TmdbPersonCredits>(`/movies/person/${id}/credits`,{signal}),
};
export const actorsApi = actorApi;

// --- FAVORITES API ---
export const favoriteApi = {
  getUserMovies: async () => sharedGet<FavoriteMovieItem[]>('/favorite/movie'),
  addMovie: async (movieId: number, favorite?: boolean) =>
    apiClient.post<FavoriteStatusResponse>('/favorite/movie', { movieId, favorite }),
  removeMovie: async (movieId: number) => apiClient.delete<SimpleApiResponse>(`/favorite/movie/${movieId}`),
  checkMovie: async (movieId: number) => apiClient.get<FavoriteStatusResponse>(`/favorite/movie/check/${movieId}`),

  getUserSeries: async () => sharedGet<FavoriteSerieItem[]>('/favorite/serie'),
  addSerie: async (serieId: number, favorite?: boolean) =>
    apiClient.post<FavoriteStatusResponse>('/favorite/serie', { serieId, favorite }),
  removeSerie: async (serieId: number) => apiClient.delete<SimpleApiResponse>(`/favorite/serie/${serieId}`),
  checkSerie: async (serieId: number) => apiClient.get<FavoriteStatusResponse>(`/favorite/serie/check/${serieId}`),

  getUserActors: async () => apiClient.get<FavoriteActorItem[]>('/favorite/actor'),
  addActor: async (actorId: number) => apiClient.post<FavoriteActorItem>('/favorite/actor', { actorId }),
  removeActor: async (actorId: number) => apiClient.delete<SimpleApiResponse>(`/favorite/actor/${actorId}`),
  checkActor: async (actorId: number) => apiClient.get<FavoriteStatusResponse>(`/favorite/actor/check/${actorId}`),
};
export const favoritesApi = favoriteApi;

// --- WATCHLIST API ---
export interface SerieRewatch {
  id:string;
  state:'ACTIVE'|'COMPLETED'|'CANCELLED';
  startedAt:string;
  endedAt:string|null;
  watchedCount:number;
}

export const watchlistApi = {
  rewatchHistory: (id:number, signal:AbortSignal) =>
    apiClient.get<SerieRewatch[]>('/watched/episodes/serie/'+id+'/rewatches',{signal}),
  getUserMovies: async () => sharedGet<WatchlistMovieItem[]>('/watchlist/movies'),
  getUserSeries: async () => sharedGet<WatchlistSerieItem[]>('/watchlist/series'),
  setMovieStatus: async (movieId: number, status: string) =>
    apiClient.patch<WatchlistStatusResponse>('/watchlist/movie/status', { movieId, status }),
  removeMovie: async (movieId: number) => apiClient.delete<SimpleApiResponse>(`/watchlist/movie/${movieId}`),
  checkMovie: async (movieId: number) => apiClient.get<WatchlistStatusResponse>(`/watchlist/movie/status/${movieId}`),

  setSerieStatus: async (serieId: number, status: string) =>
    apiClient.patch<WatchlistStatusResponse>('/watchlist/serie/status', { serieId, status }),
  removeSerie: async (serieId: number) => apiClient.delete<SimpleApiResponse>(`/watchlist/serie/${serieId}`),
  checkSerie: async (serieId: number) => apiClient.get<WatchlistStatusResponse>(`/watchlist/serie/status/${serieId}`),
};

// --- WATCHED EPISODES API ---
export const watchedEpisodeApi = {
  getWatchedEpisodes: async (serieId: number) =>
    apiClient.get<WatchedEpisode[]>(`/watchlist/watched-episodes/serie/${serieId}`),
  markWatched: async (payload: { serieId: number; seasonNumber: number; episodeNumber: number }) =>
    apiClient.post<WatchedEpisode>('/watchlist/watched-episodes', payload),
  unmarkWatched: async (serieId: number, seasonNumber: number, episodeNumber: number) =>
    apiClient.delete<SimpleApiResponse>(
      `/watchlist/watched-episodes?serieId=${serieId}&seasonNumber=${seasonNumber}&episodeNumber=${episodeNumber}`
    ),
};

// --- RATINGS API ---
export const ratingApi = {
  rateMovie: async (payload: {
    movieId: number;
    rating: number;
    title?: string;
    poster_path?: string | null;
    comment?: string;
    rewatchCount?: number;
  }) => apiClient.post<RatedMovie>('/rate/movie', payload),
  getMovieRating: async (movieId: number) => apiClient.get<RatedMovie>(`/rate/movie/${movieId}`),
  getUserMovieRatings: async () => sharedGet<RatedMovie[]>('/rate/movie/user'),
  deleteMovieRating: async (movieId: number) => apiClient.delete<SimpleApiResponse>(`/rate/movie/${movieId}`),

  rateSerie: async (payload: {
    serieId: number;
    rating: number;
    title?: string;
    poster_path?: string | null;
    comment?: string;
    rewatchCount?: number;
  }) => apiClient.post<RatedSerie>('/rate/serie', payload),
  getSerieRating: async (serieId: number) => apiClient.get<RatedSerie>(`/rate/serie/${serieId}`),
  getUserSerieRatings: async () => sharedGet<RatedSerie[]>('/rate/serie/user'),
  deleteSerieRating: async (serieId: number) => apiClient.delete<SimpleApiResponse>(`/rate/serie/${serieId}`),

  rateEpisode: async (payload: {
    serieId: number | string;
    seasonNumber: number;
    episodeNumber: number;
    rating: number;
    comment?: string;
  }) => apiClient.post<RatedEpisode>('/rate/episode', payload),
  getUserEpisodeRatings: async () => sharedGet<RatedEpisode[]>('/rate/episodes'),
  getSeasonEpisodeRatings: async (serieId: number, seasonNumber: number) =>
    apiClient.get<RatedEpisode[]>(`/rate/episode/serie/${serieId}/season/${seasonNumber}`),
  deleteEpisodeRating: async (serieId: number | string, seasonNumber: number, episodeNumber: number) =>
    apiClient.delete<SimpleApiResponse>(`/rate/episode/serie/${serieId}/season/${seasonNumber}/episode/${episodeNumber}`),

  rateSeason: async (payload: {
    serieId: number | string;
    seasonNumber: number;
    rating: number;
    comment?: string;
  }) => apiClient.post<RatedSeason>('/rate/seasons', { ...payload, serieId: String(payload.serieId) }),
  getSerieSeasonRatings: async (serieId: number | string) =>
    apiClient.get<RatedSeason[]>(`/rate/seasons/serie/${serieId}`),
  getSeasonRating: async (serieId: number | string, seasonNumber: number) =>
    apiClient.get<RatedSeason | null>(`/rate/seasons/serie/${serieId}/season/${seasonNumber}`),
  deleteSeasonRating: async (serieId: number | string, seasonNumber: number) =>
    apiClient.delete<SimpleApiResponse>(`/rate/seasons/serie/${serieId}/season/${seasonNumber}`),
};
export const ratingsApi = ratingApi;

// --- CUSTOM LISTS API ---
export const customListApi = {
  getUserLists: async () => apiClient.get<CustomList[]>('/favorite/custom-lists'),
  getList: async (id: number) => apiClient.get<CustomList>(`/favorite/custom-lists/${id}`),
  createList: async (payload: { name: string; description?: string }) =>
    apiClient.post<CustomList>('/favorite/custom-lists', payload),
  updateList: async (id: number, payload: { name: string; description?: string }) =>
    apiClient.put<CustomList>(`/favorite/custom-lists/${id}`, payload),
  deleteList: async (id: number) => apiClient.delete<SimpleApiResponse>(`/favorite/custom-lists/${id}`),
  addItem: async (listId: number, payload: {
    id: string | number;
    type: 'movie' | 'serie' | 'MOVIE' | 'SERIE';
    title?: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    voteAverage?: number;
    releaseYear?: string;
  }) => {
    const formatted = {
      id: String(payload.id),
      type: payload.type.toLowerCase(),
      title: payload.title,
      posterPath: payload.posterPath,
      backdropPath: payload.backdropPath,
      voteAverage: payload.voteAverage,
      releaseYear: payload.releaseYear,
    };
    return apiClient.post<CustomList>(`/favorite/custom-lists/${listId}/items`, formatted);
  },
  removeItem: async (listId: number, mediaId: number | string, mediaType: 'movie' | 'serie' | 'MOVIE' | 'SERIE') =>
    apiClient.delete<SimpleApiResponse>(`/favorite/custom-lists/${listId}/items?mediaId=${encodeURIComponent(mediaId)}&mediaType=${encodeURIComponent(mediaType.toLowerCase())}`),
};
export const customListsApi = customListApi;

// --- ACTOR LISTS API ---
export const actorListApi = {
  getUserLists: async (signal?:AbortSignal) => apiClient.get<ActorList[]>('/favorite/actor-lists',{signal}),
  getList: async (id: number) => apiClient.get<ActorList>(`/favorite/actor-lists/${id}`),
  createList: async (payload: { name: string; description?: string }) =>
    apiClient.post<ActorList>('/favorite/actor-lists', payload),
  updateList: async (id: number, payload: { name: string; description?: string }) =>
    apiClient.put<ActorList>(`/favorite/actor-lists/${id}`, payload),
  deleteList: async (id: number) => apiClient.delete<SimpleApiResponse>(`/favorite/actor-lists/${id}`),
  addActor: async (
    listId: number,
    actorId: number,
    details?: { name?: string; profilePath?: string | null; department?: string }
  ) =>
    apiClient.post<ActorList>(`/favorite/actor-lists/${listId}/items`, {
      actorId: String(actorId),
      name: details?.name,
      profilePath: details?.profilePath,
      department: details?.department,
    }),
  removeActor: async (listId: number, actorId: number | string) =>
    apiClient.delete<SimpleApiResponse>(`/favorite/actor-lists/${listId}/items/${actorId}`),
};
export const actorListsApi = actorListApi;

// --- DASHBOARD & STATS API ---
export const recommendationApi = {
  saveGenres: (type:RecommendationType, levels:RecommendationSettings['genres']) =>
    apiClient.put<RecommendationSettings>('/rate/recommendations/genres', levels, {params:{type}}),
  react: (type:RecommendationType, reaction:Reaction) =>
    apiClient.put<RecommendationSettings>('/rate/recommendations/feedback', reaction, {params:{type}}),
  get: (type: RecommendationType, page: number, seed: number, signal: AbortSignal) =>
    apiClient.get<RecommendationPage>('/rate/recommendations', {params:{type,page,seed},signal}),
};

export const dashboardApi = {
  getRetrospective: (year: number | undefined, signal: AbortSignal) =>
    apiClient.get<Retrospective>('/rate/dashboard/retrospective', {params:{year},signal}),
  getHistory: (year: number | undefined, type: ActivityType | 'all', cursor: string | undefined, signal: AbortSignal) =>
    apiClient.get<ActivityPage>('/rate/dashboard/history', {params:{year,type,cursor},signal}),
  getStats: (year: number | undefined, signal: AbortSignal) =>
    apiClient.get<DashboardStats>('/rate/dashboard/stats', {params:{year}, signal}),
};

export const mediaStatsApi = {
  getBalance: async () => apiClient.get<MediaBalance>('/rate/media-balance'),
};
