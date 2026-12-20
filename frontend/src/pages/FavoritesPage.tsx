import { EmptyLibrary, LoadingGrid, LoadNotice, type LoadIssue } from '../components/LibraryState';
import { usePageLimit } from '../hooks/usePagePosition';
import { useLibraryFilters } from '../hooks/useLibraryFilters';
import { useProfile } from '../hooks/useProfile';
import { LoadMore } from '../components/LoadMore';
import { LibraryHeader, MediaFilters } from '../components/LibraryHeader';
import React, { useState, useEffect, useMemo } from 'react';
import { favoriteApi, movieApi, serieApi } from '../services/api';
import { MovieCard, SerieCard } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useActorMediaSearch } from '../hooks/useActorMediaSearch';
import { getReleaseTimestamp, isMediaReleased } from '../utils/mediaFilters';
import { Film, Tv, X } from 'lucide-react';


type FavoritedMovie = MovieCard & { _favoritedAt?: string; _favRowId?: number };
type FavoritedSerie = SerieCard & { _favoritedAt?: string; _favRowId?: number };

export const FavoritesPage: React.FC = () => {
  const { movieRatings, serieRatings } = useUserRatingsStore();
  const {tab,searchQuery,setSearchQuery,releaseFilter,setReleaseFilter,minRating,setMinRating,
    sortBy,setSortBy,viewMode,handleViewModeChange,resetFilters}=useLibraryFilters('favoritos');
  const activeTab=tab==='series'?'series':'movies';
  const [visibleLimit, setVisibleLimit] = usePageLimit(24);

  const { matchedMediaKeys, matchedActorNames, searchingActors } = useActorMediaSearch(searchQuery);

  const [allMovies, setFavoriteMovies] = useState<FavoritedMovie[]>([]);
  const [allSeries, setFavoriteSeries] = useState<FavoritedSerie[]>([]);
  const {allows}=useProfile();
  const favoriteMovies=useMemo(()=>allMovies.filter(allows),[allMovies,allows]);
  const favoriteSeries=useMemo(()=>allSeries.filter(allows),[allSeries,allows]);
  const [loading, setLoading] = useState(true);
  const [issue,setIssue]=useState<LoadIssue>();
  const [attempt,retry]=useState(0);
  useEffect(() => {
    setLoading(true);
    setIssue(undefined);
    const controller = new AbortController();
    void loadFavorites(controller.signal);
    return () => controller.abort();
  }, [attempt]);


  const loadFavorites = async (signal:AbortSignal) => {
    try {
      const [moviesRes, seriesRes] = await Promise.all([
        favoriteApi.getUserMovies(),
        favoriteApi.getUserSeries(),
      ]);

      const movieIds = (moviesRes.data || []).map((f: any) => f.movieId || f.id).filter(Boolean);
      const serieIds = (seriesRes.data || []).map((s: any) => s.serieId || s.id).filter(Boolean);

      if (signal.aborted) return;
      const [moviesBatchRes, seriesBatchRes] = await Promise.all([
        movieApi.getBatch(movieIds, signal),
        serieApi.getBatch(serieIds, signal),
      ]);
      if (signal.aborted) return;
      if (moviesBatchRes.failed.size || seriesBatchRes.failed.size) {
        setIssue('partial');
      }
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
              backdrop_path: null,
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
              backdrop_path: null,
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
      if (!signal.aborted) setIssue('failed');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };

  const hasActiveFilters =
    releaseFilter !== 'all' ||
    minRating !== 'all' ||
    sortBy !== 'added-desc' ||
    searchQuery.trim().length > 0;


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
            <button aria-pressed={viewMode==='unified' && activeTab==='movies'} onClick={()=>{handleViewModeChange('unified','filmes');}}>Filmes ({filteredMovies.length})</button>
            <button aria-pressed={viewMode==='unified' && activeTab==='series'} onClick={()=>{handleViewModeChange('unified','series');}}>Séries ({filteredSeries.length})</button>
          </>}>
          <MediaFilters release={releaseFilter} onRelease={setReleaseFilter} rating={minRating} onRating={setMinRating}
            sort={sortBy} onSort={setSortBy}/>
        </LibraryHeader>

        {!loading && issue==='partial' && <LoadNotice partial retry={()=>retry(n=>n+1)}/>}
        {loading ? <LoadingGrid label="Carregando favoritos"/> :
        issue==='failed' ? <LoadNotice retry={()=>retry(n=>n+1)}/> :
        (viewMode==='split'?filteredMovies.length+filteredSeries.length:totalCount)===0 ? issue ? null :
          <EmptyLibrary title="Sem favoritos nesta seleção" help="Use o coração na ficha de um filme ou série para guardá-lo aqui."
            hidden={viewMode==='split'?!!(allMovies.length+allSeries.length):!!(activeTab==='movies'?allMovies.length:allSeries.length)}
            clear={hasActiveFilters?resetFilters:undefined}/>
        : viewMode === 'split' ? (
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
                <LoadMore load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais favoritos ("+(Math.max(0, filteredMovies.length - visibleLimit) + Math.max(0, filteredSeries.length - visibleLimit))+" restantes)"}/>
              </div>
            )}
          </div>
        ) : (
          <div>
            {activeTab === 'movies' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
                {(visibleList as MovieCard[]).map((movie) => (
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
                {(visibleList as SerieCard[]).map((serie) => (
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
                <LoadMore load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais favoritos ("+(totalCount - visibleLimit)+" restantes)"}/>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
