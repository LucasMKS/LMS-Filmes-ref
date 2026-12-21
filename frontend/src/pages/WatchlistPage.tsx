import { cardLimit, useCardWindow } from '../hooks/useCardWindow';
import { EmptyLibrary, LoadingGrid, LoadNotice, type LoadIssue } from '../components/LibraryState';
import { usePageLimit } from '../hooks/usePagePosition';
import { useLibraryFilters } from '../hooks/useLibraryFilters';
import { useProfile } from '../hooks/useProfile';
import { X, Film, Tv, Dices, AlertTriangle, Trash2, Radio } from 'lucide-react';
import { Modal } from '../components/Modal';
import { CatalogImage } from '../components/CatalogImage';
import { LoadMore } from '../components/LoadMore';
import { LibraryHeader, MediaFilters } from '../components/LibraryHeader';
import { useAuthStore } from '../store/useAuthStore';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { watchlistApi } from '../services/api';
import { WatchlistMovie, WatchlistSerie, MovieCard, SerieCard } from '../types';
import { MediaCard, PosterScore } from '../components/MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useWatchlistStore } from '../store/useWatchlistStore';
import { useActorMediaSearch } from '../hooks/useActorMediaSearch';
import { getReleaseTimestamp, isMediaReleased } from '../utils/mediaFilters';
import { toast } from 'sonner';


type EnrichedWatchlistMovie = WatchlistMovie & {
  resolved?: boolean;
  details?: MovieCard;
  fallbackSerie?: SerieCard;
};

type EnrichedWatchlistSerie = WatchlistSerie & {
  resolved?: boolean;
  details?: SerieCard;
  fallbackMovie?: MovieCard;
};

export const WatchlistPage: React.FC = () => {
  const { movieRatings, serieRatings } = useUserRatingsStore();
  const watchlistStore = useWatchlistStore();
  const owner = useAuthStore(state => state.user?.id);

  const {tab,searchQuery,setSearchQuery,releaseFilter,setReleaseFilter,minRating,setMinRating,
    sortBy,setSortBy,viewMode,handleViewModeChange,resetFilters,update}=useLibraryFilters('watchlist');
  const filterType=tab==='acompanhando'?'completed':tab==='filmes'?'movie':tab==='series'?'serie':'all';
  const setFilterType=(type:'all'|'movie'|'serie'|'completed')=>{
    update({aba:type==='all'?null:{movie:'filmes',serie:'series',completed:'acompanhando'}[type]});
  };
  const [visibleLimit, setVisibleLimit] = usePageLimit(24);

  const { matchedMediaKeys, matchedActorNames, searchingActors } = useActorMediaSearch(searchQuery);

  const [allMovies, setMovieItems] = useState<EnrichedWatchlistMovie[]>([]);
  const [allSeries, setSerieItems] = useState<EnrichedWatchlistSerie[]>([]);
  const {allows,reduceMotion,settings,loading:readingProfile}=useProfile();
  const movieItems=useMemo(()=>allMovies.filter(item=>allows(item.details || item.fallbackSerie)),[allMovies,allows]);
  const serieItems=useMemo(()=>allSeries.filter(item=>allows(item.details || item.fallbackMovie)),[allSeries,allows]);
  const [loading, setLoading] = useState(true);
  const [issue,setIssue]=useState<LoadIssue>();
  const filterTracked = !!searchQuery.trim() || releaseFilter!=='all' || minRating!=='all';
  const filterCatalog = filterTracked || settings.hiddenGenres.length > 0;
  const requestId = useRef(0);

  // Roleta Aleatória
  const [randomItem, setRandomItem] = useState<{
    id: number;
    title: string;
    poster: string | null;
    vote: number;
    type: 'movie' | 'serie';
  } | null>(null);
  const [rouletteType, setRouletteType] = useState<'all' | 'movie' | 'serie'>('all');
  const [isRandomDialogOpen, setIsRandomDialogOpen] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const spinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelDraw = () => {
    if (spinTimer.current) {
      clearTimeout(spinTimer.current);
      spinTimer.current = null;
    }
  };

  useEffect(() => {
    return () => cancelDraw();
  }, []);

  useEffect(() => {
    void loadWatchlist();
    const refresh = () => { if (!document.hidden) void loadWatchlist(); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      requestId.current++;
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [owner]);


  const retryWatchlist=()=>{setLoading(true);void loadWatchlist();};
  const loadWatchlist = async () => {
    setIssue(undefined);
    const request = ++requestId.current;
    try {
      const [moviesRes, seriesRes] = await Promise.all([
        watchlistApi.getUserMovies(),
        watchlistApi.getUserSeries(),
      ]);

      if (request !== requestId.current) return;
      watchlistStore.applySnapshot(moviesRes.data, seriesRes.data);
      setMovieItems((moviesRes.data || []).map(m=>({...m,movieId:Number(m.movieId)})));
      setSerieItems((seriesRes.data || []).filter(s=>s.status!=='DROPPED').map(s=>({...s,serieId:Number(s.serieId)})));
    } catch {
      if(request===requestId.current)setIssue('failed');
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  };

  const handleRemoveMovie = async (movieId: number) => {
    try {
      await watchlistApi.removeMovie(movieId);
      watchlistStore.removeMovieWatchlist(movieId);
      setMovieItems(prev => prev.filter(m => m.movieId !== movieId));
      toast.info('Removido da watchlist');
    } catch {
      toast.error('Erro ao remover');
    }
  };

  const handleRemoveSerie = async (serieId: number) => {
    try {
      await watchlistApi.removeSerie(serieId);
      watchlistStore.removeSerieWatchlist(serieId);
      setSerieItems(prev => prev.filter(s => s.serieId !== serieId));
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
          resolved: true,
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
    () => serieItems.filter((s) => s.status !== 'COMPLETED' && s.status !== 'DROPPED'),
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
      if (sortBy === 'added-desc') return bAdded - aAdded;
      if (sortBy === 'added-asc') return aAdded - bAdded;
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

  const split = viewMode === 'split' && filterType === 'all';
  const sortedMovies = useMemo(() => {
    if (!split) return filteredMovies;
    const wrapped = filteredMovies.map((m) => ({ type: 'movie' as const, data: m }));
    return sortUnified(wrapped).map((w) => w.data as EnrichedWatchlistMovie);
  }, [filteredMovies, sortBy, split]);

  const sortedSeries = useMemo(() => {
    if (!split) return filteredSeries;
    const wrapped = filteredSeries.map((s) => ({ type: 'serie' as const, data: s }));
    return sortUnified(wrapped).map((w) => w.data as EnrichedWatchlistSerie);
  }, [filteredSeries, sortBy, split]);

  const unifiedList = useMemo(() => {
    if (split) return [];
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
  }, [split, filterType, filteredMovies, filteredSeries, filteredCompletedSeries, sortBy]);

  const totalCount = split ? sortedMovies.length + sortedSeries.length : unifiedList.length;
  const visibleItems = unifiedList.slice(0, visibleLimit);

  // A ordem de inclusão já está na lista pessoal. Só as outras ordens e
  // filtros de catálogo exigem conhecer os cartões antes de recortar a página.
  const limit = cardLimit(visibleLimit);
  const fullOrder = !sortBy.startsWith('added-');
  const movieIds: number[] = [];
  const serieIds: number[] = [];
  const addMovie = (m: EnrichedWatchlistMovie) => { if (!m.resolved) movieIds.push(m.movieId); };
  const addSerie = (s: EnrichedWatchlistSerie) => { if (!s.resolved) serieIds.push(s.serieId); };
  if (filterCatalog || fullOrder || isRandomDialogOpen) {
    if (filterCatalog || isRandomDialogOpen || filterType==='all' || filterType==='movie') allMovies.forEach(addMovie);
    allSeries.forEach(s => {
      const selected = s.status==='COMPLETED' ? filterType==='completed'
        : isRandomDialogOpen || filterType==='all' || filterType==='serie';
      if (filterCatalog || selected) addSerie(s);
    });
  } else if (split) {
    sortedMovies.slice(0,limit).forEach(addMovie);
    sortedSeries.slice(0,limit).forEach(addSerie);
  } else {
    unifiedList.slice(0,limit).forEach(entry => entry.type==='movie' ? addMovie(entry.data) : addSerie(entry.data));
  }
  const waiting = useCardWindow(movieIds, serieIds, !loading && !readingProfile, true,
    (movies, series, {moviesBatch,seriesBatch,fallbackMovies,fallbackSeries,partial}) => {
      if (partial) setIssue('partial');
      if (movies.size) setMovieItems(prev=>prev.map(m=>movies.has(m.movieId)
        ? {...m, resolved:true, details:moviesBatch[m.movieId], fallbackSerie:fallbackSeries[m.movieId]} : m));
      if (series.size) setSerieItems(prev=>prev.map(s=>series.has(s.serieId)
        ? {...s, resolved:true, details:seriesBatch[s.serieId], fallbackMovie:fallbackMovies[s.serieId]} : s));
    });
  const activeReady = movieItems.every(m=>m.resolved) && activeSerieItems.every(s=>s.resolved);

  const rouletteMovies = useMemo(
    () =>
      sortedMovies
        .filter(
          (m): m is EnrichedWatchlistMovie & { details: MovieCard } =>
            Boolean(m.details) && isMediaReleased(m.details?.release_date)
        )
        .map((m) => ({
          id: m.movieId,
          title: m.details.title,
          poster: m.details.poster_path || null,
          vote: m.details.vote_average,
          type: 'movie' as const,
        })),
    [sortedMovies]
  );

  const rouletteSeries = useMemo(
    () =>
      sortedSeries
        .filter(
          (s): s is EnrichedWatchlistSerie & { details: SerieCard } =>
            Boolean(s.details) && isMediaReleased(s.details?.first_air_date)
        )
        .map((s) => ({
          id: s.serieId,
          title: s.details.name,
          poster: s.details.poster_path || null,
          vote: s.details.vote_average,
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
    cancelDraw();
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

    const choices = randomItem && listToPick.length>1
      ? listToPick.filter(item=>item.type!==randomItem.type || item.id!==randomItem.id)
      : listToPick;
    const selected=choices[Math.floor(Math.random()*choices.length)];
    setRandomItem(null);
    setIsSpinning(true);
    const finish=()=>{
      spinTimer.current=null;
      setRandomItem(selected);
      setIsSpinning(false);
    };
    if(reduceMotion()) finish();
    else spinTimer.current=setTimeout(finish,550);
  };

  const handleOpenRoulette = () => {
    if (activeReady && rouletteMovies.length + rouletteSeries.length === 0) {
      toast.error('Nenhum título já lançado disponível nos filtros atuais para sortear!');
      return;
    }
    const initialType: 'all' | 'movie' | 'serie' =
      filterType === 'movie' && rouletteMovies.length > 0
        ? 'movie'
        : filterType === 'serie' && rouletteSeries.length > 0
          ? 'serie'
          : 'all';
    cancelDraw();
    setIsSpinning(false);
    setRandomItem(null);
    setRouletteType(initialType);
    setIsRandomDialogOpen(true);
  };

  const handleRouletteTypeChange = (nextType: 'all' | 'movie' | 'serie') => {
    cancelDraw();
    setIsSpinning(false);
    setRandomItem(null);
    setRouletteType(nextType);
  };

  const handleCloseRoulette = () => {
    cancelDraw();
    setIsSpinning(false);
    setIsRandomDialogOpen(false);
  };

  const renderMovieCard = (item: EnrichedWatchlistMovie, keyPrefix: string) => {
    if (!item.resolved) return <div className="lm-loading" aria-hidden key={keyPrefix+"-pending-"+item.movieId}/>;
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
      <MediaCard showType={!split}
        key={`${keyPrefix}-${item.movieId}`}
        id={item.movieId}
        title={item.details.title}
        posterPath={item.details.poster_path || null}
        voteAverage={item.details.vote_average || 0}
        releaseDate={item.details.release_date}
        type="movie"
        userRating={movieRatings[item.movieId] || null}
        onWatchlistChange={(_, status) => {
          if (!status) setMovieItems(prev => prev.filter(m => m.movieId !== item.movieId));
        }}
      />
    );
  };

  const renderSerieCard = (item: EnrichedWatchlistSerie, keyPrefix: string) => {
    if (!item.resolved) return <div className="lm-loading" aria-hidden key={keyPrefix+"-pending-"+item.serieId}/>;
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
      <MediaCard showType={!split}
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
          if (!status) setSerieItems(prev => prev.filter(s => s.serieId !== item.serieId));
        }}
      />
    );
  };

  return (
    <div className="lm-library">
      <div className="lm-wrap">
        <LibraryHeader
          search={searchQuery} onSearch={setSearchQuery} actors={matchedActorNames} searching={searchingActors}
          title="Minha watchlist" count={movieItems.length + activeSerieItems.length}
          mode={filterType === 'all' ? viewMode : undefined} onMode={handleViewModeChange}
          active={hasActiveFilters} reset={resetFilters} surprise={issue==='failed'?undefined:handleOpenRoulette}
          tabs={<>
            <button aria-pressed={filterType==='all'} onClick={()=>setFilterType('all')}>Todos</button>
            <button aria-pressed={filterType==='movie'} onClick={()=>setFilterType('movie')}>Filmes ({filteredMovies.length})</button>
            <button aria-pressed={filterType==='serie'} onClick={()=>setFilterType('serie')}>Séries ({filteredSeries.length})</button>
            {(completedSerieItems.length>0 || filterType==='completed') &&
              <button aria-pressed={filterType==='completed'} onClick={()=>setFilterType('completed')}>
                <Radio size={15}/>Acompanhando ({waiting && filterCatalog ? '…' : filteredCompletedSeries.length})
              </button>}
          </>}>
          <MediaFilters release={releaseFilter} onRelease={setReleaseFilter} rating={minRating} onRating={setMinRating}
            sort={sortBy} onSort={setSortBy} upcoming={activeReady ? upcomingCount : undefined}/>
        </LibraryHeader>

        {filterType === 'completed' && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-sky-500/20 bg-sky-500/10 px-4 py-3 text-xs text-sky-200">
            <Radio className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              O <strong>LifeOS</strong> mantém seu progresso e as próximas temporadas destas séries. Elas ficam fora da lista de títulos para assistir.
            </span>
          </div>
        )}

        {!loading && issue==='partial' && <LoadNotice partial retry={retryWatchlist}/>}
        {loading || readingProfile || (waiting && (filterCatalog || fullOrder)) ? <LoadingGrid label="Carregando watchlist"/> :
        issue==='failed' ? <LoadNotice retry={retryWatchlist}/> :
        !totalCount ? issue ? null :
          <EmptyLibrary title={filterType==='completed'?'Nenhuma série acompanhada':'Sua watchlist está vazia'}
            help={filterType==='completed'?'Séries que você acompanha no LifeOS aparecem aqui.':'Guarde os filmes e séries que quer assistir usando o marcador nos cartões.'}
            hidden={filterType==='completed'?allSeries.some(s=>s.status==='COMPLETED'):
              !!allMovies.length||allSeries.some(s=>s.status!=='COMPLETED'&&s.status!=='DROPPED')}
            clear={filterTracked || filterType==='movie' || filterType==='serie'?resetFilters:undefined}/>
        : viewMode === 'split' && filterType === 'all' ? (
          /* MODO LADO A LADO (SPLIT VIEW) */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Coluna da Esquerda: Filmes */}
            <div className="lm-lib-group flex flex-col">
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
            <div className="lm-lib-group flex flex-col">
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
                <LoadMore busy={waiting} load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais títulos ("+(Math.max(0, sortedMovies.length - visibleLimit) + Math.max(0, sortedSeries.length - visibleLimit))+" restantes)"}/>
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
                <LoadMore busy={waiting} load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais títulos ("+(totalCount - visibleLimit)+" restantes)"}/>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal da Roleta da Watchlist */}
      {isRandomDialogOpen && (
        <Modal title="Roleta da watchlist" className="lm-draw" close={handleCloseRoulette}>
          <div>
            <div className="lm-dialog-head">
              <h2>Roleta da watchlist</h2>
              <button onClick={handleCloseRoulette} aria-label="Fechar roleta"><X size={18}/></button>
            </div>
            <p>Somente títulos já lançados nos filtros atuais.</p>
            {waiting ? <p role="status">Preparando sorteio…</p> : <>
            <div className="lm-switch" role="group" aria-label="Tipo de título">
              {(['all','movie','serie'] as const).map((kind,i)=>{
                const count=[rouletteMovies.length+rouletteSeries.length,rouletteMovies.length,rouletteSeries.length][i];
                return <button key={kind} disabled={isSpinning || !count} aria-pressed={rouletteType===kind}
                  onClick={()=>handleRouletteTypeChange(kind)}>{['Todos','Filmes','Séries'][i]} ({count})</button>;
              })}
            </div>
            <div className="lm-draw-stage" role="status" aria-live="polite">
              {randomItem ? <>
                <div className="lm-poster">
                  <CatalogImage src={randomItem.poster?'https://image.tmdb.org/t/p/w342'+randomItem.poster:''} alt=""/>
                  <PosterScore vote={randomItem.vote}/>
                </div>
                <div><small>{randomItem.type==='movie'?'Filme':'Série'}</small>
                  <h3>{randomItem.title}</h3>
                  <Link className="lm-primary" to={(randomItem.type==='movie'?'/filmes/':'/series/')+randomItem.id}
                    onClick={handleCloseRoulette}>Ver detalhes</Link></div>
              </> : <div className="lm-draw-ready">
                <Dices size={44} className={isSpinning?'lm-rolling':''}/>
                <h3>{isSpinning?'Sorteando…':'O que assistir hoje?'}</h3>
                <p>{rouletteAvailableCount} {rouletteAvailableCount===1?'opção disponível':'opções disponíveis'}</p>
              </div>}
            </div>
            {(!randomItem||rouletteAvailableCount>1)&&<button className="lm-draw-start" disabled={isSpinning || !rouletteAvailableCount}
              onClick={()=>spinRoulette(rouletteType)}><Dices size={18}/>{randomItem?'Sortear outro':'Sortear'}</button>}
            </>}
          </div>
        </Modal>
      )}
    </div>
  );
};
