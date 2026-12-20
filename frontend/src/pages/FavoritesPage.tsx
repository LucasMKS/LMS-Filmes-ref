import { cardLimit, useCardWindow } from '../hooks/useCardWindow';
import { EmptyLibrary, LoadingGrid, LoadNotice, type LoadIssue } from '../components/LibraryState';
import { usePageLimit } from '../hooks/usePagePosition';
import { useLibraryFilters } from '../hooks/useLibraryFilters';
import { useProfile } from '../hooks/useProfile';
import { LoadMore } from '../components/LoadMore';
import { LibraryHeader, MediaFilters } from '../components/LibraryHeader';
import React, { useState, useEffect, useMemo } from 'react';
import { useFavoritesStore } from '../store/useFavoritesStore';
import { favoriteApi } from '../services/api';
import { MovieCard, SerieCard } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useActorMediaSearch } from '../hooks/useActorMediaSearch';
import { getReleaseTimestamp, isMediaReleased } from '../utils/mediaFilters';
import { Film, Tv } from 'lucide-react';


type FavoritedMovie = MovieCard & { kind: 'movie'; resolved?: boolean; _favoritedAt?: string; _favRowId?: number };
type FavoritedSerie = SerieCard & { kind: 'serie'; resolved?: boolean; _favoritedAt?: string; _favRowId?: number };

type Favorite = FavoritedMovie | FavoritedSerie;
const titleOf = (item: Favorite) => item.kind==='movie' ? item.title : item.name;
const dateOf = (item: Favorite) => item.kind==='movie' ? item.release_date : item.first_air_date;

export const FavoritesPage: React.FC = () => {
  const { movieRatings, serieRatings } = useUserRatingsStore();
  const {tab,searchQuery,setSearchQuery,releaseFilter,setReleaseFilter,minRating,setMinRating,
    sortBy,setSortBy,viewMode,handleViewModeChange,resetFilters,update}=useLibraryFilters('favoritos');
  const allTypes = tab!=='filmes' && tab!=='series';
  const split = allTypes && viewMode==='split';
  const [visibleLimit, setVisibleLimit] = usePageLimit(24);

  const { matchedMediaKeys, matchedActorNames, searchingActors } = useActorMediaSearch(searchQuery);

  const [allMovies, setFavoriteMovies] = useState<FavoritedMovie[]>([]);
  const [allSeries, setFavoriteSeries] = useState<FavoritedSerie[]>([]);
  const {allows,settings,loading:readingProfile}=useProfile();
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

      if (signal.aborted) return;
      const rawMovies = moviesRes.data || [];
      const rawSeries = seriesRes.data || [];
      useFavoritesStore.getState().applySnapshot(rawMovies, rawSeries);

      const loadedMovies = rawMovies
        .map((f: any) => {
          const mid = f.movieId || f.id;
          if (f.title || mid) {
            return {
              kind: 'movie', id: Number(mid),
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
          if (s.title || sid) {
            return {
              kind: 'serie', id: Number(sid),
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

  const {filteredMovies,filteredSeries,currentList} = useMemo(() => {
    const matches = (item: Favorite) => {
      if (q && !titleOf(item)?.toLowerCase().includes(q) &&
          !matchedMediaKeys.has((item.kind==='movie'?'movie-':'tv-')+item.id)) return false;
      if (releaseFilter === 'released' && !isMediaReleased(dateOf(item))) return false;
      if (releaseFilter === 'upcoming' && isMediaReleased(dateOf(item))) return false;
      return (item.vote_average ?? 0) >= minRatingNum;
    };
    const compare = (a: Favorite,b: Favorite) => {
      switch (sortBy) {
        case 'title-asc': return (titleOf(a)||'').localeCompare(titleOf(b)||'', 'pt-BR');
        case 'rating-desc': return (b.vote_average ?? 0) - (a.vote_average ?? 0);
        case 'rating-asc': return (a.vote_average ?? 0) - (b.vote_average ?? 0);
        case 'release-desc': return getReleaseTimestamp(dateOf(b)) - getReleaseTimestamp(dateOf(a));
        case 'release-asc': return (getReleaseTimestamp(dateOf(a)) || Number.MAX_VALUE)
          - (getReleaseTimestamp(dateOf(b)) || Number.MAX_VALUE);
        default: {
          const left = getReleaseTimestamp(a._favoritedAt) || a._favRowId || 0;
          const right = getReleaseTimestamp(b._favoritedAt) || b._favRowId || 0;
          return sortBy==='added-asc' ? left-right : right-left;
        }
      }
    };
    const filteredMovies = favoriteMovies.filter(matches);
    const filteredSeries = favoriteSeries.filter(matches);
    const currentList: Favorite[] = [];
    if (split) {
      filteredMovies.sort(compare);
      filteredSeries.sort(compare);
    } else {
      if (tab!=='series') currentList.push(...filteredMovies);
      if (tab!=='filmes') currentList.push(...filteredSeries);
      currentList.sort(compare);
    }
    return {filteredMovies,filteredSeries,currentList};
  }, [favoriteMovies,favoriteSeries,q,matchedMediaKeys,releaseFilter,minRatingNum,sortBy,tab,split]);

  const filterCatalog = !!q || releaseFilter !== 'all' || minRating !== 'all' || settings.hiddenGenres.length>0;
  const fullOrder = !sortBy.startsWith('added-');
  const limit = fullOrder ? undefined : cardLimit(visibleLimit);
  const windowItems = currentList.slice(0,limit);
  const movieWindow = filterCatalog ? allMovies : split ? filteredMovies.slice(0,limit)
    : windowItems.filter(item=>item.kind==='movie');
  const serieWindow = filterCatalog ? allSeries : split ? filteredSeries.slice(0,limit)
    : windowItems.filter(item=>item.kind==='serie');
  const waiting = useCardWindow(
    movieWindow.filter(m=>!m.resolved).map(m=>m.id),
    serieWindow.filter(s=>!s.resolved).map(s=>s.id),
    !loading && !readingProfile, false,
    (movies, series, {moviesBatch,seriesBatch,partial}) => {
      if (partial) setIssue('partial');
      if (movies.size) setFavoriteMovies(prev=>prev.map(m=>movies.has(m.id)
        ? {...m,...moviesBatch[m.id],resolved:true} : m));
      if (series.size) setFavoriteSeries(prev=>prev.map(s=>series.has(s.id)
        ? {...s,...seriesBatch[s.id],resolved:true} : s));
    });
  const totalCount = split ? filteredMovies.length+filteredSeries.length : currentList.length;
  const renderCard = (item: Favorite) => {
    const key = item.kind+'-'+item.id;
    if (!item.resolved) return <div className="lm-loading" aria-hidden key={key}/>;
    return <MediaCard key={key} id={item.id} type={item.kind} showType={!split}
      title={titleOf(item)} releaseDate={dateOf(item)} posterPath={item.poster_path}
      voteAverage={item.vote_average} isFavoriteInitial
      userRating={(item.kind==='movie'?movieRatings:serieRatings)[item.id] || null}
      onFavoriteChange={(id, isFav) => {
        if (isFav) return;
        if (item.kind==='movie') setFavoriteMovies(prev=>prev.filter(m=>m.id!==id));
        else setFavoriteSeries(prev=>prev.filter(s=>s.id!==id));
      }}/>;
  };

  return (
    <div className="lm-library">
      <div className="lm-wrap">
        <LibraryHeader
          search={searchQuery} onSearch={setSearchQuery} actors={matchedActorNames} searching={searchingActors}
          title="Meus favoritos" count={favoriteMovies.length + favoriteSeries.length}
          active={hasActiveFilters} reset={resetFilters}
          mode={allTypes ? viewMode : undefined} onMode={handleViewModeChange}
          tabs={<>
            <button aria-pressed={allTypes} onClick={()=>update({aba:null})}>Todos</button>
            <button aria-pressed={tab==='filmes'} onClick={()=>update({aba:'filmes'})}>Filmes ({filteredMovies.length})</button>
            <button aria-pressed={tab==='series'} onClick={()=>update({aba:'series'})}>Séries ({filteredSeries.length})</button>
          </>}>
          <MediaFilters release={releaseFilter} onRelease={setReleaseFilter} rating={minRating} onRating={setMinRating}
            sort={sortBy} onSort={setSortBy}/>
        </LibraryHeader>

        {!loading && issue==='partial' && <LoadNotice partial retry={()=>retry(n=>n+1)}/>}
        {loading || readingProfile || (waiting && (filterCatalog || fullOrder)) ? <LoadingGrid label="Carregando favoritos"/> :
        issue==='failed' ? <LoadNotice retry={()=>retry(n=>n+1)}/> :
        totalCount===0 ? issue ? null :
          <EmptyLibrary title="Sem favoritos nesta seleção" help="Use o coração na ficha de um filme ou série para guardá-lo aqui."
            hidden={allTypes?!!(allMovies.length+allSeries.length):!!(tab==='filmes'?allMovies.length:allSeries.length)}
            clear={hasActiveFilters?resetFilters:undefined}/>
        : split ? (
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
                  {filteredMovies.slice(0, visibleLimit).map(renderCard)}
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
                  {filteredSeries.slice(0, visibleLimit).map(renderCard)}
                </div>
              )}
            </div>

            {(filteredMovies.length > visibleLimit || filteredSeries.length > visibleLimit) && (
              <div className="lg:col-span-2 flex justify-center mt-4">
                <LoadMore busy={waiting} load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais favoritos ("+(Math.max(0, filteredMovies.length - visibleLimit) + Math.max(0, filteredSeries.length - visibleLimit))+" restantes)"}/>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
              {currentList.slice(0, visibleLimit).map(renderCard)}
            </div>
            {visibleLimit < totalCount && (
              <div className="flex justify-center mt-12">
                <LoadMore busy={waiting} load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais favoritos ("+(totalCount - visibleLimit)+" restantes)"}/>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
