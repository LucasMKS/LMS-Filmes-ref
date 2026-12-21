import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Star, Heart, Bookmark, Eye, Film, Tv, MessageSquare } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useFavoritesStore } from '../store/useFavoritesStore';
import { useWatchlistStore } from '../store/useWatchlistStore';
import { isMediaReleased } from '../utils/mediaFilters';
import { toast } from 'sonner';

export function PosterScore({vote}:{vote?:number}) {
  const value=Number(vote);
  if (!Number.isFinite(value) || value<=0) return null;
  return <span title="Nota do TMDB" className="lm-score lm-community">
    <Users size={14} aria-hidden="true"/><span className="sr-only">TMDB </span>{value.toFixed(1)}
  </span>;
}

interface MediaCardProps {
  id: number;
  title: string;
  posterPath: string | null;
  voteAverage: number;
  showType?: boolean;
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

export const MediaCard = React.memo(function MediaCard({
  id,
  title,
  posterPath,
  voteAverage,
  showType=false,
  releaseDate,
  type,
  isFavoriteInitial,
  watchlistStatusInitial,
  userRating = null,
  onFavoriteChange,
  onWatchlistChange,
  onQuickView,
}: MediaCardProps) {
  const [failedPoster, setFailedPoster] = useState<string | null>(null);

  const posterSrc = posterPath ? `https://image.tmdb.org/t/p/w342${posterPath}` : null;
  const posterSrcSet = posterPath
    ? `https://image.tmdb.org/t/p/w185${posterPath} 185w, https://image.tmdb.org/t/p/w342${posterPath} 342w, https://image.tmdb.org/t/p/w500${posterPath} 500w`
    : undefined;

  const year =
    releaseDate && /^\d{4}/.test(releaseDate.trim())
      ? parseInt(releaseDate.trim().slice(0, 4), 10)
      : null;
  const isUpcoming = !isMediaReleased(releaseDate);
  const typeLabel = type === 'movie' ? 'Filme' : 'Série';
  const detailUrl = type === 'movie' ? `/filmes/${id}` : `/series/${id}`;
  const hasUserRating = userRating && userRating.rating && Number(userRating.rating) > 0;

  return (
    <article className="lm-card">
      <Link className="lm-title" to={detailUrl}>
        <div className="lm-poster">
          {posterSrc && failedPoster !== posterSrc ?
            <img width={342} height={513} alt="" src={posterSrc} srcSet={posterSrcSet}
              sizes="auto, (max-width: 539px) 45vw, (max-width: 800px) 30vw, (max-width: 980px) 23vw, (max-width: 1180px) 18vw, 205px"
              loading="lazy" decoding="async" onError={()=>setFailedPoster(posterSrc)} /> :
            <div className="lm-art" aria-hidden="true">{type==='movie'?<Film size={36}/>:<Tv size={36}/>}</div>}
          <PosterScore vote={voteAverage}/>
          {showType && <span className="lm-card-type">{typeLabel}</span>}
        </div>
        <h3>{title}</h3>
      </Link>
      <div className="lm-facts">
        {(year || !showType) && <span>{year || typeLabel}</span>}
        {isUpcoming&&<span>Em breve</span>}
        {hasUserRating&&<b title="Minha nota"><span className="sr-only">Minha nota </span><Star size={13} fill="currentColor"/>{Number(userRating.rating).toFixed(1)}</b>}
        {userRating?.comment&&<MessageSquare size={13} aria-label="Com comentário"/>}
      </div>
      <MediaActions id={id} title={title} type={type} isFavoriteInitial={isFavoriteInitial}
        watchlistStatusInitial={watchlistStatusInitial} onFavoriteChange={onFavoriteChange}
        onWatchlistChange={onWatchlistChange} onQuickView={onQuickView}/>
    </article>
  );
});

type MediaActionsProps = Pick<MediaCardProps, 'id'|'title'|'type'|'isFavoriteInitial'|'watchlistStatusInitial'|
  'onFavoriteChange'|'onWatchlistChange'|'onQuickView'> & {expanded?:boolean};

export function MediaActions({
  id, title, type, isFavoriteInitial, watchlistStatusInitial, onFavoriteChange, onWatchlistChange, onQuickView, expanded,
}:MediaActionsProps) {
  const isAuthenticated = useAuthStore(state=>state.isAuthenticated);
  const isFavInStore = useFavoritesStore((state) =>
    type === 'movie'
      ? state.favoriteMovieIds.has(Number(id))
      : state.favoriteSerieIds.has(Number(id))
  );

  const isInWatchlistStore = useWatchlistStore((state) =>
    type === 'movie'
      ? state.watchlistMovieIds.has(Number(id))
      : state.watchlistSerieIds.has(Number(id))
  );
  const serieWatchlistStatus = useWatchlistStore((state) =>
    type === 'serie' ? state.serieStatuses[Number(id)] || null : null
  );

  const isFavorite = isFavoriteInitial !== undefined ? isFavoriteInitial : isFavInStore;
  const inWatchlist = watchlistStatusInitial !== undefined ? Boolean(watchlistStatusInitial) : isInWatchlistStore;
  const isCompletedTracking =
    type === 'serie' &&
    ((watchlistStatusInitial ?? serieWatchlistStatus)?.toUpperCase() === 'COMPLETED');

  const [loadingFav, setLoadingFav] = useState(false);
  const [loadingWatchlist, setLoadingWatchlist] = useState(false);

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.error('Faça login para adicionar aos favoritos');
      return;
    }

    setLoadingFav(true);
    try {
      const nextFav = await useFavoritesStore.getState().toggleFavorite(id, type);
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
      const nextIn = await useWatchlistStore.getState().toggleWatchlist(id, type);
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

  const watchLabel = isCompletedTracking ? 'Parar de acompanhar no LifeOS'
    : inWatchlist ? 'Remover da watchlist' : 'Adicionar à watchlist';
  return (
    <div className={expanded?"rc-actions":"lm-actions"}>
      <button disabled={loadingFav} aria-pressed={isFavorite} onClick={handleToggleFavorite}
        title={isFavorite?'Remover dos favoritos':'Adicionar aos favoritos'} aria-label={(isFavorite?'Remover dos favoritos — ':'Favoritar — ')+title}>
        <Heart size={17} fill={isFavorite?'currentColor':'none'}/>
      </button>
      <button disabled={loadingWatchlist} aria-pressed={inWatchlist} onClick={handleToggleWatchlist}
        title={watchLabel} aria-label={watchLabel+' — '+title} data-tracking={isCompletedTracking}>
        <Bookmark size={17} fill={inWatchlist?'currentColor':'none'}/>
        {expanded && <span>{inWatchlist?'Na watchlist':'Watchlist'}</span>}
      </button>
      {onQuickView&&<button aria-label={'Prévia de '+title} title="Prévia" onClick={onQuickView}><Eye size={17}/></button>}
    </div>
  );
}
