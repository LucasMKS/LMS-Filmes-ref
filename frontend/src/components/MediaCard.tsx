import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, Heart, Bookmark, Eye, Film, Tv, Users, MessageSquare } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useFavoritesStore } from '../store/useFavoritesStore';
import { useWatchlistStore } from '../store/useWatchlistStore';
import { isMediaReleased } from '../utils/mediaFilters';
import { toast } from 'sonner';

interface MediaCardProps {
  id: number;
  title: string;
  posterPath: string | null;
  voteAverage: number;
  releaseDate?: string;
  type: 'movie' | 'serie';
  isFavoriteInitial?: boolean;
  watchlistStatusInitial?: string | null;
  userRating?: {
    rating: string | number;
    comment?: string;
    rewatchCount?: number;
  } | null;
  onFavoriteChange?: (id: number, isFav: boolean) => void;
  onWatchlistChange?: (id: number, status: string | null) => void;
  onQuickView?: () => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  id,
  title,
  posterPath,
  voteAverage,
  releaseDate,
  type,
  isFavoriteInitial,
  watchlistStatusInitial,
  userRating = null,
  onFavoriteChange,
  onWatchlistChange,
  onQuickView,
}) => {
  const { isAuthenticated } = useAuthStore();
  const isFavInStore = useFavoritesStore((state) =>
    type === 'movie'
      ? state.favoriteMovieIds.has(Number(id))
      : state.favoriteSerieIds.has(Number(id))
  );
  const toggleFavoriteStore = useFavoritesStore((state) => state.toggleFavorite);

  const isInWatchlistStore = useWatchlistStore((state) =>
    type === 'movie'
      ? state.watchlistMovieIds.has(Number(id))
      : state.watchlistSerieIds.has(Number(id))
  );
  const serieWatchlistStatus = useWatchlistStore((state) =>
    type === 'serie' ? state.serieStatuses[Number(id)] || null : null
  );
  const toggleWatchlistStore = useWatchlistStore((state) => state.toggleWatchlist);

  const isFavorite = isFavoriteInitial !== undefined ? isFavoriteInitial : isFavInStore;
  const inWatchlist = watchlistStatusInitial !== undefined ? Boolean(watchlistStatusInitial) : isInWatchlistStore;
  const isCompletedTracking =
    type === 'serie' &&
    ((watchlistStatusInitial ?? serieWatchlistStatus)?.toUpperCase() === 'COMPLETED');

  const [loadingFav, setLoadingFav] = useState(false);
  const [loadingWatchlist, setLoadingWatchlist] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  // w342 é ~50% mais leve que w500, garantindo nitidez máxima no mobile sem pesar na rede
  const posterSrc = posterPath ? `https://image.tmdb.org/t/p/w342${posterPath}` : null;
  const posterSrcSet = posterPath
    ? `https://image.tmdb.org/t/p/w342${posterPath} 1x, https://image.tmdb.org/t/p/w500${posterPath} 2x`
    : undefined;

  const year =
    releaseDate && /^\d{4}/.test(releaseDate.trim())
      ? parseInt(releaseDate.trim().slice(0, 4), 10)
      : null;
  const isUpcoming = !isMediaReleased(releaseDate);
  const detailUrl = type === 'movie' ? `/filmes/${id}` : `/series/${id}`;
  const hasUserRating = userRating && userRating.rating && Number(userRating.rating) > 0;

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.error('Faça login para adicionar aos favoritos');
      return;
    }

    setLoadingFav(true);
    try {
      const nextFav = await toggleFavoriteStore(id, type);
      onFavoriteChange?.(id, nextFav);
      if (nextFav) {
        toast.success('Adicionado aos favoritos!');
      } else {
        toast.info('Removido dos favoritos');
      }
    } catch {
      toast.error('Erro ao atualizar favorito');
    } finally {
      setLoadingFav(false);
    }
  };

  const handleToggleWatchlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.error('Faça login para gerenciar sua watchlist');
      return;
    }

    setLoadingWatchlist(true);
    try {
      const nextIn = await toggleWatchlistStore(id, type);
      const status = nextIn ? (type === 'serie' ? useWatchlistStore.getState().getSerieStatus(id) : 'PLANNING') : null;
      onWatchlistChange?.(id, status);
      if (nextIn) {
        toast.success(status === 'COMPLETED' ? 'Acompanhando no LifeOS' : 'Adicionado à watchlist!');
      } else {
        toast.info(isCompletedTracking ? 'Parou de acompanhar no LifeOS' : 'Removido da watchlist');
      }
    } catch {
      toast.error('Erro ao atualizar watchlist');
    } finally {
      setLoadingWatchlist(false);
    }
  };

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0f1320] transition-all duration-300 hover:-translate-y-1.5 hover:border-indigo-500/30 hover:shadow-[0_12px_40px_rgba(0,0,0,0.6)]">
      {/* Top subtle glow on hover */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/40 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-30" />

      {/* Poster Container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
        <Link to={detailUrl} className="block w-full h-full">
          {posterSrc && !imgError ? (
            <img
              src={posterSrc}
              srcSet={posterSrcSet}
              alt={title}
              loading="lazy"
              decoding="async"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgError(true)}
              className={`w-full h-full object-cover transition-all duration-500 group-hover:scale-105 ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-zinc-900 border border-white/5 select-none">
              {type === 'movie' ? (
                <Film className="w-10 h-10 mb-2 text-indigo-400/40" />
              ) : (
                <Tv className="w-10 h-10 mb-2 text-violet-400/40" />
              )}
              <span className="text-xs font-medium text-zinc-400 line-clamp-2 px-1">{title}</span>
            </div>
          )}
        </Link>

        {/* Gradient dark overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090c15] via-transparent to-transparent opacity-60" />

        {/* Category Badge (Top Left) */}
        <div
          className={`pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md rounded-xl ${
            type === 'movie' ? 'bg-indigo-600/90' : 'bg-violet-600/90'
          }`}
        >
          {type === 'movie' ? <Film className="w-3 h-3" /> : <Tv className="w-3 h-3" />}
          <span>{type === 'movie' ? 'Filme' : 'Série'}</span>
        </div>

        {/* Action Buttons (Top Right - Favorite & Watchlist circular buttons) */}
        <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5">
          {/* Favorite button */}
          <button
            type="button"
            onClick={handleToggleFavorite}
            disabled={loadingFav}
            aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
            className={`h-8 w-8 rounded-full border transition-all duration-300 hover:scale-110 flex items-center justify-center ${
              isFavorite
                ? 'border-pink-500/50 bg-pink-600/90 text-white shadow-[0_4px_12px_rgba(219,39,119,0.35)] backdrop-blur-sm hover:bg-pink-500'
                : 'border-white/10 bg-[#0a0a0f]/60 text-white/60 backdrop-blur-sm hover:bg-[#0a0a0f]/90 hover:text-white hover:border-white/20'
            }`}
            title={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
          >
            <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>

          {/* Watchlist button */}
          <button
            type="button"
            onClick={handleToggleWatchlist}
            disabled={loadingWatchlist}
            aria-label={
              isCompletedTracking
                ? 'Parar de acompanhar no LifeOS'
                : inWatchlist
                  ? 'Remover da Watchlist'
                  : 'Adicionar à Watchlist'
            }
            className={`h-8 w-8 rounded-full border transition-all duration-300 hover:scale-110 flex items-center justify-center ${
              isCompletedTracking
                ? 'border-sky-500/50 bg-sky-600/90 text-white shadow-[0_4px_12px_rgba(2,132,199,0.35)] backdrop-blur-sm hover:bg-sky-500'
                : inWatchlist
                  ? 'border-emerald-500/50 bg-emerald-600/90 text-white shadow-[0_4px_12px_rgba(16,185,129,0.35)] backdrop-blur-sm hover:bg-emerald-500'
                  : 'border-white/10 bg-[#0a0a0f]/60 text-white/60 backdrop-blur-sm hover:bg-[#0a0a0f]/90 hover:text-white hover:border-white/20'
            }`}
            title={
              isCompletedTracking
                ? 'Acompanhando no LifeOS • Clique para parar'
                : inWatchlist
                  ? 'Na Watchlist'
                  : 'Adicionar à Watchlist'
            }
          >
            <Bookmark className={`h-3.5 w-3.5 ${inWatchlist ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Quick View Button (Desktop Center Hover) */}
        {onQuickView && (
          <div className="absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 opacity-0 transition-all duration-300 hidden sm:flex group-hover:opacity-100 group-hover:scale-100 scale-90">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickView();
              }}
              className="h-12 w-12 rounded-full border border-white/10 bg-[#0a0a0f]/80 text-white shadow-2xl backdrop-blur-xl transition-all duration-200 hover:scale-110 hover:bg-indigo-600 hover:border-indigo-500/40 hover:shadow-[0_0_20px_rgba(99,102,241,0.4)] flex items-center justify-center cursor-pointer"
              aria-label="Visualização rápida"
              title="Visualização rápida"
            >
              <Eye className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Rating Badge (Bottom Right) */}
        <div className="pointer-events-none absolute right-3 bottom-3 z-20">
          {hasUserRating ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.15)] backdrop-blur-md">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              <span>{userRating?.rating != null ? Number(userRating.rating).toFixed(1) : '0.0'}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0a0a0f]/75 px-2.5 py-1 text-white/90 backdrop-blur-md">
              <Users className="h-3.5 w-3.5 text-white/60" />
              <span className="text-xs font-bold">
                {voteAverage != null && !isNaN(Number(voteAverage)) && Number(voteAverage) > 0
                  ? Number(voteAverage).toFixed(1)
                  : 'N/A'}
              </span>
            </div>
          )}
        </div>

        {/* Comment Badge (Bottom Left, if comment exists) */}
        {userRating?.comment && (
          <div
            className="pointer-events-none absolute left-3 bottom-3 z-20 flex items-center gap-1 rounded-xl border border-indigo-500/30 bg-indigo-600/90 px-2 py-1 text-white shadow-lg backdrop-blur-md"
            title="Possui comentário"
          >
            <MessageSquare className="h-3 w-3" />
            <span className="text-[10px] font-bold">Comentário</span>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="border-t border-white/[0.05] bg-[#0f1320] px-4 py-3.5 flex flex-col justify-between flex-1">
        <div>
          <Link
            to={detailUrl}
            className="mb-0.5 line-clamp-1 text-sm font-bold text-white/90 transition-colors duration-200 group-hover:text-indigo-300"
            title={title}
          >
            {title}
          </Link>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-white/35 truncate">
              {year ? year : 'Sem data'}
            </p>
            {isUpcoming && (
              <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300">
                Em breve
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
