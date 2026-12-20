import { useProfile } from '../hooks/useProfile';
import { CatalogImage } from '../components/CatalogImage';
import { useQuery } from '@tanstack/react-query';
import { RatingModal, AddToListModal } from '../components/DeferredDialogs';
import { Backdrop, CastRail, SummaryText, Poster, TitleIntro, Trailer } from '../components/DetailIntro';
import { calendarYear } from '../utils/calendar';
import { officialSite } from '../utils/links';
import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { 
  serieApi, 
  movieApi,
  favoriteApi, 
  watchlistApi, 
  ratingApi 
} from '../services/api';
import { TmdbSerieDetail, TmdbMovie, RatedSeason } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useAuthStore } from '../store/useAuthStore';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useFavoritesStore } from '../store/useFavoritesStore';
import { useWatchlistStore } from '../store/useWatchlistStore';
import { 
  Star, 
  Heart, 
  Bookmark, 
  Tv, 
  ListPlus, 
  Play, 
  Layers, 
  Edit3,
  ExternalLink,
  Radio
} from 'lucide-react';
import { toast } from 'sonner';

export const SerieDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const serieId = Number(id);
  const { isAuthenticated } = useAuthStore();
  const signIn = () => navigate('/login', {state:{from: window.location.pathname + window.location.search}});
  const { serieRatings } = useUserRatingsStore();

  const isFavorite = useFavoritesStore((state) => state.isFavorite(serieId, 'serie'));
  const toggleFavorite = useFavoritesStore((state) => state.toggleFavorite);
  const setSerieFavorite = useFavoritesStore((state) => state.setSerieFavorite);

  const isInWatchlist = useWatchlistStore((state) => state.inWatchlist(serieId, 'serie'));
  const serieWatchlistStatus = useWatchlistStore((state) => state.getSerieStatus(serieId));
  const toggleWatchlist = useWatchlistStore((state) => state.toggleWatchlist);
  const setSerieWatchlist = useWatchlistStore((state) => state.setSerieWatchlist);
  const setSerieTrackingStatus = useWatchlistStore((state) => state.setSerieTrackingStatus);
  const isCompletedTracking = serieWatchlistStatus === 'COMPLETED';

  const [serie, setSerie] = useState<TmdbSerieDetail | null>(null);
  const [fallbackMovie, setFallbackMovie] = useState<TmdbMovie | null>(null);
  const {settings,allows}=useProfile();
  const { data:suggestions = [] } = useQuery({
    queryKey:['recommendations','serie',serieId],
    enabled:!!serie,
    queryFn: async ({signal}) => (await serieApi.getRecommendations(serieId,signal)).data.results ?? [],
    retry:false,
  });
  const recommendations=suggestions.filter(item=>allows(item)&&(!settings.hideRated||!serieRatings[item.id]));
  const [loading, setLoading] = useState(true);

  // User state
  const [userRating, setUserRating] = useState<number | null>(null);
  const [userComment, setUserComment] = useState<string>('');
  const [userRewatch, setUserRewatch] = useState<number>(0);
  const [seasonRatings, setSeasonRatings] = useState<RatedSeason[]>([]);

  // Modals
  const statusRequest = useRef(0);
  const [changingTracking, setChangingTracking] = useState(false);
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);
  const [isListModalOpen, setIsListModalOpen] = useState(false);
  const [showTrailerModal, setShowTrailerModal] = useState(false);

  useEffect(() => {
    if (serieId) {
      loadSerieDetails();
      if (isAuthenticated) {
        checkUserStatus();
      }
    }
    const refresh = () => { if (isAuthenticated && !document.hidden) void checkUserStatus(); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      statusRequest.current++;
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [serieId, isAuthenticated]);

  const loadSerieDetails = async () => {
    setLoading(true);
    setFallbackMovie(null);
    try {
      const detailRes = await serieApi.getDetails(serieId);
      setSerie(detailRes.data);
    } catch {
      // Fallback: verifica se esse ID existe como filme no TMDB (ex: salvo como série por engano)
      try {
        const movieRes = await movieApi.getDetails(serieId);
        if (movieRes.data) {
          setFallbackMovie(movieRes.data);
        }
      } catch {
        // ID realmente indisponível no TMDB
      }
    } finally {
      setLoading(false);
    }
  };

  const checkUserStatus = async () => {
    const request = ++statusRequest.current;
    try {
      const [favRes, watchRes, rateRes, seasonsRateRes] = await Promise.allSettled([
        favoriteApi.checkSerie(serieId),
        watchlistApi.checkSerie(serieId),
        ratingApi.getSerieRating(serieId),
        ratingApi.getSerieSeasonRatings(serieId),
      ]);

      if (request !== statusRequest.current) return;
      if (favRes.status === 'fulfilled' && favRes.value.data) {
        const data = favRes.value.data as any;
        const isFav = Boolean(data.isFavorite ?? data.favorite);
        setSerieFavorite(serieId, isFav);
      }
      if (watchRes.status === 'fulfilled') {
        const status = watchRes.value.data?.status ?? null;
        const inList = Boolean(watchRes.value.data && (watchRes.value.data.isWatchlist ?? status));
        setSerieWatchlist(serieId, inList, status);
      }
      if (rateRes.status === 'fulfilled' && rateRes.value.data) {
        setUserRating(rateRes.value.data.rating);
        setUserComment(rateRes.value.data.comment || '');
        setUserRewatch(rateRes.value.data.rewatchCount || 0);
      } else {
        setUserRating(null);
      }
      if (seasonsRateRes.status === 'fulfilled' && Array.isArray(seasonsRateRes.value.data)) {
        setSeasonRatings(seasonsRateRes.value.data);
      } else {
        setSeasonRatings([]);
      }
    } catch (err) {
      // Non-blocking
    }
  };

  const handleToggleFavorite = async () => {
    if (!isAuthenticated) {
      signIn();
      return;
    }
    try {
      const isNowFav = await toggleFavorite(serieId, 'serie');
      if (isNowFav) {
        toast.success('Adicionado aos favoritos!');
      } else {
        toast.info('Removido dos favoritos');
      }
    } catch (err) {
      toast.error('Erro ao atualizar favoritos');
    }
  };

  const handleToggleWatchlist = async () => {
    if (!isAuthenticated) {
      signIn();
      return;
    }
    try {
      statusRequest.current++;
      setChangingTracking(true);
      if (!isInWatchlist && userRating !== null) {
        await setSerieTrackingStatus(serieId, 'COMPLETED');
        toast.success('Série adicionada ao acompanhamento do LifeOS!');
        return;
      }
      const wasCompleted = isCompletedTracking;
      const isNowIn = await toggleWatchlist(serieId, 'serie');
      if (isNowIn) {
        toast.success('Adicionado à watchlist!');
      } else {
        toast.info(wasCompleted ? 'Parou de acompanhar no LifeOS' : 'Removido da watchlist');
      }
    } catch (err) {
      toast.error('Erro ao atualizar watchlist');
    } finally {
      setChangingTracking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!serie) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-[#14141c] border border-white/[0.08] rounded-2xl p-6 text-center space-y-4">
          <Tv className="w-10 h-10 text-zinc-500 mx-auto" />
          <h2 className="text-xl font-bold text-white">Série não encontrada (#{serieId})</h2>

          {fallbackMovie ? (
            <div className="space-y-3 pt-1">
              <p className="text-xs text-zinc-300 leading-relaxed">
                Esse ID não existe como série no TMDB, mas corresponde ao filme{' '}
                <span className="font-bold text-white">{fallbackMovie.title}</span>.
              </p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                <Link
                  to={`/filmes/${serieId}`}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
                >
                  Abrir como Filme
                </Link>
                {isInWatchlist && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await watchlistApi.removeSerie(serieId);
                        await watchlistApi.setMovieStatus(serieId, 'PLANNING');
                        useWatchlistStore.getState().removeSerieWatchlist(serieId);
                        useWatchlistStore.getState().setMovieWatchlist(serieId, true);
                        toast.success(`"${fallbackMovie.title}" movido para Filmes na Watchlist!`);
                        navigate(`/filmes/${serieId}`);
                      } catch {
                        toast.error('Erro ao converter na watchlist');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                  >
                    Corrigir na Watchlist
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Esta série não foi encontrada no TMDB (pode ter sido removida ou mesclada).
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {isInWatchlist && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await watchlistApi.removeSerie(serieId);
                        useWatchlistStore.getState().removeSerieWatchlist(serieId);
                        toast.success('Série removida da watchlist');
                        navigate('/watchlist');
                      } catch {
                        toast.error('Erro ao remover da watchlist');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-bold transition-colors"
                  >
                    Remover da Watchlist
                  </button>
                )}
                <Link
                  to="/watchlist"
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200 text-xs font-bold transition-colors"
                >
                  Voltar para Watchlist
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const homepage = officialSite(serie.homepage);
  const trailer = serie.videos?.results?.find(
    (v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')
  );

  const watchProviders = serie['watch/providers']?.results?.BR;

  return (
    <div className="lm-detail">
      <Backdrop item={serie} />
      <div className="lm-wrap lm-detail-content">
        <div className="lm-detail-layout">
          <div className="lm-side">
            <Poster path={serie.poster_path} />
            {/* User Review Display if already rated */}
            {userRating != null && (
              <div className="p-4 bg-zinc-900/80 border border-indigo-500/25 rounded-2xl shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/5 rounded-bl-full -mr-4 -mt-4 blur-xl" />
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/5">
                  <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                    Sua Avaliação
                  </span>
                  <button
                    type="button"
                    onClick={isAuthenticated ? () => setIsRatingModalOpen(true) : signIn}
                    className="flex items-center gap-1 text-xs text-zinc-400 hover:text-indigo-300 font-medium transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                </div>
                <div className="flex items-baseline gap-1.5 mb-2">
                  <Star className="w-6 h-6 fill-amber-400 text-amber-400" />
                  <span className="text-3xl font-extrabold text-white leading-none">
                    {Number(userRating).toFixed(1)}
                  </span>
                  <span className="text-zinc-500 font-medium text-sm">/10</span>
                </div>
                {userRewatch > 0 && (
                  <div className="mb-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-purple-500/20 text-purple-300 text-xs font-semibold border border-purple-500/30">
                      Reassistido {userRewatch}x
                    </span>
                  </div>
                )}
                {userComment ? (
                  <div className="mt-2 pt-2 border-t border-zinc-800/80">
                    <p className="text-xs text-zinc-300 italic leading-relaxed bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-800">
                      "{userComment}"
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 italic mt-1">Sem comentário escrito.</p>
                )}
              </div>
            )}

            {isAuthenticated && <RewatchHistory key={serieId} serieId={serieId}/>}

            {/* Onde Assistir / Watch Providers */}
            {watchProviders && (watchProviders.flatrate || watchProviders.buy) && (
              <div className="p-5 bg-zinc-900/60 border border-zinc-800 rounded-2xl space-y-4">
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                  <Tv className="w-4 h-4 text-amber-400" />
                  Disponível em
                </h3>
                {watchProviders.flatrate && (
                  <div>
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block mb-2">Streaming</span>
                    <div className="flex flex-wrap gap-2">
                      {watchProviders.flatrate.map((provider) => (
                        <div
                          key={provider.provider_id}
                          className="flex items-center gap-2 bg-zinc-950/80 px-2.5 py-1.5 rounded-xl border border-zinc-800"
                          title={provider.provider_name}
                        >
                          <img loading="lazy" decoding="async"
                            src={`https://image.tmdb.org/t/p/w92${provider.logo_path}`}
                            alt={provider.provider_name}
                            className="w-5 h-5 rounded-md"
                          />
                          <span className="text-xs text-zinc-300 font-medium">{provider.provider_name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {watchProviders.buy && (
                  <div>
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block mb-2">Comprar</span>
                    <div className="flex flex-wrap gap-2">
                      {watchProviders.buy.map((provider) => (
                        <div
                          key={provider.provider_id}
                          className="flex items-center gap-2 bg-zinc-950/80 px-2.5 py-1.5 rounded-xl border border-zinc-800"
                          title={provider.provider_name}
                        >
                          <img loading="lazy" decoding="async"
                            src={`https://image.tmdb.org/t/p/w92${provider.logo_path}`}
                            alt={provider.provider_name}
                            className="w-5 h-5 rounded-md"
                          />
                          <span className="text-xs text-zinc-300 font-medium">{provider.provider_name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Detalhes Técnicos */}
            {Boolean(serie.networks?.length || serie.created_by?.length || serie.production_companies?.length) && (
              <div className="p-5 bg-zinc-900/60 border border-zinc-800 rounded-2xl space-y-4">
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  Detalhes Técnicos
                </h3>
                {serie.networks && serie.networks.length > 0 && (
                  <div>
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider flex items-center gap-1 mb-1.5">
                      <Tv className="w-3.5 h-3.5 text-zinc-400" /> Emissora Original
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {serie.networks.map((net) => (
                        <span key={net.id} className="px-2 py-0.5 bg-zinc-800 text-zinc-200 text-xs font-semibold rounded-md border border-zinc-700">
                          {net.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {serie.created_by && serie.created_by.length > 0 && (
                  <div>
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block mb-1">
                      Criadores
                    </span>
                    <div className="space-y-0.5">
                      {serie.created_by.map((creator) => (
                        <p key={creator.id} className="text-xs text-zinc-300 font-medium">
                          {creator.name}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
                {serie.production_companies && serie.production_companies.length > 0 && (
                  <div>
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block mb-1.5">
                      Produtoras
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {serie.production_companies.slice(0, 5).map((comp) => (
                        <span key={comp.id} className="px-2 py-0.5 bg-zinc-800/60 text-zinc-400 text-xs rounded-md border border-zinc-800">
                          {comp.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lm-body">
            <TitleIntro item={serie} />
            {/* Action Bar */}
            <div className="lm-detail-buttons">
              {/* Rate button with prominent highlight */}
              <button data-rate
                type="button"
                onClick={isAuthenticated ? () => setIsRatingModalOpen(true) : signIn}
                className={`flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl transition-all shadow-md cursor-pointer ${
                  userRating
                    ? 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/40 font-semibold shadow-sm hover:scale-[1.02]'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-indigo-600/25 hover:shadow-indigo-600/40 hover:scale-[1.02] active:scale-[0.98]'
                }`}
              >
                <Star className={`w-4 h-4 ${userRating ? 'fill-amber-400 text-amber-400' : 'fill-white/80 text-white/80'}`} />
                <span>{userRating ? `Minha Nota: ${Number(userRating).toFixed(1)}/10` : 'Avaliar Série'}</span>
              </button>

              {/* Watch Trailer */}
              {trailer && (
                <button
                  type="button"
                  onClick={() => setShowTrailerModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-red-600/20 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  Trailer Oficial
                </button>
              )}

              {/* Watchlist / LifeOS Tracking toggle button */}
              <button
                type="button"
                disabled={changingTracking}
                onClick={handleToggleWatchlist}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border transition-all cursor-pointer ${
                  isCompletedTracking
                    ? 'bg-sky-500/20 border-sky-500/50 text-sky-300 hover:bg-sky-500/30'
                    : isInWatchlist
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/30'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800'
                }`}
                title={
                  isCompletedTracking
                    ? 'Série acompanhada no LifeOS (novas temporadas e rewatch). Clique para parar de acompanhar.'
                    : isInWatchlist
                      ? 'Remover da Watchlist'
                      : userRating !== null
                        ? 'Acompanhar no LifeOS para receber novas temporadas e controlar rewatch'
                        : 'Adicionar à Watchlist'
                }
              >
                {isCompletedTracking || (!isInWatchlist && userRating !== null) ? (
                  <Radio className={`w-4 h-4 ${isCompletedTracking ? 'text-sky-300' : 'text-sky-400'}`} />
                ) : (
                  <Bookmark className={`w-4 h-4 ${isInWatchlist ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                )}
                <span>
                  {isCompletedTracking
                    ? 'Acompanhando no LifeOS'
                    : isInWatchlist
                      ? 'Na Watchlist'
                      : userRating !== null
                        ? 'Acompanhar no LifeOS'
                        : 'Quero Assistir'}
                </span>
              </button>

              {/* Favorite button */}
              <button
                type="button"
                onClick={handleToggleFavorite}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isFavorite
                    ? 'bg-red-500/20 border-red-500/50 text-red-500 hover:bg-red-500/30'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800'
                }`}
                aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                title={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-red-500' : ''}`} /><span className="lm-favorite-label">{isFavorite?'Favoritado':'Favoritar'}</span>
              </button>

              {/* Add to Custom List */}
              <button
                type="button"
                onClick={isAuthenticated ? () => setIsListModalOpen(true) : signIn}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <ListPlus className="w-4 h-4 text-indigo-400" />
                Listas
              </button>

              {/* Official Homepage */}
              {homepage && (
                <button
                  type="button"
                  onClick={() => window.open(homepage, '_blank', 'noopener,noreferrer')}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
                  title="Site Oficial"
                >
                  <ExternalLink className="w-4 h-4" />
                  Site Oficial
                </button>
              )}
            </div>

            {/* Genres */}
            <div className="lm-genres">
              {serie.genres?.map((g) => (
                <span
                  key={g.id}
                  className="px-3 py-1 bg-zinc-900/90 text-zinc-300 text-xs font-semibold rounded-lg border border-zinc-800"
                >
                  {g.name}
                </span>
              ))}
            </div>

            {/* Overview */}
            <SummaryText key={serie.id} text={serie.overview || 'Nenhuma sinopse disponível em português.'}/>

            {!!serie.seasons?.length && <div className="pt-4 lm-seasons">
              <h2 className="text-xl sm:text-2xl font-bold text-white mb-4 flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-400" />
                Temporadas ({serie.seasons?.length || 0})
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {serie.seasons?.map((season) => (
                  <Link
                    key={season.id}
                    to={`/series/${serie.id}/season/${season.season_number}`}
                    className="group flex gap-4 p-4 rounded-xl bg-zinc-900/60 border border-zinc-800/80 hover:border-indigo-500/40 hover:bg-zinc-900 transition-all"
                  >
                    <div className="w-16 h-24 sm:w-20 sm:h-28 flex-shrink-0 rounded-lg overflow-hidden bg-zinc-950">
                      <CatalogImage loading="lazy" decoding="async"
                        src={
                          season.poster_path
                            ? `https://image.tmdb.org/t/p/w185${season.poster_path}`
                            : ''
                        }
                        alt={season.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="flex-1 flex flex-col justify-center">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-white group-hover:text-indigo-300 transition-colors">
                          {season.name}
                        </h3>
                        {(() => {
                          const sr = seasonRatings.find((r) => r.seasonNumber === season.season_number);
                          return sr ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-300 shrink-0 tabular-nums">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {Number(sr.rating).toFixed(1)}
                            </span>
                          ) : null;
                        })()}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">
                        {season.episode_count} episódios
                      </p>
                      {season.air_date && (
                        <p className="text-xs text-zinc-500 mt-0.5">
                          Estreia: {calendarYear(season.air_date)}
                        </p>
                      )}
                      <span className="text-xs font-semibold text-indigo-400 mt-2 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                        Ver episódios &rarr;
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>}

            {/* Cast Carousel */}
            {serie.credits?.cast && serie.credits.cast.length > 0 && (
            <CastRail cast={serie.credits.cast}/>
            )}
          </div>
        </div>

        {/* Recommendations */}
        {recommendations.length > 0 && (
          <div className="lm-recommendations">
            <h3 className="text-xl font-bold text-white mb-4">Séries semelhantes</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 w-full">
              {recommendations.slice(0, 6).map((rec) => (
                <MediaCard
                  key={rec.id}
                  id={rec.id}
                  title={rec.name}
                  posterPath={rec.poster_path}
                  voteAverage={rec.vote_average}
                  releaseDate={rec.first_air_date}
                  type="serie"
                  userRating={serieRatings[rec.id] || null}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Trailer Modal */}
      {showTrailerModal && trailer && <Trailer video={trailer.key} close={() => setShowTrailerModal(false)} />}

      <RatingModal
        isOpen={isRatingModalOpen}
        onClose={() => setIsRatingModalOpen(false)}
        mediaId={serieId}
        mediaType="serie"
        mediaTitle={serie.name}
        posterPath={serie.poster_path}
        genres={serie.genres?.map((g) => g.name)}
        seasonRatings={seasonRatings}
        initialRating={userRating || 0}
        initialComment={userComment}
        initialRewatchCount={userRewatch}
        onSuccess={checkUserStatus}
      />

      <AddToListModal
        isOpen={isListModalOpen}
        onClose={() => setIsListModalOpen(false)}
        mediaId={serieId}
        mediaType="serie"
        mediaTitle={serie.name}
        posterPath={serie.poster_path}
        backdropPath={serie.backdrop_path}
        voteAverage={serie.vote_average}
        releaseYear={serie.first_air_date ? calendarYear(serie.first_air_date) : undefined}
      />
    </div>
  );
};

const rewatchStates = {ACTIVE:'Em andamento', COMPLETED:'Concluída', CANCELLED:'Cancelada'};
const dateLabel = (value:string) => new Date(value).toLocaleDateString('pt-BR');

function RewatchHistory({serieId}:{serieId:number}) {
  const owner = useAuthStore(state=>state.user?.id);
  const [open,setOpen] = useState(false);
  const history = useQuery({
    queryKey:['rewatches',owner,serieId],
    enabled:open && owner!=null,
    queryFn:async ({signal})=>(await watchlistApi.rewatchHistory(serieId,signal)).data,
    staleTime:30_000, retry:1,
  });
  return <details className="lm-rewatch-log" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Histórico de revisões</summary>
    {open && (history.isPending ? <p role="status">Carregando histórico…</p>
      : history.isError ? <p>Não foi possível carregar o histórico. <button type="button"
        onClick={()=>history.refetch()}>Tentar novamente</button></p>
      : !history.data.length ? <p>Ao escolher “Rever” no LifeOS, suas próximas revisões aparecerão aqui.</p>
      : <ol>{history.data.map(item=><li key={item.id}>
          <strong data-state={item.state}>{rewatchStates[item.state]}</strong>
          <span>{dateLabel(item.startedAt)}{item.endedAt && ' – '+dateLabel(item.endedAt)}</span>
          {item.state!=='ACTIVE' && <span>{item.watchedCount} {item.watchedCount===1?'episódio':'episódios'}</span>}
        </li>)}</ol>)}
  </details>;
}
