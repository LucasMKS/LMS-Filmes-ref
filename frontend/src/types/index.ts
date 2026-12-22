export interface User {
  id: number;
  name: string;
  email: string;
  nickname?: string;
  role?: string;
}

export interface AuthResponse {
  id: number;
  name: string;
  email: string;
  nickname?: string;
  role?: string;
  message?: string;
}

export interface SimpleApiResponse {
  success: boolean;
  message: string;
}

export interface TmdbPage<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbCast {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
}

export interface TmdbCrew {
  id: number;
  name: string;
  job: string;
  department: string;
  profile_path: string | null;
}

export interface TmdbVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
}

export interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string;
}

export interface TmdbProviderRegion {
  link?: string;
  flatrate?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
}

export type MovieCard = Pick<TmdbMovie, 'id'|'title'|'poster_path'|'release_date'|'vote_average'|'genre_ids'>;
export type SerieCard = Pick<TmdbSerie, 'id'|'name'|'poster_path'|'backdrop_path'|'first_air_date'|'vote_average'|'genre_ids'>;

export interface TmdbMovie {
  id: number;
  title: string;
  original_title?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  runtime?: number;
  vote_average: number;
  vote_count: number;
  tagline?: string;
  genres?: TmdbGenre[];
  genre_ids?: number[];
  credits?: {
    cast: TmdbCast[];
    crew: TmdbCrew[];
  };
  videos?: {
    results: TmdbVideo[];
  };
  'watch/providers'?: {
    results: Record<string, TmdbProviderRegion>;
  };
  recommendations?: TmdbPage<TmdbMovie>;
}

export type TmdbMovieDetail = TmdbMovie;

export interface TmdbSeasonSummary {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  season_number: number;
  episode_count: number;
  air_date?: string;
  vote_average?: number;
}

export interface TmdbSerie {
  id: number;
  name: string;
  original_name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  last_air_date?: string;
  number_of_episodes?: number;
  number_of_seasons?: number;
  vote_average: number;
  vote_count: number;
  tagline?: string;
  status?: string;
  genres?: TmdbGenre[];
  genre_ids?: number[];
  seasons?: TmdbSeasonSummary[];
  credits?: {
    cast: TmdbCast[];
    crew: TmdbCrew[];
  };
  videos?: {
    results: TmdbVideo[];
  };
  'watch/providers'?: {
    results: Record<string, TmdbProviderRegion>;
  };
  created_by?: { id: number; name: string }[];
  networks?: { id: number; name: string; logo_path?: string }[];
  production_companies?: { id: number; name: string; logo_path?: string }[];
  homepage?: string;
  recommendations?: TmdbPage<TmdbSerie>;
}

export type TmdbSerieDetail = TmdbSerie;

export interface TmdbEpisode {
  id: number;
  name: string;
  overview: string;
  still_path: string | null;
  season_number: number;
  episode_number: number;
  vote_average: number;
  vote_count: number;
  air_date?: string;
  runtime?: number;
}

export interface TmdbSeason {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  season_number: number;
  episodes: TmdbEpisode[];
  air_date?: string;
  vote_average: number;
}

export type SeasonDetail = TmdbSeason;

export interface TmdbPerson {
  id: number;
  name: string;
  original_name?: string;
  profile_path: string | null;
  known_for_department?: string;
  popularity?: number;
  biography?: string;
  birthday?: string;
  deathday?: string | null;
  place_of_birth?: string;
  gender?: number;
  known_for?: TmdbMovie[];
}

export type TmdbPersonDetail = TmdbPerson;

export interface TmdbCreditItem {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  media_type: 'movie' | 'tv';
  vote_average: number;
  vote_count: number;
  character?: string;
  overview: string;
  genre_ids?: number[];
  popularity?: number;
}

export interface TmdbPersonCredits {
  id: number;
  cast: TmdbCreditItem[];
  crew: TmdbCreditItem[];
}

export type WatchlistStatus = 'PLAN_TO_WATCH' | 'PLANNING' | 'WATCHING' | 'COMPLETED' | 'DROPPED';

export interface WatchlistStatusResponse {
  isWatchlist?: boolean;
  status: string | null;
}

export interface FavoriteStatusResponse {
  isFavorite: boolean;
}

export interface RatedMovie {
  id: number;
  movieId: number;
  userId?: number;
  rating: number;
  comment?: string;
  rewatchCount?: number;
  ratedAt: string;
}

export type RatingMovieResponse = RatedMovie;

export interface RatedSerie {
  id: number;
  serieId: number;
  userId?: number;
  rating: number;
  comment?: string;
  rewatchCount?: number;
  ratedAt: string;
}

export type RatingSerieResponse = RatedSerie;

export interface RatedEpisode {
  id: number;
  serieId: number | string;
  seasonNumber: number;
  episodeNumber: number;
  rating: number;
  comment?: string;
  ratedAt?: string;
  createdAt?: string;
}

export type EpisodeRatingResponse = RatedEpisode;

export interface RatedSeason {
  id: number;
  serieId: number | string;
  seasonNumber: number;
  rating: number;
  comment?: string;
  createdAt?: string;
  modifiedAt?: string;
}

export type SeasonRatingResponse = RatedSeason;

export interface WatchedEpisode {
  id: number;
  userId?: string | number;
  serieId: number;
  seasonNumber: number;
  episodeNumber: number;
  watchedAt?: string;
}

export interface WatchlistMovieItem {
  id: number;
  userId?: number;
  movieId: number;
  status: WatchlistStatus;
  addedAt?: string;
}

export type WatchlistMovie = WatchlistMovieItem;

export interface WatchlistSerieItem {
  id: number;
  userId?: number;
  serieId: number;
  status: WatchlistStatus;
  addedAt?: string;
}

export type WatchlistSerie = WatchlistSerieItem;

export interface FavoriteMovieItem {
  id: number;
  userId?: number;
  movieId: number;
  createdAt?: string;
}

export interface FavoriteSerieItem {
  id: number;
  userId?: number;
  serieId: number;
  createdAt?: string;
}

export interface FavoriteActorItem {
  id: number;
  userId?: number;
  actorId: number;
  createdAt?: string;
}

export interface CustomListItem {
  poster_path?: string | null;
  vote_average?: number;
  release_year?: string;
  id: number;
  mediaId: string | number;
  mediaType?: 'movie' | 'serie' | 'MOVIE' | 'SERIE';
  type?: 'movie' | 'serie' | 'MOVIE' | 'SERIE';
  title?: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  voteAverage?: number;
  releaseYear?: string;
  addedAt?: string;
}

export interface CustomList {
  id: number;
  userId?: number;
  name: string;
  description?: string;
  isPublic?: boolean;
  createdAt: string;
  updatedAt?: string;
  items: CustomListItem[];
}

export interface ActorListItem {
  id: number;
  actorId: number | string;
  name?: string;
  profilePath?: string | null;
  department?: string;
  addedAt: string;
}

export interface ActorList {
  id: number;
  userId?: number;
  name: string;
  description?: string;
  isPublic?: boolean;
  createdAt: string;
  updatedAt?: string;
  items: ActorListItem[];
}

export type RecommendationType = 'movie' | 'serie';

export interface RecommendationReference {
  id: number;
  title: string | null;
  rating: number | null;
  favorite: boolean;
}

export interface Recommendation {
  id: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string;
  voteAverage: number;
  genreIds: number[];
  referenceIds: number[];
}

export type GenreLevel = 'more' | 'less' | 'never' | 'normal';
export interface Reaction {
  id: number;
  choice: 'more' | 'less' | 'normal';
  title: string;
  genreIds: number[];
}
export interface RecommendationSettings {
  genres: Record<number,GenreLevel>;
  feedback: Reaction[];
}

export interface RecommendationPage {
  settings?: RecommendationSettings | null;
  references: RecommendationReference[];
  items: Recommendation[];
  popular: boolean;
  partial: boolean;
  nextPage: number | null;
}

export type ActivityType = 'movie' | 'serie' | 'season' | 'episode' | 'watched';

export interface HistoryEntry {
  key: string;
  type: ActivityType;
  date: string;
  mediaId: string;
  title: string | null;
  posterPath: string | null;
  season: number | null;
  episode: number | null;
  rating: number | null;
  repeats: number;
}

export interface ActivityPage {
  items: HistoryEntry[];
  nextCursor: string | null;
  years: number[];
}

export interface RetrospectiveTitle {
  type: 'movie' | 'serie' | 'season' | 'episode';
  id: string;
  title: string | null;
  posterPath: string | null;
  rating: number;
  season?: number | null;
  episode?: number | null;
}

export interface Retrospective {
  year: number;
  years: number[];
  movies: number;
  series: number;
  watched: number;
  movieReplays: number;
  estimatedMinutes: number;
  averageRating: number | null;
  activeDays: number;
  longestStreak: number;
  streakStart: string | null;
  months: {month:number; activities:number; activeDays:number}[];
  bestRated: RetrospectiveTitle[];
  topRated?: RetrospectiveTitle[];
  mostWatched: {id:string; title:string|null; posterPath:string|null; episodes:number}[];
}

export interface DashboardStats {
  totalMovies: number;
  totalMoviesRated: number;
  totalSeries: number;
  totalEpisodesWatched: number;
  estimatedMinutesSpent: number;
  averageMovieRating: number;
  averageSerieRating: number;
  averageRating: number;
  years: number[];
  distribution: {bucket: number; movies: number; series: number}[];
  recent: {
    type: 'movie'|'serie';
    id: string;
    title: string | null;
    posterPath: string | null;
    rating: number;
  }[];
  library: {watchlist: number; tracking: number; lists: number; items: number};
}

export interface MediaBalance {
  totalMovies: number;
  totalSeries: number;
  moviePercentage: number;
  seriePercentage: number;
}
