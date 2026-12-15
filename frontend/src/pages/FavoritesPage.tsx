import { LibraryHeader, MediaFilters, type ReleaseFilter, type MinRatingFilter, type SortOption } from '../components/LibraryHeader';
import { preferences } from '../utils/storage';
import React, { useState, useEffect, useMemo } from 'react';
import { favoriteApi, movieApi, serieApi } from '../services/api';
import { TmdbMovie, TmdbSerie } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useActorMediaSearch } from '../hooks/useActorMediaSearch';
import { getReleaseTimestamp, isMediaReleased } from '../utils/mediaFilters';
import { Film, Tv, X, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';


type FavoritedMovie = TmdbMovie & { _favoritedAt?: string; _favRowId?: number };
type FavoritedSerie = TmdbSerie & { _favoritedAt?: string; _favRowId?: number };

export const FavoritesPage: React.FC = () => {
  const { movieRatings, serieRatings } = useUserRatingsStore();
  const [activeTab, setActiveTab] = useState<'movies' | 'series'>('movies');
  const [searchQuery, setSearchQuery] = useState('');
  const [releaseFilter, setReleaseFilter] = useState<ReleaseFilter>('all');
  const [minRating, setMinRating] = useState<MinRatingFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('added-desc');
  const [visibleLimit, setVisibleLimit] = useState(24);

  const { matchedMediaKeys, matchedActorNames, searchingActors } = useActorMediaSearch(searchQuery);

  const [favoriteMovies, setFavoriteMovies] = useState<FavoritedMovie[]>([]);
  const [favoriteSeries, setFavoriteSeries] = useState<FavoritedSerie[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');

  useEffect(() => {
    const saved = preferences.getItem('lms_favoritos_view_mode');
    if (saved === 'split' || saved === 'unified') {
      setViewMode(saved);
    }
    loadFavorites();
  }, []);

  const handleViewModeChange = (mode: 'split' | 'unified') => {
    setViewMode(mode);
    preferences.setItem('lms_favoritos_view_mode', mode);
  };

  useEffect(() => {
    setVisibleLimit(24);
  }, [searchQuery, activeTab, viewMode, releaseFilter, minRating, sortBy]);

  const loadFavorites = async () => {
    try {
      const [moviesRes, seriesRes] = await Promise.all([
        favoriteApi.getUserMovies(),
        favoriteApi.getUserSeries(),
      ]);

      const movieIds = (moviesRes.data || []).map((f: any) => f.movieId || f.id).filter(Boolean);
      const serieIds = (seriesRes.data || []).map((s: any) => s.serieId || s.id).filter(Boolean);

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

      const rawMovies = moviesRes.data || [];
      const rawSeries = seriesRes.data || [];

      const loadedMovies = rawMovies
        .map((f: any) => {
          const mid = f.movieId || f.id;
          const b = moviesBatch[String(mid)];
          if (b) {
            return { ...b, _favoritedAt: f.createdAt, _favRowId: f.id } as FavoritedMovie;
          }
          if (f.title || mid) {
            return {
              id: Number(mid),
              title: f.title || `Filme #${mid}`,
              poster_path: f.poster_path || f.posterPath || null,
              vote_average: 0,
              overview: '',
              release_date: '',
              _favoritedAt: f.createdAt,
              _favRowId: f.id,
            } as FavoritedMovie;
          }
          return null;
        })
        .filter(Boolean) as FavoritedMovie[];

      const loadedSeries = rawSeries
        .map((s: any) => {
          const sid = s.serieId || s.id;
          const b = seriesBatch[String(sid)];
          if (b) {
            return { ...b, _favoritedAt: s.createdAt, _favRowId: s.id } as FavoritedSerie;
          }
          if (s.title || sid) {
            return {
              id: Number(sid),
              name: s.title || `Série #${sid}`,
              poster_path: s.poster_path || s.posterPath || null,
              vote_average: 0,
              overview: '',
              first_air_date: '',
              _favoritedAt: s.createdAt,
              _favRowId: s.id,
            } as FavoritedSerie;
          }
          return null;
        })
        .filter(Boolean) as FavoritedSerie[];

      setFavoriteMovies(loadedMovies);
      setFavoriteSeries(loadedSeries);

    } catch {
      toast.error('Erro ao carregar favoritos');
    } finally {
      setLoading(false);
    }
  };

  const hasActiveFilters =
    releaseFilter !== 'all' ||
    minRating !== 'all' ||
    sortBy !== 'added-desc' ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setReleaseFilter('all');
    setMinRating('all');
    setSortBy('added-desc');
    setSearchQuery('');
  };

  const q = searchQuery.toLowerCase().trim();
  const minRatingNum = minRating === 'all' ? 0 : Number(minRating);

  const filteredMovies = useMemo(() => {
    const base = favoriteMovies.filter((movie) => {
      if (q) {
        const titleMatches = (movie.title || '').toLowerCase().includes(q);
        const actorMatches = matchedMediaKeys.has(`movie-${movie.id}`);
        if (!titleMatches && !actorMatches) return false;
      }
      if (releaseFilter === 'released' && !isMediaReleased(movie.release_date)) return false;
      if (releaseFilter === 'upcoming' && isMediaReleased(movie.release_date)) return false;
      if (minRatingNum > 0 && (movie.vote_average ?? 0) < minRatingNum) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      const aAdded = getReleaseTimestamp(a._favoritedAt) || a._favRowId || 0;
      const bAdded = getReleaseTimestamp(b._favoritedAt) || b._favRowId || 0;
      if (sortBy === 'added-desc') return bAdded - aAdded;
      if (sortBy === 'added-asc') return aAdded - bAdded;
      if (sortBy === 'rating-desc') return (b.vote_average ?? 0) - (a.vote_average ?? 0);
      if (sortBy === 'rating-asc') return (a.vote_average ?? 0) - (b.vote_average ?? 0);
      if (sortBy === 'release-desc') return getReleaseTimestamp(b.release_date) - getReleaseTimestamp(a.release_date);
      if (sortBy === 'release-asc') {
        const ad = getReleaseTimestamp(a.release_date);
        const bd = getReleaseTimestamp(b.release_date);
        if (!ad && !bd) return 0;
        if (!ad) return 1;
        if (!bd) return -1;
        return ad - bd;
      }
      if (sortBy === 'title-asc') return (a.title || '').localeCompare(b.title || '', 'pt-BR');
      return 0;
    });
  }, [favoriteMovies, q, matchedMediaKeys, releaseFilter, minRatingNum, sortBy]);

  const filteredSeries = useMemo(() => {
    const base = favoriteSeries.filter((serie) => {
      if (q) {
        const nameMatches = (serie.name || '').toLowerCase().includes(q);
        const actorMatches = matchedMediaKeys.has(`tv-${serie.id}`);
        if (!nameMatches && !actorMatches) return false;
      }
      if (releaseFilter === 'released' && !isMediaReleased(serie.first_air_date)) return false;
      if (releaseFilter === 'upcoming' && isMediaReleased(serie.first_air_date)) return false;
      if (minRatingNum > 0 && (serie.vote_average ?? 0) < minRatingNum) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      const aAdded = getReleaseTimestamp(a._favoritedAt) || a._favRowId || 0;
      const bAdded = getReleaseTimestamp(b._favoritedAt) || b._favRowId || 0;
      if (sortBy === 'added-desc') return bAdded - aAdded;
      if (sortBy === 'added-asc') return aAdded - bAdded;
      if (sortBy === 'rating-desc') return (b.vote_average ?? 0) - (a.vote_average ?? 0);
      if (sortBy === 'rating-asc') return (a.vote_average ?? 0) - (b.vote_average ?? 0);
      if (sortBy === 'release-desc') return getReleaseTimestamp(b.first_air_date) - getReleaseTimestamp(a.first_air_date);
      if (sortBy === 'release-asc') {
        const ad = getReleaseTimestamp(a.first_air_date);
        const bd = getReleaseTimestamp(b.first_air_date);
        if (!ad && !bd) return 0;
        if (!ad) return 1;
        if (!bd) return -1;
        return ad - bd;
      }
      if (sortBy === 'title-asc') return (a.name || '').localeCompare(b.name || '', 'pt-BR');
      return 0;
    });
  }, [favoriteSeries, q, matchedMediaKeys, releaseFilter, minRatingNum, sortBy]);

  const currentList = activeTab === 'movies' ? filteredMovies : filteredSeries;
  const totalCount = currentList.length;
  const visibleList = currentList.slice(0, visibleLimit);

  return (
    <div className="lm-library">
      <div className="lm-wrap">
        <LibraryHeader
          search={searchQuery} onSearch={setSearchQuery} actors={matchedActorNames} searching={searchingActors}
          title="Meus favoritos" count={favoriteMovies.length + favoriteSeries.length}
          active={hasActiveFilters} reset={resetFilters}
          tabs={<>
            <button aria-pressed={viewMode==='split'} onClick={()=>handleViewModeChange('split')}>Todos</button>
            <button aria-pressed={viewMode==='unified' && activeTab==='movies'} onClick={()=>{setActiveTab('movies');handleViewModeChange('unified');}}>Filmes ({filteredMovies.length})</button>
            <button aria-pressed={viewMode==='unified' && activeTab==='series'} onClick={()=>{setActiveTab('series');handleViewModeChange('unified');}}>Séries ({filteredSeries.length})</button>
          </>}>
          <MediaFilters release={releaseFilter} onRelease={setReleaseFilter} rating={minRating} onRating={setMinRating}
            sort={sortBy} onSort={setSortBy}/>
        </LibraryHeader>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-pink-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : viewMode === 'split' ? (
          /* MODO LADO A LADO (FILMES X SÉRIES) */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Coluna Filmes */}
            <div className="lm-lib-group flex flex-col">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                    <Film className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-white text-base">Filmes Favoritos</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-bold">
                  {filteredMovies.length}
                </span>
              </div>
              {filteredMovies.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/[0.06] rounded-xl bg-[#0a0a0f]/30">
                  <Film className="w-8 h-8 text-white/15 mb-2" />
                  <p className="text-white/40 text-sm font-medium">Nenhum filme favorito</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {filteredMovies.slice(0, visibleLimit).map((movie) => (
                    <MediaCard
                      key={`split-m-${movie.id}`}
                      id={movie.id}
                      title={movie.title}
                      posterPath={movie.poster_path}
                      voteAverage={movie.vote_average}
                      releaseDate={movie.release_date}
                      type="movie"
                      isFavoriteInitial={true}
                      userRating={movieRatings[movie.id] || null}
                      onFavoriteChange={(id, isFav) => {
                        if (!isFav) setFavoriteMovies((prev) => prev.filter((m) => m.id !== id));
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Coluna Séries */}
            <div className="lm-lib-group flex flex-col">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-400">
                    <Tv className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-white text-base">Séries Favoritas</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs font-bold">
                  {filteredSeries.length}
                </span>
              </div>
              {filteredSeries.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/[0.06] rounded-xl bg-[#0a0a0f]/30">
                  <Tv className="w-8 h-8 text-white/15 mb-2" />
                  <p className="text-white/40 text-sm font-medium">Nenhuma série favorita</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {filteredSeries.slice(0, visibleLimit).map((serie) => (
                    <MediaCard
                      key={`split-s-${serie.id}`}
                      id={serie.id}
                      title={serie.name}
                      posterPath={serie.poster_path}
                      voteAverage={serie.vote_average}
                      releaseDate={serie.first_air_date}
                      type="serie"
                      isFavoriteInitial={true}
                      userRating={serieRatings[serie.id] || null}
                      onFavoriteChange={(id, isFav) => {
                        if (!isFav) setFavoriteSeries((prev) => prev.filter((s) => s.id !== id));
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {(filteredMovies.length > visibleLimit || filteredSeries.length > visibleLimit) && (
              <div className="lg:col-span-2 flex justify-center mt-4">
                <button
                  onClick={() => setVisibleLimit((prev) => prev + 24)}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#14141c] border border-white/[0.08] hover:border-pink-400 text-pink-400 font-semibold transition-all hover:bg-zinc-800 shadow-lg text-sm"
                >
                  <ChevronDown className="w-4 h-4" />
                  Carregar mais favoritos ({Math.max(0, filteredMovies.length - visibleLimit) + Math.max(0, filteredSeries.length - visibleLimit)} restantes)
                </button>
              </div>
            )}
          </div>
        ) : totalCount === 0 ? (
          <div className="text-center py-20 bg-[#14141c]/40 rounded-2xl border border-white/[0.06]">
            {activeTab === 'movies' && <Film className="w-12 h-12 text-zinc-600 mx-auto mb-3" />}
            {activeTab === 'series' && <Tv className="w-12 h-12 text-zinc-600 mx-auto mb-3" />}
            <h3 className="text-lg font-bold text-zinc-300">
              {hasActiveFilters ? 'Nenhum resultado para os filtros aplicados' : 'Nenhum favorito encontrado nesta categoria'}
            </h3>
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
        ) : (
          <div>
            {activeTab === 'movies' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
                {(visibleList as TmdbMovie[]).map((movie) => (
                  <MediaCard
                    key={movie.id}
                    id={movie.id}
                    title={movie.title}
                    posterPath={movie.poster_path}
                    voteAverage={movie.vote_average}
                    releaseDate={movie.release_date}
                    type="movie"
                    isFavoriteInitial={true}
                    userRating={movieRatings[movie.id] || null}
                    onFavoriteChange={(id, isFav) => {
                      if (!isFav) setFavoriteMovies((prev) => prev.filter((m) => m.id !== id));
                    }}
                  />
                ))}
              </div>
            )}

            {activeTab === 'series' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
                {(visibleList as TmdbSerie[]).map((serie) => (
                  <MediaCard
                    key={serie.id}
                    id={serie.id}
                    title={serie.name}
                    posterPath={serie.poster_path}
                    voteAverage={serie.vote_average}
                    releaseDate={serie.first_air_date}
                    type="serie"
                    isFavoriteInitial={true}
                    userRating={serieRatings[serie.id] || null}
                    onFavoriteChange={(id, isFav) => {
                      if (!isFav) setFavoriteSeries((prev) => prev.filter((s) => s.id !== id));
                    }}
                  />
                ))}
              </div>
            )}

            {visibleLimit < totalCount && (
              <div className="flex justify-center mt-12">
                <button
                  onClick={() => setVisibleLimit((prev) => prev + 24)}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#14141c] border border-white/[0.08] hover:border-pink-400 text-pink-400 font-semibold transition-all hover:bg-zinc-800 shadow-lg text-sm"
                >
                  <ChevronDown className="w-4 h-4" />
                  Carregar mais favoritos ({totalCount - visibleLimit} restantes)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
