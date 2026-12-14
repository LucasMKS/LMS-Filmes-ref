import { useAuthStore } from '../store/useAuthStore';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { watchlistApi, movieApi, serieApi } from '../services/api';
import { WatchlistMovie, WatchlistSerie, TmdbMovie, TmdbSerie } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useWatchlistStore } from '../store/useWatchlistStore';
import { useActorMediaSearch } from '../hooks/useActorMediaSearch';
import { getReleaseTimestamp, isMediaReleased } from '../utils/mediaFilters';
import {
  Bookmark,
  Film,
  Tv,
  Search,
  X,
  ChevronDown,
  Columns2,
  LayoutGrid,
  Dices,
  CalendarClock,
  Star,
  ArrowUpDown,
  AlertTriangle,
  Trash2,
  Users,
  RotateCcw,
  Radio,
} from 'lucide-react';
import { toast } from 'sonner';

type ReleaseFilter = 'all' | 'released' | 'upcoming';
type MinRatingFilter = 'all' | '9' | '8' | '7' | '6';
type SortOption = 'added-desc' | 'added-asc' | 'rating-desc' | 'rating-asc' | 'release-desc' | 'release-asc' | 'title-asc';

type EnrichedWatchlistMovie = WatchlistMovie & {
  details?: TmdbMovie;
  fallbackSerie?: TmdbSerie;
};

type EnrichedWatchlistSerie = WatchlistSerie & {
  details?: TmdbSerie;
  fallbackMovie?: TmdbMovie;
};

export const WatchlistPage: React.FC = () => {
  const { movieRatings, serieRatings } = useUserRatingsStore();
  const watchlistStore = useWatchlistStore();
  const owner = useAuthStore(state => state.user?.id);

  const [filterType, setFilterType] = useState<'all' | 'movie' | 'serie' | 'completed'>('all');
  const [releaseFilter, setReleaseFilter] = useState<ReleaseFilter>('all');
  const [minRating, setMinRating] = useState<MinRatingFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('added-desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('unified');

  const { matchedMediaKeys, matchedActorNames, searchingActors } = useActorMediaSearch(searchQuery);

  const [movieItems, setMovieItems] = useState<EnrichedWatchlistMovie[]>(() => {
    try {
      const cached = sessionStorage.getItem('lms_wl_cached_movies:' + owner);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [serieItems, setSerieItems] = useState<EnrichedWatchlistSerie[]>(() => {
    try {
      const cached = sessionStorage.getItem('lms_wl_cached_series:' + owner);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  const [loading, setLoading] = useState(() => {
    try {
      const hasMovies = sessionStorage.getItem('lms_wl_cached_movies:' + owner);
      const hasSeries = sessionStorage.getItem('lms_wl_cached_series:' + owner);
      return !(hasMovies || hasSeries);
    } catch {
      return true;
    }
  });

  // Roleta Aleatória
  const [randomItem, setRandomItem] = useState<{
    id: number;
    title: string;
    poster: string | null;
    type: 'movie' | 'serie';
  } | null>(null);
  const [rouletteType, setRouletteType] = useState<'all' | 'movie' | 'serie'>('all');
  const [isRandomDialogOpen, setIsRandomDialogOpen] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const spinIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearSpinInterval = () => {
    if (spinIntervalRef.current) {
      clearInterval(spinIntervalRef.current);
      spinIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearSpinInterval();
  }, []);

  useEffect(() => {
    document.body.style.overflow = isRandomDialogOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isRandomDialogOpen]);

  useEffect(() => {
    const saved = localStorage.getItem('lms_watchlist_view_mode');
    if (saved === 'split' || saved === 'unified') {
      setViewMode(saved);
    }
    loadWatchlist();
  }, []);

  const handleViewModeChange = (mode: 'split' | 'unified') => {
    setViewMode(mode);
    localStorage.setItem('lms_watchlist_view_mode', mode);
  };

  useEffect(() => {
    setVisibleLimit(24);
  }, [searchQuery, filterType, releaseFilter, minRating, sortBy, viewMode]);

  const loadWatchlist = async () => {
    try {
      const [moviesRes, seriesRes] = await Promise.all([
        watchlistApi.getUserMovies(),
        watchlistApi.getUserSeries(),
      ]);

      const movieIds = (moviesRes.data || []).map((m) => m.movieId).filter(Boolean);
      const serieIds = (seriesRes.data || []).map((s) => s.serieId).filter(Boolean);

      const [moviesBatchRes, seriesBatchRes] = await Promise.all([
        movieIds.length
          ? movieApi.getBatch(movieIds).catch(() => ({ data: {} as Record<string, TmdbMovie> }))
          : Promise.resolve({ data: {} as Record<string, TmdbMovie> }),
        serieIds.length
          ? serieApi.getBatch(serieIds).catch(() => ({ data: {} as Record<string, TmdbSerie> }))
          : Promise.resolve({ data: {} as Record<string, TmdbSerie> }),
      ]);

      const moviesBatch = moviesBatchRes.data || {};
      const seriesBatch = seriesBatchRes.data || {};

      // Fallback cruzado: se algum ID de série não existe como série no TMDB (ex: #343819),
      // verifica se existe como filme (e vice-versa) para não perder a identificação.
      const missingSerieIds = serieIds.filter((id) => !seriesBatch[String(id)]);
      const missingMovieIds = movieIds.filter((id) => !moviesBatch[String(id)]);

      const [fallbackMoviesRes, fallbackSeriesRes] = await Promise.all([
        missingSerieIds.length
          ? movieApi.getBatch(missingSerieIds).catch(() => ({ data: {} as Record<string, TmdbMovie> }))
          : Promise.resolve({ data: {} as Record<string, TmdbMovie> }),
        missingMovieIds.length
          ? serieApi.getBatch(missingMovieIds).catch(() => ({ data: {} as Record<string, TmdbSerie> }))
          : Promise.resolve({ data: {} as Record<string, TmdbSerie> }),
      ]);

      const fallbackMovies = fallbackMoviesRes.data || {};
      const fallbackSeries = fallbackSeriesRes.data || {};

      const loadedMovies: EnrichedWatchlistMovie[] = (moviesRes.data || []).map((item) => {
        const details = moviesBatch[String(item.movieId)] || undefined;
        return {
          ...item,
          details,
          fallbackSerie: !details ? fallbackSeries[String(item.movieId)] : undefined,
        };
      });

      const loadedSeries: EnrichedWatchlistSerie[] = (seriesRes.data || []).map((item) => {
        const details = seriesBatch[String(item.serieId)] || undefined;
        return {
          ...item,
          details,
          fallbackMovie: !details ? fallbackMovies[String(item.serieId)] : undefined,
        };
      });

      setMovieItems(loadedMovies);
      setSerieItems(loadedSeries);

      try {
        sessionStorage.setItem('lms_wl_cached_movies:' + owner, JSON.stringify(loadedMovies));
        sessionStorage.setItem('lms_wl_cached_series:' + owner, JSON.stringify(loadedSeries));
      } catch {
        // quota exceeded or private mode
      }
    } catch {
      toast.error('Erro ao carregar watchlist');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveMovie = async (movieId: number) => {
    try {
      await watchlistApi.removeMovie(movieId);
      watchlistStore.removeMovieWatchlist(movieId);
      setMovieItems((prev) => {
        const next = prev.filter((m) => m.movieId !== movieId);
        try {
          sessionStorage.setItem('lms_wl_cached_movies:' + owner, JSON.stringify(next));
        } catch {}
        return next;
      });
      toast.info('Removido da watchlist');
    } catch {
      toast.error('Erro ao remover');
    }
  };

  const handleRemoveSerie = async (serieId: number) => {
    try {
      await watchlistApi.removeSerie(serieId);
      watchlistStore.removeSerieWatchlist(serieId);
      setSerieItems((prev) => {
        const next = prev.filter((s) => s.serieId !== serieId);
        try {
          sessionStorage.setItem('lms_wl_cached_series:' + owner, JSON.stringify(next));
        } catch {}
        return next;
      });
      toast.info('Removido da watchlist');
    } catch {
      toast.error('Erro ao remover');
    }
  };

  const handleConvertSerieToMovie = async (item: EnrichedWatchlistSerie) => {
    if (!item.fallbackMovie) return;
    try {
      await watchlistApi.removeSerie(item.serieId);
      await watchlistApi.setMovieStatus(item.serieId, item.status || 'PLANNING');
      watchlistStore.removeSerieWatchlist(item.serieId);
      watchlistStore.setMovieWatchlist(item.serieId, true);

      setSerieItems((prev) => prev.filter((s) => s.serieId !== item.serieId));
      setMovieItems((prev) => [
        {
          id: item.id,
          movieId: item.serieId,
          status: item.status || 'PLANNING',
          addedAt: new Date().toISOString(),
          details: item.fallbackMovie,
        },
        ...prev,
      ]);
      toast.success(`"${item.fallbackMovie.title}" corrigido para Filmes!`);
    } catch {
      toast.error('Erro ao converter item para filme');
    }
  };

  const activeSerieItems = useMemo(
    () => serieItems.filter((s) => (s.status || '').toUpperCase() !== 'COMPLETED'),
    [serieItems]
  );

  const completedSerieItems = useMemo(
    () => serieItems.filter((s) => (s.status || '').toUpperCase() === 'COMPLETED'),
    [serieItems]
  );

  const upcomingCount = useMemo(() => {
    const mCount = movieItems.filter((m) => m.details && !isMediaReleased(m.details.release_date)).length;
    const sCount = activeSerieItems.filter((s) => s.details && !isMediaReleased(s.details.first_air_date)).length;
    return mCount + sCount;
  }, [movieItems, activeSerieItems]);

  const hasActiveFilters =
    filterType !== 'all' ||
    releaseFilter !== 'all' ||
    minRating !== 'all' ||
    sortBy !== 'added-desc' ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setFilterType('all');
    setReleaseFilter('all');
    setMinRating('all');
    setSortBy('added-desc');
    setSearchQuery('');
  };

  const q = searchQuery.toLowerCase().trim();
  const minRatingNum = minRating === 'all' ? 0 : Number(minRating);

  const filteredMovies = useMemo(() => {
    return movieItems.filter((item) => {
      const title = (item.details?.title || item.fallbackSerie?.name || '').toLowerCase();
      if (q) {
        const titleMatches = title.includes(q);
        const actorMatches = matchedMediaKeys.has(`movie-${item.movieId}`);
        if (!titleMatches && !actorMatches) return false;
      }

      const relDate = item.details?.release_date || item.fallbackSerie?.first_air_date;
      if (releaseFilter === 'released' && !isMediaReleased(relDate)) return false;
      if (releaseFilter === 'upcoming' && isMediaReleased(relDate)) return false;

      const vote = item.details?.vote_average ?? item.fallbackSerie?.vote_average ?? 0;
      if (minRatingNum > 0 && vote < minRatingNum) return false;

      return true;
    });
  }, [movieItems, q, matchedMediaKeys, releaseFilter, minRatingNum]);

  const filteredSeries = useMemo(() => {
    return activeSerieItems.filter((item) => {
      const name = (item.details?.name || item.fallbackMovie?.title || '').toLowerCase();
      if (q) {
        const titleMatches = name.includes(q);
        const actorMatches = matchedMediaKeys.has(`tv-${item.serieId}`);
        if (!titleMatches && !actorMatches) return false;
      }

      const relDate = item.details?.first_air_date || item.fallbackMovie?.release_date;
      if (releaseFilter === 'released' && !isMediaReleased(relDate)) return false;
      if (releaseFilter === 'upcoming' && isMediaReleased(relDate)) return false;

      const vote = item.details?.vote_average ?? item.fallbackMovie?.vote_average ?? 0;
      if (minRatingNum > 0 && vote < minRatingNum) return false;

      return true;
    });
  }, [activeSerieItems, q, matchedMediaKeys, releaseFilter, minRatingNum]);

  const filteredCompletedSeries = useMemo(() => {
    return completedSerieItems.filter((item) => {
      const name = (item.details?.name || item.fallbackMovie?.title || '').toLowerCase();
      if (q) {
        const titleMatches = name.includes(q);
        const actorMatches = matchedMediaKeys.has(`tv-${item.serieId}`);
        if (!titleMatches && !actorMatches) return false;
      }

      const relDate = item.details?.first_air_date || item.fallbackMovie?.release_date;
      if (releaseFilter === 'released' && !isMediaReleased(relDate)) return false;
      if (releaseFilter === 'upcoming' && isMediaReleased(relDate)) return false;

      const vote = item.details?.vote_average ?? item.fallbackMovie?.vote_average ?? 0;
      if (minRatingNum > 0 && vote < minRatingNum) return false;

      return true;
    });
  }, [completedSerieItems, q, matchedMediaKeys, releaseFilter, minRatingNum]);

  type UnifiedItem =
    | { type: 'movie'; data: EnrichedWatchlistMovie }
    | { type: 'serie'; data: EnrichedWatchlistSerie };

  const sortUnified = (list: UnifiedItem[]): UnifiedItem[] => {
    return [...list].sort((a, b) => {
      const aAdded = getReleaseTimestamp(a.data.addedAt) || a.data.id || 0;
      const bAdded = getReleaseTimestamp(b.data.addedAt) || b.data.id || 0;
      const aTitle =
        a.type === 'movie'
          ? a.data.details?.title || a.data.fallbackSerie?.name || ''
          : a.data.details?.name || a.data.fallbackMovie?.title || '';
      const bTitle =
        b.type === 'movie'
          ? b.data.details?.title || b.data.fallbackSerie?.name || ''
          : b.data.details?.name || b.data.fallbackMovie?.title || '';
      const aVote =
        a.type === 'movie'
          ? a.data.details?.vote_average ?? 0
          : a.data.details?.vote_average ?? 0;
      const bVote =
        b.type === 'movie'
          ? b.data.details?.vote_average ?? 0
          : b.data.details?.vote_average ?? 0;
      const aDate =
        a.type === 'movie'
          ? getReleaseTimestamp(a.data.details?.release_date)
          : getReleaseTimestamp(a.data.details?.first_air_date);
      const bDate =
        b.type === 'movie'
          ? getReleaseTimestamp(b.data.details?.release_date)
          : getReleaseTimestamp(b.data.details?.first_air_date);

      switch (sortBy) {
        case 'added-desc':
          return bAdded - aAdded;
        case 'added-asc':
          return aAdded - bAdded;
        case 'rating-desc':
          return bVote - aVote;
        case 'rating-asc':
          return aVote - bVote;
        case 'release-desc':
          return bDate - aDate;
        case 'release-asc':
          if (!aDate && !bDate) return 0;
          if (!aDate) return 1;
          if (!bDate) return -1;
          return aDate - bDate;
        case 'title-asc':
          return aTitle.localeCompare(bTitle, 'pt-BR');
        default:
          return 0;
      }
    });
  };

  const sortedMovies = useMemo(() => {
    const wrapped = filteredMovies.map((m) => ({ type: 'movie' as const, data: m }));
    return sortUnified(wrapped).map((w) => w.data as EnrichedWatchlistMovie);
  }, [filteredMovies, sortBy]);

  const sortedSeries = useMemo(() => {
    const wrapped = filteredSeries.map((s) => ({ type: 'serie' as const, data: s }));
    return sortUnified(wrapped).map((w) => w.data as EnrichedWatchlistSerie);
  }, [filteredSeries, sortBy]);

  const unifiedList = useMemo(() => {
    const list: UnifiedItem[] = [];
    if (filterType === 'completed') {
      filteredCompletedSeries.forEach((s) => list.push({ type: 'serie', data: s }));
      return sortUnified(list);
    }
    if (filterType === 'all' || filterType === 'movie') {
      filteredMovies.forEach((m) => list.push({ type: 'movie', data: m }));
    }
    if (filterType === 'all' || filterType === 'serie') {
      filteredSeries.forEach((s) => list.push({ type: 'serie', data: s }));
    }
    return sortUnified(list);
  }, [filterType, filteredMovies, filteredSeries, filteredCompletedSeries, sortBy]);

  const totalCount = unifiedList.length;
  const visibleItems = unifiedList.slice(0, visibleLimit);

  const rouletteMovies = useMemo(
    () =>
      sortedMovies
        .filter(
          (m): m is EnrichedWatchlistMovie & { details: TmdbMovie } =>
            Boolean(m.details) && isMediaReleased(m.details?.release_date)
        )
        .map((m) => ({
          id: m.movieId,
          title: m.details.title,
          poster: m.details.poster_path || null,
          type: 'movie' as const,
        })),
    [sortedMovies]
  );

  const rouletteSeries = useMemo(
    () =>
      sortedSeries
        .filter(
          (s): s is EnrichedWatchlistSerie & { details: TmdbSerie } =>
            Boolean(s.details) && isMediaReleased(s.details?.first_air_date)
        )
        .map((s) => ({
          id: s.serieId,
          title: s.details.name,
          poster: s.details.poster_path || null,
          type: 'serie' as const,
        })),
    [sortedSeries]
  );

  const rouletteAvailableCount =
    rouletteType === 'movie'
      ? rouletteMovies.length
      : rouletteType === 'serie'
        ? rouletteSeries.length
        : rouletteMovies.length + rouletteSeries.length;

  const spinRoulette = (selectedType: 'all' | 'movie' | 'serie') => {
    clearSpinInterval();
    const listToPick =
      selectedType === 'movie'
        ? rouletteMovies
        : selectedType === 'serie'
          ? rouletteSeries
          : [...rouletteMovies, ...rouletteSeries];

    if (listToPick.length === 0) {
      setIsSpinning(false);
      toast.error(
        selectedType === 'movie'
          ? 'Nenhum filme já lançado disponível nos filtros atuais para sortear!'
          : selectedType === 'serie'
            ? 'Nenhuma série já lançada disponível nos filtros atuais para sortear!'
            : 'Nenhum título já lançado disponível nos filtros atuais para sortear!'
      );
      return;
    }

    setIsRandomDialogOpen(true);
    setIsSpinning(true);
    let counter = 0;
    spinIntervalRef.current = setInterval(() => {
      const randomIndex = Math.floor(Math.random() * listToPick.length);
      setRandomItem(listToPick[randomIndex]);
      counter++;
      if (counter > 15) {
        clearSpinInterval();
        setIsSpinning(false);
      }
    }, 100);
  };

  const handleOpenRoulette = () => {
    if (rouletteMovies.length + rouletteSeries.length === 0) {
      toast.error('Nenhum título já lançado disponível nos filtros atuais para sortear!');
      return;
    }
    const initialType: 'all' | 'movie' | 'serie' =
      filterType === 'movie' && rouletteMovies.length > 0
        ? 'movie'
        : filterType === 'serie' && rouletteSeries.length > 0
          ? 'serie'
          : 'all';
    clearSpinInterval();
    setIsSpinning(false);
    setRandomItem(null);
    setRouletteType(initialType);
    setIsRandomDialogOpen(true);
  };

  const handleRouletteTypeChange = (nextType: 'all' | 'movie' | 'serie') => {
    clearSpinInterval();
    setIsSpinning(false);
    setRandomItem(null);
    setRouletteType(nextType);
  };

  const handleCloseRoulette = () => {
    clearSpinInterval();
    setIsSpinning(false);
    setIsRandomDialogOpen(false);
  };

  const renderMovieCard = (item: EnrichedWatchlistMovie, keyPrefix: string) => {
    if (!item.details) {
      if (item.fallbackSerie) {
        return (
          <div
            key={`${keyPrefix}-${item.movieId}`}
            className="flex flex-col rounded-2xl border border-amber-500/30 bg-[#14141c] overflow-hidden p-4 justify-between gap-3"
          >
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                <AlertTriangle className="w-3 h-3" /> Salvo como filme • É série
              </span>
              <h4 className="text-sm font-bold text-white line-clamp-2">{item.fallbackSerie.name}</h4>
            </div>
            <div className="flex flex-col gap-1.5">
              <Link
                to={`/series/${item.movieId}`}
                className="w-full text-center py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
              >
                Abrir Série
              </Link>
              <button
                type="button"
                onClick={() => handleRemoveMovie(item.movieId)}
                className="w-full py-1.5 rounded-lg bg-white/[0.05] hover:bg-red-500/20 text-zinc-300 hover:text-red-300 text-xs font-semibold transition-colors"
              >
                Remover
              </button>
            </div>
          </div>
        );
      }

      return (
        <div
          key={`${keyPrefix}-${item.movieId}`}
          className="flex flex-col rounded-2xl border border-red-500/20 bg-[#14141c] overflow-hidden p-4 justify-between gap-3 aspect-[2/3]"
        >
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-300 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-md">
              <AlertTriangle className="w-3 h-3" /> Indisponível no TMDB
            </span>
            <p className="text-sm font-bold text-zinc-200">Filme #{item.movieId}</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Este registro não foi encontrado na base do TMDB.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleRemoveMovie(item.movieId)}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-bold transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" /> Remover
          </button>
        </div>
      );
    }

    return (
      <MediaCard
        key={`${keyPrefix}-${item.movieId}`}
        id={item.movieId}
        title={item.details.title}
        posterPath={item.details.poster_path || null}
        voteAverage={item.details.vote_average || 0}
        releaseDate={item.details.release_date}
        type="movie"
        userRating={movieRatings[item.movieId] || null}
        onWatchlistChange={(_, status) => {
          if (!status) handleRemoveMovie(item.movieId);
        }}
      />
    );
  };

  const renderSerieCard = (item: EnrichedWatchlistSerie, keyPrefix: string) => {
    if (!item.details) {
      if (item.fallbackMovie) {
        return (
          <div
            key={`${keyPrefix}-${item.serieId}`}
            className="flex flex-col rounded-2xl border border-amber-500/30 bg-[#14141c] overflow-hidden p-4 justify-between gap-3"
          >
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                <AlertTriangle className="w-3 h-3" /> Salvo como série • É filme
              </span>
              <h4 className="text-sm font-bold text-white line-clamp-2">{item.fallbackMovie.title}</h4>
              <p className="text-[11px] text-zinc-400">
                ID #{item.serieId} corresponde a um filme no TMDB.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => handleConvertSerieToMovie(item)}
                className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
              >
                Corrigir para Filme
              </button>
              <Link
                to={`/filmes/${item.serieId}`}
                className="w-full text-center py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200 text-xs font-semibold transition-colors"
              >
                Abrir Página
              </Link>
              <button
                type="button"
                onClick={() => handleRemoveSerie(item.serieId)}
                className="w-full py-1.5 rounded-lg bg-transparent hover:bg-red-500/15 text-zinc-400 hover:text-red-300 text-xs font-semibold transition-colors"
              >
                Remover
              </button>
            </div>
          </div>
        );
      }

      return (
        <div
          key={`${keyPrefix}-${item.serieId}`}
          className="flex flex-col rounded-2xl border border-red-500/20 bg-[#14141c] overflow-hidden p-4 justify-between gap-3 aspect-[2/3]"
        >
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-300 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-md">
              <AlertTriangle className="w-3 h-3" /> Indisponível no TMDB
            </span>
            <p className="text-sm font-bold text-zinc-200">Série #{item.serieId}</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Esta série não foi encontrada no TMDB (removida ou mesclada).
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Link
              to={`/series/${item.serieId}`}
              className="w-full text-center py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-xs font-semibold transition-colors"
            >
              Ver detalhes
            </Link>
            <button
              type="button"
              onClick={() => handleRemoveSerie(item.serieId)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-bold transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remover
            </button>
          </div>
        </div>
      );
    }

    return (
      <MediaCard
        key={`${keyPrefix}-${item.serieId}`}
        id={item.serieId}
        title={item.details.name}
        posterPath={item.details.poster_path || null}
        voteAverage={item.details.vote_average || 0}
        releaseDate={item.details.first_air_date}
        type="serie"
        watchlistStatusInitial={item.status || 'PLANNING'}
        userRating={serieRatings[item.serieId] || null}
        onWatchlistChange={(_, status) => {
          if (!status) handleRemoveSerie(item.serieId);
        }}
      />
    );
  };

  return (
    <div className="min-h-screen pb-16 pt-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-4 mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black text-white flex items-center gap-2">
                <Bookmark className="w-6 h-6 text-emerald-400" />
                Minha Watchlist ({movieItems.length + activeSerieItems.length})
              </h1>
              <p className="text-xs text-zinc-400 mt-1">
                Filmes e séries que você quer assistir
              </p>
            </div>

            {/* Barra de Busca (Título + Ator/Atriz) */}
            <div className="w-full sm:w-96 space-y-1.5">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por título ou ator/atriz..."
                  className="w-full bg-[#14141c] border border-white/[0.08] rounded-xl pl-9 pr-9 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                    title="Limpar busca"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {searchQuery.trim().length >= 3 && (searchingActors || matchedActorNames.length > 0) && (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-400/90 px-1">
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  {searchingActors ? (
                    <span className="text-zinc-400">Buscando no elenco...</span>
                  ) : (
                    <span className="truncate">
                      Elenco: <strong className="text-emerald-300">{matchedActorNames.join(', ')}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Painel Unificado de Filtros e Controles */}
          <div className="bg-[#14141c]/70 border border-white/[0.06] rounded-2xl p-3 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Media Type Filter */}
                <div className="flex items-center bg-[#0d0d13] p-1 rounded-xl border border-white/[0.06] text-xs">
                  <button
                    onClick={() => setFilterType('all')}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                      filterType === 'all' ? 'bg-emerald-500 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    onClick={() => setFilterType('movie')}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                      filterType === 'movie' ? 'bg-purple-600 text-white font-bold' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" /> Filmes ({filteredMovies.length})
                  </button>
                  <button
                    onClick={() => setFilterType('serie')}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                      filterType === 'serie' ? 'bg-violet-600 text-white font-bold' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5" /> Séries ({filteredSeries.length})
                  </button>
                  {(completedSerieItems.length > 0 || filterType === 'completed') && (
                    <button
                      onClick={() => setFilterType('completed')}
                      title="Séries concluídas/avaliadas que continuam sincronizadas com o LifeOS"
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                        filterType === 'completed' ? 'bg-sky-600 text-white font-bold' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" /> Acompanhando ({filteredCompletedSeries.length})
                    </button>
                  )}
                </div>

                {/* Release Status Filter */}
                <div className="flex items-center bg-[#0d0d13] p-1 rounded-xl border border-white/[0.06] text-xs">
                  <button
                    onClick={() => setReleaseFilter('all')}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                      releaseFilter === 'all' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Qualquer data
                  </button>
                  <button
                    onClick={() => setReleaseFilter('released')}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                      releaseFilter === 'released' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Já lançados
                  </button>
                  <button
                    onClick={() => setReleaseFilter('upcoming')}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                      releaseFilter === 'upcoming'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'text-zinc-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Não lançados</span>
                    {upcomingCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                        {upcomingCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Botão da Roleta e Seletor de Visualização */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenRoulette}
                  title="Sortear o que assistir da Watchlist"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 shadow-md cursor-pointer"
                >
                  <Dices className="w-4 h-4" />
                  <span>Roleta</span>
                </button>

                <div className="hidden lg:flex items-center gap-1 bg-[#0d0d13] p-1 rounded-xl border border-white/[0.06]">
                  <button
                    onClick={() => handleViewModeChange('split')}
                    title="Lado a Lado (Filmes na Esquerda | Séries na Direita)"
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      viewMode === 'split'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'text-zinc-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>Lado a Lado</span>
                  </button>
                  <button
                    onClick={() => handleViewModeChange('unified')}
                    title="Grid Único"
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      viewMode === 'unified'
                        ? 'bg-white/10 text-white border border-white/10'
                        : 'text-zinc-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Grid Único</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Linha Secundária: Nota TMDB + Ordenação + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-white/[0.05]">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-400" /> Nota TMDB:
                  </span>
                  <div className="flex items-center bg-[#0d0d13] p-0.5 rounded-lg border border-white/[0.06] text-xs">
                    {([
                      { id: 'all', label: 'Todas' },
                      { id: '9', label: '9+' },
                      { id: '8', label: '8+' },
                      { id: '7', label: '7+' },
                      { id: '6', label: '6+' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMinRating(opt.id)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          minRating === opt.id
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1">
                    <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" /> Ordenar:
                  </span>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="bg-[#0d0d13] border border-white/[0.08] rounded-lg px-2.5 py-1 text-xs font-semibold text-zinc-200 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="added-desc">Adicionado (mais recente)</option>
                    <option value="added-asc">Adicionado (mais antigo)</option>
                    <option value="rating-desc">Maior nota TMDB</option>
                    <option value="rating-asc">Menor nota TMDB</option>
                    <option value="release-desc">Lançamento (mais novo)</option>
                    <option value="release-asc">Lançamento (mais antigo)</option>
                    <option value="title-asc">Título (A–Z)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="text-zinc-500">
                  Exibindo <strong className="text-zinc-200">{totalCount}</strong>{' '}
                  {totalCount === 1 ? 'título' : 'títulos'}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white font-semibold transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" /> Limpar filtros
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {filterType === 'completed' && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-sky-500/20 bg-sky-500/10 px-4 py-3 text-xs text-sky-200">
            <Radio className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              Séries concluídas que continuam sincronizadas com o <strong>LifeOS</strong> para acompanhar novas temporadas, histórico de episódios e rewatch. Elas não aparecem na Roleta nem na aba principal da Watchlist.
            </span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (filterType === 'completed' ? filteredCompletedSeries.length === 0 : filteredMovies.length === 0 && filteredSeries.length === 0) ? (
          <div className="text-center py-20 bg-[#14141c]/50 rounded-2xl border border-white/[0.06]">
            <Bookmark className="w-12 h-12 text-zinc-600 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-zinc-300">Nenhum título encontrado</h3>
            <p className="text-xs text-zinc-500 mt-1">
              {hasActiveFilters
                ? 'Nenhum item da sua watchlist corresponde aos filtros selecionados.'
                : 'Explore o catálogo e adicione filmes ou séries para acompanhar!'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-bold text-white transition-colors"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : viewMode === 'split' && filterType !== 'completed' ? (
          /* MODO LADO A LADO (SPLIT VIEW) */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Coluna da Esquerda: Filmes */}
            <div className="bg-[#14141c]/40 border border-white/[0.06] rounded-2xl p-5 shadow-xl flex flex-col">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                    <Film className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-white text-base">Filmes na Watchlist</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-bold">
                  {sortedMovies.length}
                </span>
              </div>
              {sortedMovies.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/[0.06] rounded-xl bg-[#0a0a0f]/30">
                  <Film className="w-8 h-8 text-white/15 mb-2" />
                  <p className="text-white/40 text-sm font-medium">Nenhum filme encontrado</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {sortedMovies.slice(0, visibleLimit).map((item) => renderMovieCard(item, 'split-m'))}
                </div>
              )}
            </div>

            {/* Coluna da Direita: Séries */}
            <div className="bg-[#14141c]/40 border border-white/[0.06] rounded-2xl p-5 shadow-xl flex flex-col">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-400">
                    <Tv className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-white text-base">Séries na Watchlist</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs font-bold">
                  {sortedSeries.length}
                </span>
              </div>
              {sortedSeries.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/[0.06] rounded-xl bg-[#0a0a0f]/30">
                  <Tv className="w-8 h-8 text-white/15 mb-2" />
                  <p className="text-white/40 text-sm font-medium">Nenhuma série encontrada</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {sortedSeries.slice(0, visibleLimit).map((item) => renderSerieCard(item, 'split-s'))}
                </div>
              )}
            </div>

            {(sortedMovies.length > visibleLimit || sortedSeries.length > visibleLimit) && (
              <div className="lg:col-span-2 flex justify-center mt-4">
                <button
                  onClick={() => setVisibleLimit((prev) => prev + 24)}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#14141c] border border-white/[0.08] hover:border-emerald-400 text-emerald-400 font-semibold transition-all hover:bg-zinc-800 shadow-lg text-sm"
                >
                  <ChevronDown className="w-4 h-4" />
                  Carregar mais títulos ({Math.max(0, sortedMovies.length - visibleLimit) + Math.max(0, sortedSeries.length - visibleLimit)} restantes)
                </button>
              </div>
            )}
          </div>
        ) : (
          /* MODO UNIFICADO */
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
              {visibleItems.map((entry) =>
                entry.type === 'movie'
                  ? renderMovieCard(entry.data as EnrichedWatchlistMovie, 'm')
                  : renderSerieCard(entry.data as EnrichedWatchlistSerie, 's')
              )}
            </div>

            {visibleLimit < totalCount && (
              <div className="flex justify-center mt-12">
                <button
                  onClick={() => setVisibleLimit((prev) => prev + 24)}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#14141c] border border-white/[0.08] hover:border-emerald-400 text-emerald-400 font-semibold transition-all hover:bg-zinc-800 shadow-lg text-sm"
                >
                  <ChevronDown className="w-4 h-4" />
                  Carregar mais títulos ({totalCount - visibleLimit} restantes)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal da Roleta da Watchlist */}
      {isRandomDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in overflow-y-auto"
          onClick={handleCloseRoulette}
        >
          <div
            className="bg-[#14141c] border border-white/[0.1] p-5 sm:p-8 rounded-2xl sm:rounded-3xl max-w-sm w-full text-center shadow-2xl transition-all duration-300 max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-1.5 text-xl sm:text-2xl font-black text-white">
              {isSpinning
                ? 'Sorteando da Watchlist...'
                : randomItem
                  ? 'O Escolhido foi:'
                  : 'Roleta da Watchlist'}
            </h2>
            <p className="text-zinc-400 text-xs mb-4">
              {isSpinning
                ? 'Procurando a melhor opção para hoje...'
                : randomItem
                  ? 'Que tal dar o play agora?'
                  : 'Escolha o tipo e sorteie entre os títulos já lançados'}
            </p>

            {/* Seletor de Tipo da Roleta: Ambos / Filmes / Séries */}
            <div className="grid grid-cols-3 gap-1 bg-[#0d0d13] p-1 rounded-xl border border-white/[0.06] text-xs mb-5">
              <button
                type="button"
                onClick={() => handleRouletteTypeChange('all')}
                disabled={isSpinning || rouletteMovies.length + rouletteSeries.length === 0}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  rouletteType === 'all'
                    ? 'bg-emerald-500 text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <span>Ambos</span>
                <span className="text-[10px] opacity-80">({rouletteMovies.length + rouletteSeries.length})</span>
              </button>
              <button
                type="button"
                onClick={() => handleRouletteTypeChange('movie')}
                disabled={isSpinning || rouletteMovies.length === 0}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  rouletteType === 'movie'
                    ? 'bg-purple-600 text-white font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span>Filmes</span>
                <span className="text-[10px] opacity-80">({rouletteMovies.length})</span>
              </button>
              <button
                type="button"
                onClick={() => handleRouletteTypeChange('serie')}
                disabled={isSpinning || rouletteSeries.length === 0}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  rouletteType === 'serie'
                    ? 'bg-violet-600 text-white font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Tv className="w-3.5 h-3.5 shrink-0" />
                <span>Séries</span>
                <span className="text-[10px] opacity-80">({rouletteSeries.length})</span>
              </button>
            </div>

            {randomItem ? (
              <>
                <div className="relative aspect-[2/3] w-44 mx-auto mb-6 rounded-2xl overflow-hidden shadow-2xl border border-white/10">
                  {randomItem.poster ? (
                    <img
                      src={`https://image.tmdb.org/t/p/w500${randomItem.poster}`}
                      alt={randomItem.title}
                      className={`w-full h-full object-cover transition-all duration-300 ${isSpinning ? 'blur-[2px] scale-105' : ''}`}
                    />
                  ) : (
                    <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
                      {randomItem.type === 'movie' ? (
                        <Film className="w-12 h-12 text-zinc-700" />
                      ) : (
                        <Tv className="w-12 h-12 text-zinc-700" />
                      )}
                    </div>
                  )}
                  <div className="absolute top-2 right-2 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-black/80 text-white border border-white/10">
                    {randomItem.type === 'movie' ? 'Filme' : 'Série'}
                  </div>
                </div>

                <h3 className="text-lg font-extrabold text-white mb-6 line-clamp-2">{randomItem.title}</h3>

                <div className="flex flex-col sm:flex-row gap-2 justify-center">
                  <Link
                    to={randomItem.type === 'movie' ? `/filmes/${randomItem.id}` : `/series/${randomItem.id}`}
                    onClick={handleCloseRoulette}
                    className={`flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm transition-colors ${
                      isSpinning ? 'pointer-events-none opacity-50' : ''
                    }`}
                  >
                    Ver Detalhes
                  </Link>
                  <button
                    type="button"
                    onClick={() => spinRoulette(rouletteType)}
                    disabled={isSpinning}
                    className="py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 font-semibold text-sm transition-colors disabled:opacity-50"
                  >
                    Sortear Outro
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseRoulette}
                    className="py-2.5 px-4 rounded-xl bg-transparent hover:bg-white/[0.05] text-zinc-400 font-semibold text-sm transition-colors"
                  >
                    Fechar
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="aspect-[2/3] w-44 mx-auto mb-6 rounded-2xl border border-dashed border-white/15 bg-[#0d0d13]/80 flex flex-col items-center justify-center p-4 gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Dices className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-zinc-200">
                      {rouletteAvailableCount}{' '}
                      {rouletteType === 'movie'
                        ? rouletteAvailableCount === 1
                          ? 'filme'
                          : 'filmes'
                        : rouletteType === 'serie'
                          ? rouletteAvailableCount === 1
                            ? 'série'
                            : 'séries'
                          : rouletteAvailableCount === 1
                            ? 'título'
                            : 'títulos'}
                    </p>
                    <p className="text-[11px] text-zinc-500 leading-snug">
                      Apenas títulos já lançados entram no sorteio
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 justify-center">
                  <button
                    type="button"
                    onClick={() => spinRoulette(rouletteType)}
                    disabled={rouletteAvailableCount === 0}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Dices className="w-4 h-4" />
                    Sortear
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseRoulette}
                    className="py-2.5 px-4 rounded-xl bg-transparent hover:bg-white/[0.05] text-zinc-400 font-semibold text-sm transition-colors"
                  >
                    Fechar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
