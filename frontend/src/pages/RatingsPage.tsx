import { useProfile } from '../hooks/useProfile';
import { LoadMore } from '../components/LoadMore';
import { RatingModal, EpisodeRatingModal } from '../components/DeferredDialogs';
import { LibraryHeader } from '../components/LibraryHeader';
import { mapLimited } from '../utils/parallel';
import { preferences } from '../utils/storage';
import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { matchesScore, ratingBand, scoreLabel, statsYear } from '../utils/stats';
import { ratingApi, movieApi, serieApi, favoriteApi } from '../services/api';
import { RatingMovieResponse, RatingSerieResponse, RatedEpisode, MovieCard, SerieCard, TmdbEpisode, SeasonDetail } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useActorMediaSearch } from '../hooks/useActorMediaSearch';
import { getReleaseTimestamp } from '../utils/mediaFilters';
import { Star, Film, Tv, ChartColumn, X } from 'lucide-react';
import { toast } from 'sonner';

export interface EnrichedEpisodeRating extends RatedEpisode {
  serieDetails?: SerieCard;
  episodeDetails?: TmdbEpisode;
}

const seasonKey = (episode: RatedEpisode) => String(episode.serieId) + '_' + episode.seasonNumber;

export const RatingsPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const scope = params.get('tipo');
  const activeTab = scope==='series'?'series':scope==='episodios'?'episodes':'movies';
  const ratedYear = statsYear(params.get('anoAvaliacao'));
  const setCriteria = (values:Record<string,string|null>)=>{
    const next=new URLSearchParams(params);
    for (const [key,value] of Object.entries(values)) {
      if (value) next.set(key,value);
      else next.delete(key);
    }
    setParams(next,{replace:true});
  };
  const [searchQuery, setSearchQuery] = useState('');
  const selectedRating = ratingBand(params.get('nota'));
  const setSelectedRating=(value:string)=>{
    const band=value==='range-under-5'?'abaixo-5':value.replace(/^(exact|range)-/,'');
    setCriteria({nota:value==='all'?null:band});
  };
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [sortBy, setSortBy] = useState<
    'rated-desc' | 'rated-asc' | 'release-desc' | 'release-asc' | 'rating-desc' | 'rating-asc' | 'rewatch-desc' | 'title-asc'
  >('rated-desc');
  const [onlyWithComment, setOnlyWithComment] = useState(false);
  const [onlyRewatched, setOnlyRewatched] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [loading, setLoading] = useState(true);
  const viewMode=scope==='todos'?'split':scope==='filmes'||scope==='series'?'unified'
    :preferences.getItem('lms_avaliacoes_view_mode')==='unified'?'unified':'split';

  const { matchedMediaKeys, matchedActorNames, searchingActors } = useActorMediaSearch(searchQuery);

  const [allMovies, setMovieRatings] = useState<(RatingMovieResponse & { details?: MovieCard })[]>([]);
  const [allSeries, setSerieRatings] = useState<(RatingSerieResponse & { details?: SerieCard })[]>([]);
  const [allEpisodes, setRawEpisodes] = useState<EnrichedEpisodeRating[]>([]);
  const {allows}=useProfile();
  const movieRatings=useMemo(()=>allMovies.filter(item=>allows(item.details)),[allMovies,allows]);
  const serieRatings=useMemo(()=>allSeries.filter(item=>allows(item.details)),[allSeries,allows]);
  const rawEpisodes=useMemo(()=>allEpisodes.filter(item=>allows(item.serieDetails)),[allEpisodes,allows]);
  const [seasons, setSeasons] = useState<Record<string,SeasonDetail>>({});
  const [requestingEpisodes, setRequestingEpisodes] = useState(false);
  const episodeRatings = useMemo(() => rawEpisodes.map(item => ({
    ...item,
    episodeDetails:seasons[seasonKey(item)]?.episodes?.find(ep => ep.episode_number === item.episodeNumber),
  })), [rawEpisodes, seasons]);
  const [favoriteMovieIds, setFavoriteMovieIds] = useState<Set<number>>(new Set());
  const [favoriteSerieIds, setFavoriteSerieIds] = useState<Set<number>>(new Set());

  // Editing state for movies/series
  const [editingItem, setEditingItem] = useState<{
    id: number;
    title: string;
    posterPath?: string | null;
    type: 'movie' | 'serie';
    rating: number;
    comment?: string;
    rewatchCount?: number;
  } | null>(null);

  // Editing state for episodes
  const [editingEpisode, setEditingEpisode] = useState<{
    serieId: number | string;
    seasonNumber: number;
    episodeNumber: number;
    episodeTitle?: string;
    serieTitle?: string;
    rating: number;
    comment?: string;
  } | null>(null);

  useEffect(() => {
    void loadRatings();
    return () => ratingsRequest.current?.abort();
  }, []);

  const selectScope = (tipo:string) => {
    if (tipo!=='episodios') preferences.setItem('lms_avaliacoes_view_mode', tipo==='todos'?'split':'unified');
    setCriteria({tipo});
  };

  useEffect(() => {
    setVisibleLimit(24);
  }, [searchQuery, activeTab, viewMode, selectedRating, ratedYear, selectedYear]);

  const ratingsRequest = React.useRef<AbortController | null>(null);
  const loadRatings = async () => {
    ratingsRequest.current?.abort();
    const controller = new AbortController();
    ratingsRequest.current = controller;
    const {signal} = controller;
    setLoading(true);
    try {
      const [mRes, sRes, eRes, favMRes, favSRes] = await Promise.all([
        ratingApi.getUserMovieRatings(),
        ratingApi.getUserSerieRatings(),
        ratingApi.getUserEpisodeRatings().catch(() => ({ data: [] as RatedEpisode[] })),
        favoriteApi.getUserMovies().catch(() => ({ data: [] })),
        favoriteApi.getUserSeries().catch(() => ({ data: [] })),
      ]);

      const favMSet = new Set<number>((favMRes.data || []).map((f: any) => f.movieId || f.id));
      const favSSet = new Set<number>((favSRes.data || []).map((s: any) => s.serieId || s.id));
      if (signal.aborted) return;
      setFavoriteMovieIds(favMSet);
      setFavoriteSerieIds(favSSet);

      const movieIds = (mRes.data || []).map((item) => item.movieId).filter(Boolean);
      const rawSerieIds = (sRes.data || []).map((item) => item.serieId).filter(Boolean);
      const rawEpSerieIds = (eRes.data || []).map((item) => Number(item.serieId)).filter(Boolean);
      const allSerieIds = Array.from(new Set([...rawSerieIds, ...rawEpSerieIds]));

      if (signal.aborted) return;
      const [moviesBatchRes, seriesBatchRes] = await Promise.all([
        movieApi.getBatch(movieIds, signal),
        serieApi.getBatch(allSerieIds, signal),
      ]);
      if (signal.aborted) return;
      if (moviesBatchRes.failed.size || seriesBatchRes.failed.size) {
        toast.warning('Alguns títulos não carregaram. Tente novamente.');
      }
      const moviesBatch = moviesBatchRes.data || {};
      const seriesBatch = seriesBatchRes.data || {};

      const loadedM = (mRes.data || []).map((item) => ({
        ...item,
        details: moviesBatch[String(item.movieId)] || undefined,
      }));

      const loadedS = (sRes.data || []).map((item) => ({
        ...item,
        details: seriesBatch[String(item.serieId)] || undefined,
      }));

      setRawEpisodes((eRes.data || []).map(item => ({
        ...item, serieDetails: seriesBatch[String(item.serieId)],
      })));
      setMovieRatings(loadedM);
      setSerieRatings(loadedS);
    } catch {
      if (!signal.aborted) toast.error('Erro ao carregar avaliações');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };

  const getReleaseYear = (dateStr?: string | null): number | null => {
    if (!dateStr) return null;
    const year = parseInt(dateStr.substring(0, 4), 10);
    return isNaN(year) ? null : year;
  };

  // Anos únicos presentes nas avaliações do usuário
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    movieRatings.forEach((item) => {
      const y = getReleaseYear(item.details?.release_date);
      if (y) yearsSet.add(y);
    });
    serieRatings.forEach((item) => {
      const y = getReleaseYear(item.details?.first_air_date);
      if (y) yearsSet.add(y);
    });
    episodeRatings.forEach((item) => {
      const y = getReleaseYear(item.episodeDetails?.air_date || item.serieDetails?.first_air_date);
      if (y) yearsSet.add(y);
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [movieRatings, serieRatings, episodeRatings]);

  // Décadas presentes nas avaliações do usuário
  const availableDecades = useMemo(() => {
    const decadesSet = new Set<number>();
    let hasBefore1980 = false;

    availableYears.forEach((year) => {
      if (year < 1980) {
        hasBefore1980 = true;
      } else {
        const decade = Math.floor(year / 10) * 10;
        decadesSet.add(decade);
      }
    });

    const sortedDecades = Array.from(decadesSet).sort((a, b) => b - a);
    const list = sortedDecades.map((d) => ({
      value: `decade-${d}`,
      label: `Anos ${d} (${d}–${d + 9})`,
    }));

    if (hasBefore1980) {
      list.push({
        value: 'decade-before-1980',
        label: 'Antes de 1980',
      });
    }

    return list;
  }, [availableYears]);



  const matchesYear = (dateStr?: string | null) => {
    if (selectedYear === 'all') return true;
    const y = getReleaseYear(dateStr);
    if (!y) return false;

    if (selectedYear === 'decade-before-1980') {
      return y < 1980;
    }
    if (selectedYear.startsWith('decade-')) {
      const start = parseInt(selectedYear.replace('decade-', ''), 10);
      return y >= start && y <= start + 9;
    }
    return y === parseInt(selectedYear, 10);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setCriteria({nota:null,anoAvaliacao:null});
    setSelectedYear('all');
    setSortBy('rated-desc');
    setOnlyWithComment(false);
    setOnlyRewatched(false);
  };

  const q = searchQuery.toLowerCase().trim();

  const filteredMovies = useMemo(() => {
    const base = movieRatings.filter((item) => {
      if (ratedYear && !item.ratedAt?.startsWith(ratedYear+'-')) return false;
      if (q) {
        const title = (item.details?.title || '').toLowerCase();
        const actorMatches = matchedMediaKeys.has(`movie-${item.movieId}`);
        if (!title.includes(q) && !actorMatches) return false;
      }
      if (!matchesScore(item.rating,selectedRating)) return false;
      if (!matchesYear(item.details?.release_date)) return false;
      if (onlyWithComment && !item.comment?.trim()) return false;
      if (onlyRewatched && !(item.rewatchCount && item.rewatchCount > 0)) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      const aRated = getReleaseTimestamp(a.ratedAt) || a.id || 0;
      const bRated = getReleaseTimestamp(b.ratedAt) || b.id || 0;
      const aRel = getReleaseTimestamp(a.details?.release_date);
      const bRel = getReleaseTimestamp(b.details?.release_date);
      if (sortBy === 'rated-desc') return bRated - aRated;
      if (sortBy === 'rated-asc') return aRated - bRated;
      if (sortBy === 'release-desc') return bRel - aRel;
      if (sortBy === 'release-asc') {
        if (!aRel && !bRel) return 0;
        if (!aRel) return 1;
        if (!bRel) return -1;
        return aRel - bRel;
      }
      if (sortBy === 'rating-desc') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'rating-asc') return (a.rating || 0) - (b.rating || 0);
      if (sortBy === 'rewatch-desc') return (b.rewatchCount || 0) - (a.rewatchCount || 0);
      if (sortBy === 'title-asc') return (a.details?.title || '').localeCompare(b.details?.title || '', 'pt-BR');
      return 0;
    });
  }, [movieRatings, q, matchedMediaKeys, selectedRating, ratedYear, selectedYear, onlyWithComment, onlyRewatched, sortBy]);

  const filteredSeries = useMemo(() => {
    const base = serieRatings.filter((item) => {
      if (ratedYear && !item.ratedAt?.startsWith(ratedYear+'-')) return false;
      if (q) {
        const name = (item.details?.name || '').toLowerCase();
        const actorMatches = matchedMediaKeys.has(`tv-${item.serieId}`);
        if (!name.includes(q) && !actorMatches) return false;
      }
      if (!matchesScore(item.rating,selectedRating)) return false;
      if (!matchesYear(item.details?.first_air_date)) return false;
      if (onlyWithComment && !item.comment?.trim()) return false;
      if (onlyRewatched && !(item.rewatchCount && item.rewatchCount > 0)) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      const aRated = getReleaseTimestamp(a.ratedAt) || a.id || 0;
      const bRated = getReleaseTimestamp(b.ratedAt) || b.id || 0;
      const aRel = getReleaseTimestamp(a.details?.first_air_date);
      const bRel = getReleaseTimestamp(b.details?.first_air_date);
      if (sortBy === 'rated-desc') return bRated - aRated;
      if (sortBy === 'rated-asc') return aRated - bRated;
      if (sortBy === 'release-desc') return bRel - aRel;
      if (sortBy === 'release-asc') {
        if (!aRel && !bRel) return 0;
        if (!aRel) return 1;
        if (!bRel) return -1;
        return aRel - bRel;
      }
      if (sortBy === 'rating-desc') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'rating-asc') return (a.rating || 0) - (b.rating || 0);
      if (sortBy === 'rewatch-desc') return (b.rewatchCount || 0) - (a.rewatchCount || 0);
      if (sortBy === 'title-asc') return (a.details?.name || '').localeCompare(b.details?.name || '', 'pt-BR');
      return 0;
    });
  }, [serieRatings, q, matchedMediaKeys, selectedRating, ratedYear, selectedYear, onlyWithComment, onlyRewatched, sortBy]);

  const filteredEpisodes = useMemo(() => {
    const base = episodeRatings.filter((item) => {
      if (ratedYear && !(item.ratedAt || item.createdAt)?.startsWith(ratedYear+'-')) return false;
      if (q) {
        const serieTitle = (item.serieDetails?.name || '').toLowerCase();
        const epTitle = (item.episodeDetails?.name || '').toLowerCase();
        const epCode1 = `t${item.seasonNumber} e${item.episodeNumber}`.toLowerCase();
        const epCode2 = `s${item.seasonNumber}e${item.episodeNumber}`.toLowerCase();
        const actorMatches = matchedMediaKeys.has(`tv-${item.serieId}`);
        if (!serieTitle.includes(q) && !epTitle.includes(q) && !epCode1.includes(q) && !epCode2.includes(q) && !actorMatches) {
          return false;
        }
      }
      if (!matchesScore(item.rating,selectedRating)) return false;
      const epDate = item.episodeDetails?.air_date || item.serieDetails?.first_air_date;
      if (!matchesYear(epDate)) return false;
      if (onlyWithComment && !item.comment?.trim()) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      const aRated = getReleaseTimestamp(a.ratedAt || a.createdAt) || a.id || 0;
      const bRated = getReleaseTimestamp(b.ratedAt || b.createdAt) || b.id || 0;
      const aRel = getReleaseTimestamp(a.episodeDetails?.air_date || a.serieDetails?.first_air_date);
      const bRel = getReleaseTimestamp(b.episodeDetails?.air_date || b.serieDetails?.first_air_date);
      if (sortBy === 'rated-desc') return bRated - aRated;
      if (sortBy === 'rated-asc') return aRated - bRated;
      if (sortBy === 'release-desc') return bRel - aRel;
      if (sortBy === 'release-asc') {
        if (!aRel && !bRel) return 0;
        if (!aRel) return 1;
        if (!bRel) return -1;
        return aRel - bRel;
      }
      if (sortBy === 'rating-desc') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'rating-asc') return (a.rating || 0) - (b.rating || 0);
      if (sortBy === 'title-asc') return (a.serieDetails?.name || '').localeCompare(b.serieDetails?.name || '', 'pt-BR');
      return 0;
    });
  }, [episodeRatings, q, matchedMediaKeys, selectedRating, ratedYear, selectedYear, onlyWithComment, sortBy]);

  // Nos filtros por título/data o resultado depende dos detalhes de episódios
  // fora da página. Na navegação normal só consultamos as temporadas visíveis.
  const needed = useMemo(() => {
    if (activeTab !== 'episodes') return '';
    const all = q || selectedYear !== 'all' || sortBy.startsWith('release-');
    const candidates = all ? episodeRatings : filteredEpisodes.slice(0,visibleLimit);
    return [...new Set(candidates.map(seasonKey).filter(key => !seasons[key]))].join(',');
  }, [activeTab, q, selectedYear, sortBy, episodeRatings, filteredEpisodes, visibleLimit, seasons]);

  useEffect(() => {
    if (!needed) { setRequestingEpisodes(false); return; }
    const controller = new AbortController();
    const {signal} = controller;
    setRequestingEpisodes(true);
    const fresh:Record<string,SeasonDetail> = {};
    void mapLimited(needed.split(','),3,async key => {
      const [id, number] = key.split('_').map(Number);
      try {
        const response = await serieApi.getSeasonDetails(id,number,signal);
        if (response.data) fresh[key] = response.data;
      } catch { /* Mantém o número do episódio quando os detalhes estão indisponíveis. */ }
    },signal).then(() => {
      if (signal.aborted) return;
      if (Object.keys(fresh).length) setSeasons(previous => ({...previous,...fresh}));
      setRequestingEpisodes(false);
    });
    return () => controller.abort();
  },[needed]);

  const currentList =
    activeTab === 'movies'
      ? filteredMovies
      : activeTab === 'series'
      ? filteredSeries
      : filteredEpisodes;

  const totalCount = currentList.length;
  const visibleList = currentList.slice(0, visibleLimit);

  return (
    <div className="lm-library">
      <div className="lm-wrap">
        <LibraryHeader
          search={searchQuery} onSearch={setSearchQuery} actors={matchedActorNames} searching={searchingActors}
          actions={<Link to={'/estatisticas'+(ratedYear?'?ano='+ratedYear:'')} className="lm-stats-link">
            <ChartColumn size={16}/>Estatísticas</Link>}
          title="Minhas avaliações" count={movieRatings.length + serieRatings.length + episodeRatings.length}
          active={!!q || !!ratedYear || selectedRating!=='all' || selectedYear!=='all' || sortBy!=='rated-desc' || onlyWithComment || onlyRewatched}
          reset={handleResetFilters} placeholder="Buscar título, episódio ou artista"
          tabs={<>
            <button aria-pressed={viewMode==='split' && activeTab!=='episodes'} onClick={()=>selectScope('todos')}>Filmes e séries</button>
            <button aria-pressed={viewMode==='unified' && activeTab==='movies'} onClick={()=>selectScope('filmes')}>Filmes ({filteredMovies.length})</button>
            <button aria-pressed={viewMode==='unified' && activeTab==='series'} onClick={()=>selectScope('series')}>Séries ({filteredSeries.length})</button>
            <button aria-pressed={activeTab==='episodes'} onClick={()=>selectScope('episodios')}>Episódios ({filteredEpisodes.length})</button>
          </>}>
          <label>Minha nota
            <select value={selectedRating} onChange={e=>setSelectedRating(e.target.value)}>
             <option value="all">Todas as Notas</option>
             <optgroup label="Notas Mínimas">
             <option value="min-9">9+ ★ (Excelente)</option>
             <option value="min-8">8+ ★ (Muito bom)</option>
             <option value="min-7">7+ ★ (Bom)</option>
             <option value="min-6">6+ ★ (Regular)</option>
             </optgroup>
             <optgroup label="Nota Específica">
             <option value="exact-10">10 ★ (Obra-prima)</option>
             <option value="range-9">9 ★ (9.0 a 9.9)</option>
             <option value="range-8">8 ★ (8.0 a 8.9)</option>
             <option value="range-7">7 ★ (7.0 a 7.9)</option>
             <option value="range-6">6 ★ (6.0 a 6.9)</option>
             <option value="range-5">5 ★ (5.0 a 5.9)</option>
             <option value="range-under-5">Menor que 5 ★</option>
             </optgroup>
            </select>
          </label>
          <label>Ano de estreia
            <select value={selectedYear} onChange={e=>setSelectedYear(e.target.value)}>
             <option value="all">Todos os Anos</option>
             {availableDecades.length > 0 && (
             <optgroup label="Por Década">
             {availableDecades.map((d) => (
             <option key={d.value} value={d.value}>
             {d.label}
             </option>
             ))}
             </optgroup>
             )}
             {availableYears.length > 0 && (
             <optgroup label="Por Ano">
             {availableYears.map((year) => (
             <option key={year} value={String(year)}>
             {year}
             </option>
             ))}
             </optgroup>
             )}
            </select>
          </label>
          <label>Ordenar por
            <select value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)}>
             <option value="rated-desc">Avaliação (mais recente)</option>
             <option value="rated-asc">Avaliação (mais antiga)</option>
             <option value="release-desc">Lançamento (mais novo)</option>
             <option value="release-asc">Lançamento (mais antigo)</option>
             <option value="rating-desc">Maior nota</option>
             <option value="rating-asc">Menor nota</option>
             <option value="rewatch-desc">Mais reassistidos</option>
             <option value="title-asc">Título (A–Z)</option>
            </select>
          </label>
          <label className="lm-check"><input type="checkbox" checked={onlyWithComment} onChange={e=>setOnlyWithComment(e.target.checked)}/>Com comentário</label>
          {activeTab!=='episodes' && <label className="lm-check"><input type="checkbox" checked={onlyRewatched} onChange={e=>setOnlyRewatched(e.target.checked)}/>Reassistidos</label>}
        </LibraryHeader>
        {(ratedYear || selectedRating!=='all') && <div className="lm-ratings-tags">
          {ratedYear && <button onClick={()=>setCriteria({anoAvaliacao:null})}>Avaliados em {ratedYear} <X size={14}/></button>}
          {selectedRating!=='all' && <button onClick={()=>setSelectedRating('all')}>
            Nota {selectedRating.startsWith('min-') ? selectedRating.slice(4)+'+' :
              scoreLabel(selectedRating==='range-under-5'?4:Number(selectedRating.split('-')[1]))} <X size={14}/>
          </button>}
        </div>}

        {requestingEpisodes && <p className="lm-fetching" role="status">Carregando detalhes dos episódios…</p>}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : viewMode === 'split' && activeTab !== 'episodes' ? (
          /* MODO LADO A LADO */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Coluna Filmes */}
            <div className="lm-lib-group flex flex-col">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                    <Film className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-white text-base">Filmes Avaliados</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-bold">
                  {filteredMovies.length}
                </span>
              </div>
              {filteredMovies.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/[0.06] rounded-xl bg-[#0a0a0f]/30">
                  <Film className="w-8 h-8 text-white/15 mb-2" />
                  <p className="text-white/40 text-sm font-medium">
                    {searchQuery || ratedYear || selectedRating !== 'all' || selectedYear !== 'all'
                      ? 'Nenhum filme corresponde aos filtros'
                      : 'Nenhum filme avaliado'}
                  </p>
                  {(searchQuery || ratedYear || selectedRating !== 'all' || selectedYear !== 'all') && (
                    <button
                      onClick={handleResetFilters}
                      className="mt-3 text-xs text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {filteredMovies.slice(0, visibleLimit).map((item) => (
                    <MediaCard
                      key={`split-m-${item.id}`}
                      id={item.movieId}
                      title={item.details?.title || `Filme #${item.movieId}`}
                      posterPath={item.details?.poster_path || null}
                      voteAverage={item.details?.vote_average || 0}
                      releaseDate={item.details?.release_date}
                      type="movie"
                      isFavoriteInitial={favoriteMovieIds.has(item.movieId)}
                      userRating={{
                        rating: item.rating,
                        comment: item.comment,
                        rewatchCount: item.rewatchCount,
                      }}
                      onQuickView={() =>
                        setEditingItem({
                          id: item.movieId,
                          title: item.details?.title || '',
                          posterPath: item.details?.poster_path || null,
                          type: 'movie',
                          rating: item.rating,
                          comment: item.comment,
                          rewatchCount: item.rewatchCount,
                        })
                      }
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
                  <h3 className="font-bold text-white text-base">Séries Avaliadas</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs font-bold">
                  {filteredSeries.length}
                </span>
              </div>
              {filteredSeries.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/[0.06] rounded-xl bg-[#0a0a0f]/30">
                  <Tv className="w-8 h-8 text-white/15 mb-2" />
                  <p className="text-white/40 text-sm font-medium">
                    {searchQuery || ratedYear || selectedRating !== 'all' || selectedYear !== 'all'
                      ? 'Nenhuma série corresponde aos filtros'
                      : 'Nenhuma série avaliada'}
                  </p>
                  {(searchQuery || ratedYear || selectedRating !== 'all' || selectedYear !== 'all') && (
                    <button
                      onClick={handleResetFilters}
                      className="mt-3 text-xs text-violet-400 hover:text-violet-300 underline cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {filteredSeries.slice(0, visibleLimit).map((item) => (
                    <MediaCard
                      key={`split-s-${item.id}`}
                      id={item.serieId}
                      title={item.details?.name || `Série #${item.serieId}`}
                      posterPath={item.details?.poster_path || null}
                      voteAverage={item.details?.vote_average || 0}
                      releaseDate={item.details?.first_air_date}
                      type="serie"
                      isFavoriteInitial={favoriteSerieIds.has(item.serieId)}
                      userRating={{
                        rating: item.rating,
                        comment: item.comment,
                        rewatchCount: item.rewatchCount,
                      }}
                      onQuickView={() =>
                        setEditingItem({
                          id: item.serieId,
                          title: item.details?.name || '',
                          posterPath: item.details?.poster_path || null,
                          type: 'serie',
                          rating: item.rating,
                          comment: item.comment,
                          rewatchCount: item.rewatchCount,
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Botão Carregar Mais em Lado a Lado */}
            {(filteredMovies.length > visibleLimit || filteredSeries.length > visibleLimit) && (
              <div className="flex justify-center mt-12 col-span-1 lg:col-span-2">
                <LoadMore load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais avaliações ("+(Math.max(0, filteredMovies.length - visibleLimit) + Math.max(0, filteredSeries.length - visibleLimit))+" restantes)"}/>
              </div>
            )}
          </div>
        ) : totalCount === 0 ? (
          <div className="text-center py-20 bg-[#14141c]/40 rounded-2xl border border-white/[0.06]">
            <Star className="w-12 h-12 text-zinc-600 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-zinc-300">
              {searchQuery || ratedYear || selectedRating !== 'all' || selectedYear !== 'all'
                ? 'Nenhuma avaliação encontrada com os filtros selecionados'
                : activeTab === 'movies'
                ? 'Nenhum filme avaliado ainda'
                : activeTab === 'series'
                ? 'Nenhuma série avaliada ainda'
                : 'Nenhum episódio avaliado ainda'}
            </h3>
            {(searchQuery || ratedYear || selectedRating !== 'all' || selectedYear !== 'all') && (
              <button
                onClick={handleResetFilters}
                className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-all cursor-pointer shadow-lg shadow-indigo-600/20"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div>
            {activeTab === 'movies' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
                {(visibleList as (RatingMovieResponse & { details?: MovieCard })[]).map((item) => (
                  <MediaCard
                    key={`m-${item.id}`}
                    id={item.movieId}
                    title={item.details?.title || `Filme #${item.movieId}`}
                    posterPath={item.details?.poster_path || null}
                    voteAverage={item.details?.vote_average || 0}
                    releaseDate={item.details?.release_date}
                    type="movie"
                    isFavoriteInitial={favoriteMovieIds.has(item.movieId)}
                    userRating={{
                      rating: item.rating,
                      comment: item.comment,
                      rewatchCount: item.rewatchCount,
                    }}
                    onQuickView={() =>
                      setEditingItem({
                        id: item.movieId,
                        title: item.details?.title || '',
                        posterPath: item.details?.poster_path || null,
                        type: 'movie',
                        rating: item.rating,
                        comment: item.comment,
                        rewatchCount: item.rewatchCount,
                      })
                    }
                  />
                ))}
              </div>
            )}

            {activeTab === 'series' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">
                {(visibleList as (RatingSerieResponse & { details?: SerieCard })[]).map((item) => (
                  <MediaCard
                    key={`s-${item.id}`}
                    id={item.serieId}
                    title={item.details?.name || `Série #${item.serieId}`}
                    posterPath={item.details?.poster_path || null}
                    voteAverage={item.details?.vote_average || 0}
                    releaseDate={item.details?.first_air_date}
                    type="serie"
                    isFavoriteInitial={favoriteSerieIds.has(item.serieId)}
                    userRating={{
                      rating: item.rating,
                      comment: item.comment,
                      rewatchCount: item.rewatchCount,
                    }}
                    onQuickView={() =>
                      setEditingItem({
                        id: item.serieId,
                        title: item.details?.name || '',
                        posterPath: item.details?.poster_path || null,
                        type: 'serie',
                        rating: item.rating,
                        comment: item.comment,
                        rewatchCount: item.rewatchCount,
                      })
                    }
                  />
                ))}
              </div>
            )}

            {activeTab === 'episodes' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {(visibleList as EnrichedEpisodeRating[]).map((item) => {
                  const imageUrl = item.episodeDetails?.still_path
                    ? `https://image.tmdb.org/t/p/w500${item.episodeDetails.still_path}`
                    : item.serieDetails?.backdrop_path
                    ? `https://image.tmdb.org/t/p/w500${item.serieDetails.backdrop_path}`
                    : item.serieDetails?.poster_path
                    ? `https://image.tmdb.org/t/p/w500${item.serieDetails.poster_path}`
                    : null;

                  return (
                    <div
                      key={`ep-${item.id || `${item.serieId}-${item.seasonNumber}-${item.episodeNumber}`}`}
                      className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0f1320] transition-all duration-300 hover:-translate-y-1 hover:border-amber-500/40 hover:shadow-[0_12px_40px_rgba(0,0,0,0.6)]"
                    >
                      {/* Top subtle glow on hover */}
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-500/40 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-30" />

                      {/* Banner do Episódio (aspect 16:9) */}
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-white/5">
                        {imageUrl ? (
                          <img
                            src={imageUrl}
                            alt={item.episodeDetails?.name || `Episódio ${item.episodeNumber}`}
                            loading="lazy"
                            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-600">
                            <Tv className="w-10 h-10 opacity-40" />
                          </div>
                        )}

                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090c15] via-transparent to-transparent opacity-80" />

                        {/* Badge Temporada e Episódio */}
                        <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-amber-300 bg-black/75 backdrop-blur-md rounded-xl border border-amber-500/30">
                          T{item.seasonNumber} · E{item.episodeNumber}
                        </div>

                        {/* Badge da Nota do Usuário */}
                        <div className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-1 px-2.5 py-1 text-xs font-black text-zinc-950 bg-amber-400 rounded-xl shadow-lg">
                          <Star className="w-3.5 h-3.5 fill-zinc-950" />
                          <span>{Number(item.rating).toFixed(1)}</span>
                        </div>
                      </div>

                      {/* Informações */}
                      <div className="flex flex-col flex-1 p-4 justify-between gap-3">
                        <div className="space-y-1">
                          <Link
                            to={`/series/${item.serieId}`}
                            className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 hover:underline truncate block"
                            title={item.serieDetails?.name || `Série #${item.serieId}`}
                          >
                            {item.serieDetails?.name || `Série #${item.serieId}`}
                          </Link>

                          <Link
                            to={`/series/${item.serieId}/season/${item.seasonNumber}`}
                            className="text-sm font-bold text-white hover:text-amber-400 line-clamp-1 block transition-colors"
                            title={item.episodeDetails?.name || `Episódio ${item.episodeNumber}`}
                          >
                            {item.episodeDetails?.name || `Episódio ${item.episodeNumber}`}
                          </Link>

                          {item.episodeDetails?.air_date && (
                            <p className="text-[11px] text-zinc-400">
                              Exibido em: {new Date(item.episodeDetails.air_date + 'T00:00:00').toLocaleDateString('pt-BR')}
                            </p>
                          )}

                          {item.comment && (
                            <div className="mt-2 text-xs text-zinc-300 bg-white/[0.03] border border-white/[0.05] rounded-xl p-2.5 italic line-clamp-2">
                              "{item.comment}"
                            </div>
                          )}
                        </div>

                        {/* Botões de Ação */}
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.05]">
                          <button
                            onClick={() =>
                              setEditingEpisode({
                                serieId: item.serieId,
                                seasonNumber: item.seasonNumber,
                                episodeNumber: item.episodeNumber,
                                episodeTitle: item.episodeDetails?.name || `Episódio ${item.episodeNumber}`,
                                serieTitle: item.serieDetails?.name,
                                rating: Number(item.rating),
                                comment: item.comment,
                              })
                            }
                            className="flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                          >
                            <Star className="w-3.5 h-3.5" />
                            <span>Editar Nota</span>
                          </button>

                          <Link
                            to={`/series/${item.serieId}/season/${item.seasonNumber}`}
                            className="text-xs text-zinc-400 hover:text-white px-2 py-1.5 rounded-lg transition-colors"
                          >
                            Ver Temporada →
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Botão Carregar Mais */}
            {visibleLimit < totalCount && (
              <div className="flex justify-center mt-12">
                <LoadMore load={()=>setVisibleLimit(prev=>prev+24)} label={"Carregar mais avaliações ("+(totalCount - visibleLimit)+" restantes)"}/>
              </div>
            )}
          </div>
        )}
      </div>

      {editingItem && (
        <RatingModal
          isOpen={!!editingItem}
          onClose={() => setEditingItem(null)}
          mediaId={editingItem.id}
          mediaType={editingItem.type}
          mediaTitle={editingItem.title}
          posterPath={editingItem.posterPath}
          initialRating={editingItem.rating}
          initialComment={editingItem.comment || ''}
          initialRewatchCount={editingItem.rewatchCount || 0}
          onSuccess={loadRatings}
        />
      )}

      {editingEpisode && (
        <EpisodeRatingModal
          isOpen={!!editingEpisode}
          onClose={() => setEditingEpisode(null)}
          serieId={editingEpisode.serieId}
          seasonNumber={editingEpisode.seasonNumber}
          episodeNumber={editingEpisode.episodeNumber}
          episodeTitle={editingEpisode.episodeTitle}
          serieTitle={editingEpisode.serieTitle}
          initialRating={editingEpisode.rating}
          initialComment={editingEpisode.comment || ''}
          onSuccess={loadRatings}
        />
      )}
    </div>
  );
};
