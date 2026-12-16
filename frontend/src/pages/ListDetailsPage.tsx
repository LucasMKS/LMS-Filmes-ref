import { ArrowLeft, Trash2, Users, Search, Plus, BookmarkX } from 'lucide-react';
import { LoadMore } from '../components/LoadMore';
import { mapLimited } from '../utils/parallel';
import { CatalogImage } from '../components/CatalogImage';
import { calendarYear } from '../utils/calendar';
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { customListApi, actorListApi, movieApi, serieApi, actorApi } from '../services/api';
import { CustomList, ActorList, TmdbMovie, TmdbSerie, TmdbPerson } from '../types';
import { MediaCard } from '../components/MediaCard';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { toast } from 'sonner';

export const ListDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const listId = Number(id);
  const isActorList = location.pathname.includes('/atores/');

  if (isActorList) {
    return <Navigate to={`/listas/atores/${id}`} replace />;
  }

  const { movieRatings, serieRatings } = useUserRatingsStore();

  const [mediaList, setMediaList] = useState<CustomList | null>(null);
  const [actorList, setActorList] = useState<ActorList | null>(null);
  const [loading, setLoading] = useState(true);

  // Loaded items
  const [loadedMedia, setLoadedMedia] = useState<
    { id: number; type: 'movie' | 'serie'; title: string; poster: string | null; voteAverage: number; date?: string }[]
  >([]);
  const [loadedActors, setLoadedActors] = useState<TmdbPerson[]>([]);

  // Search & Filter inside list
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'serie'>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'default' | 'rating_desc' | 'rating_asc' | 'date_desc' | 'title_asc'>('default');

  // Quick Add search state
  const [addItemSearchQuery, setAddItemSearchQuery] = useState('');
  const [addItemSearchResults, setAddItemSearchResults] = useState<any[]>([]);
  const [isSearchingAddItem, setIsSearchingAddItem] = useState(false);

  const [visible,setVisible]=useState(24);
  useEffect(()=>{setVisible(24);},[typeFilter,minRating,sortBy,searchQuery]);
  useEffect(() => {
    const controller=new AbortController();
    if (listId) void loadList(controller);
    return ()=>controller.abort();
  }, [listId, isActorList]);

  // Debounced search for Quick Add
  useEffect(() => {
    if (!addItemSearchQuery || addItemSearchQuery.trim().length < 2) {
      setAddItemSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingAddItem(true);
      try {
        if (isActorList) {
          const res = await actorApi.search(addItemSearchQuery.trim()).catch(() => ({ data: { results: [] } }));
          const actors = (res.data?.results || []).slice(0, 6);
          setAddItemSearchResults(actors);
        } else {
          const [moviesRes, seriesRes] = await Promise.all([
            movieApi.search(addItemSearchQuery.trim()).catch(() => ({ data: { results: [] } })),
            serieApi.search(addItemSearchQuery.trim()).catch(() => ({ data: { results: [] } })),
          ]);

          const moviesList = (moviesRes.data?.results || []).slice(0, 5).map((m: any) => ({
            id: m.id,
            type: 'movie' as const,
            title: m.title,
            posterPath: m.poster_path || null,
            backdropPath: m.backdrop_path || null,
            voteAverage: m.vote_average,
            releaseYear: m.release_date ? calendarYear(m.release_date) : undefined,
          }));

          const seriesList = (seriesRes.data?.results || []).slice(0, 5).map((s: any) => ({
            id: s.id,
            type: 'serie' as const,
            title: s.name,
            posterPath: s.poster_path || null,
            backdropPath: s.backdrop_path || null,
            voteAverage: s.vote_average,
            releaseYear: s.first_air_date ? calendarYear(s.first_air_date) : undefined,
          }));

          setAddItemSearchResults([...moviesList, ...seriesList]);
        }
      } catch (err) {
        console.error('Erro na busca de títulos');
      } finally {
        setIsSearchingAddItem(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [addItemSearchQuery, isActorList]);

  const loadList = async (controller:AbortController) => {
    setLoading(true);
    try {
      if (isActorList) {
        const res = await actorListApi.getList(listId);
        setActorList(res.data);

        // Load actors
        const actors = await mapLimited(res.data.items || [],4,async item => {
            try {
              const a = await actorApi.getDetails(Number(item.actorId));
              return a.data;
            } catch {
              return null;
            }
            },controller.signal);
        setLoadedActors(actors.filter(Boolean) as TmdbPerson[]);
      } else {
        const res = await customListApi.getList(listId);
        setMediaList(res.data);

        // Load media details
        const items = await mapLimited(res.data.items || [],4,async (item: any) => {
            const rawType = (item.mediaType || item.type || '').toString().toLowerCase();
            const isMovie = rawType === 'movie';
            const mediaIdNum = Number(item.mediaId || item.id);

            // If backend already persisted title and poster
            if (item.title && (item.posterPath || item.poster_path)) {
              return {
                id: mediaIdNum,
                type: (isMovie ? 'movie' : 'serie') as 'movie' | 'serie',
                title: item.title,
                poster: item.posterPath || item.poster_path,
                voteAverage: item.voteAverage ?? item.vote_average ?? 0,
                date: item.releaseYear || item.release_year,
              };
            }

            try {
              if (isMovie) {
                const m = await movieApi.getDetails(mediaIdNum);
                return {
                  id: mediaIdNum,
                  type: 'movie' as const,
                  title: m.data.title,
                  poster: m.data.poster_path,
                  voteAverage: m.data.vote_average,
                  date: m.data.release_date,
                };
              } else {
                const s = await serieApi.getDetails(mediaIdNum);
                return {
                  id: mediaIdNum,
                  type: 'serie' as const,
                  title: s.data.name,
                  poster: s.data.poster_path,
                  voteAverage: s.data.vote_average,
                  date: s.data.first_air_date,
                };
              }
            } catch {
              // Try the other type in case of inverted classification
              try {
                if (!isMovie) {
                  const mFallback = await movieApi.getDetails(mediaIdNum);
                  return {
                    id: mediaIdNum,
                    type: 'movie' as const,
                    title: mFallback.data.title,
                    poster: mFallback.data.poster_path,
                    voteAverage: mFallback.data.vote_average,
                    date: mFallback.data.release_date,
                  };
                } else {
                  const sFallback = await serieApi.getDetails(mediaIdNum);
                  return {
                    id: mediaIdNum,
                    type: 'serie' as const,
                    title: sFallback.data.name,
                    poster: sFallback.data.poster_path,
                    voteAverage: sFallback.data.vote_average,
                    date: sFallback.data.first_air_date,
                  };
                }
              } catch {
                if (item.title) {
                  return {
                    id: mediaIdNum,
                    type: (isMovie ? 'movie' : 'serie') as 'movie' | 'serie',
                    title: item.title,
                    poster: item.posterPath || item.poster_path || null,
                    voteAverage: item.voteAverage ?? item.vote_average ?? 0,
                    date: item.releaseYear,
                  };
                }
                return null;
              }
            }
            },controller.signal);
        setLoadedMedia(items.filter(Boolean) as any[]);
      }
    } catch {
      toast.error('Erro ao carregar lista');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAddMedia = async (item: any) => {
    const isAlreadyIn = loadedMedia.some((m) => m.id === item.id && m.type === item.type);
    if (isAlreadyIn) {
      await handleRemoveMediaItem(item.id, item.type);
    } else {
      try {
        await customListApi.addItem(listId, {
          id: item.id,
          type: item.type,
          title: item.title,
          posterPath: item.posterPath,
          backdropPath: item.backdropPath,
          voteAverage: item.voteAverage,
          releaseYear: item.releaseYear,
        });
        setLoadedMedia((prev) => [
          {
            id: item.id,
            type: item.type,
            title: item.title,
            poster: item.posterPath,
            voteAverage: item.voteAverage || 0,
            date: item.releaseYear,
          },
          ...prev,
        ]);
        toast.success(`"${item.title}" adicionado à lista!`);
      } catch {
        toast.error('Erro ao adicionar à lista');
      }
    }
  };

  const handleToggleAddActor = async (actor: TmdbPerson) => {
    const isAlreadyIn = loadedActors.some((a) => a.id === actor.id);
    if (isAlreadyIn) {
      await handleRemoveActorItem(actor.id);
    } else {
      try {
        await actorListApi.addActor(listId, actor.id, {
          name: actor.name,
          profilePath: actor.profile_path,
          department: actor.known_for_department,
        });
        setLoadedActors((prev) => [actor, ...prev]);
        toast.success(`"${actor.name}" adicionado à lista de atores!`);
      } catch {
        toast.error('Erro ao adicionar ator à lista');
      }
    }
  };

  const handleRemoveMediaItem = async (mediaId: number, mediaType: 'movie' | 'serie') => {
    try {
      await customListApi.removeItem(listId, mediaId, mediaType);
      setLoadedMedia((prev) => prev.filter((item) => !(item.id === mediaId && item.type === mediaType)));
      toast.info('Item removido da lista');
    } catch {
      toast.error('Erro ao remover item da lista');
    }
  };

  const handleRemoveActorItem = async (actorId: number) => {
    try {
      await actorListApi.removeActor(listId, actorId);
      setLoadedActors((prev) => prev.filter((a) => a.id !== actorId));
      toast.info('Ator removido da lista');
    } catch {
      toast.error('Erro ao remover ator da lista');
    }
  };

  // Filter media items
  const filteredMedia = useMemo(() => {
    let result = loadedMedia.filter((item) => {
      const matchesSearch = !searchQuery || item.title.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType = typeFilter === 'all' || item.type === typeFilter;
      const matchesRating = minRating === 0 || (typeof item.voteAverage === 'number' && item.voteAverage >= minRating);
      return matchesSearch && matchesType && matchesRating;
    });

    if (sortBy === 'rating_desc') {
      result = [...result].sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    } else if (sortBy === 'rating_asc') {
      result = [...result].sort((a, b) => (a.voteAverage || 0) - (b.voteAverage || 0));
    } else if (sortBy === 'title_asc') {
      result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'date_desc') {
      result = [...result].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }

    return result;
  }, [loadedMedia, searchQuery, typeFilter, minRating, sortBy]);

  const filteredActors = useMemo(() => {
    return loadedActors.filter((actor) => {
      return !searchQuery || actor.name.toLowerCase().includes(searchQuery.toLowerCase());
    });
  }, [loadedActors, searchQuery]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const movieCount = loadedMedia.filter(item => item.type === 'movie').length;
  const seriesCount = loadedMedia.length - movieCount;
  const title = isActorList ? actorList?.name : mediaList?.name;
  const description = isActorList ? actorList?.description : mediaList?.description;

  if (!isActorList && !mediaList) {
    return (
      <div className="min-h-screen pb-16 pt-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate('/listas')}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar para Listas
          </button>
          <div className="p-12 text-center bg-zinc-900/40 border border-zinc-800 rounded-2xl">
            <BookmarkX className="w-12 h-12 text-zinc-600 mx-auto mb-3" />
            <h2 className="text-xl font-bold text-white mb-2">Lista não encontrada</h2>
            <p className="text-sm text-zinc-400 mb-6">A lista que você tentou acessar não existe ou foi removida.</p>
            <button
              onClick={() => navigate('/listas')}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Ver todas as listas
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isActorList && !actorList) {
    return (
      <div className="min-h-screen pb-16 pt-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate('/listas')}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar para Listas
          </button>
          <div className="p-12 text-center bg-zinc-900/40 border border-zinc-800 rounded-2xl">
            <BookmarkX className="w-12 h-12 text-zinc-600 mx-auto mb-3" />
            <h2 className="text-xl font-bold text-white mb-2">Lista de atores não encontrada</h2>
            <p className="text-sm text-zinc-400 mb-6">A lista que você tentou acessar não existe ou foi removida.</p>
            <button
              onClick={() => navigate('/listas')}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Ver todas as listas
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lm-record">
      <div className="lm-wrap">
        <button
          type="button"
          onClick={() => {
            if (window.history.state?.idx > 0) {
              navigate(-1);
            } else {
              navigate('/listas');
            }
          }}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para Listas
        </button>

        <div className="lm-list-intro">
          <div>
            <span className="lm-kind">{isActorList?'Lista de atores':'Lista de filmes e séries'}</span>
            <h1>{title}</h1>
            {description && <p>{description}</p>}
            <div className="lm-list-count">
              {isActorList ? loadedActors.length+(loadedActors.length===1?' artista':' artistas') :
                movieCount+(movieCount===1?' filme':' filmes')+' · '+seriesCount+(seriesCount===1?' série':' séries')}
            </div>
          </div>
          {/* Lado Esquerdo: Busca rápida para Adicionar Títulos à Lista */}
          <div className="lm-add-search">
            <div className="flex items-center justify-between">
              <div className="lm-add-caption">
                <Plus size={17}/>
                <span>{isActorList ? 'Adicionar atores a esta lista' : 'Adicionar filmes ou séries a esta lista'}</span>
              </div>
              {addItemSearchQuery && (
                <button
                  onClick={() => {
                    setAddItemSearchQuery('');
                    setAddItemSearchResults([]);
                  }}
                  className="text-[11px] text-white/40 hover:text-white transition-colors cursor-pointer"
                >
                  Limpar busca
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2 z-10" />
              <input
                type="text"
                  aria-label="Buscar para adicionar" placeholder={isActorList?"Nome do artista":"Nome do filme ou da série"}
                value={addItemSearchQuery}
                onChange={(e) => setAddItemSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-black/40 border border-white/10 text-white placeholder:text-white/30 text-xs rounded-xl focus:border-purple-500 focus:outline-none"
              />

              {/* Dropdown FLUTUANTE que sobrepõe sem mover o layout */}
              {(isSearchingAddItem || addItemSearchResults.length > 0 || (addItemSearchQuery.trim().length >= 2 && !isSearchingAddItem)) && (
                <div className="absolute top-full left-0 right-0 mt-2 z-50 bg-[#12121a]/95 border border-purple-500/30 rounded-2xl p-2.5 shadow-2xl backdrop-blur-2xl space-y-1.5 max-h-72 overflow-y-auto">
                  {isSearchingAddItem ? (
                    <div className="p-3 text-center text-xs text-white/40 animate-pulse font-medium">
                      Buscando no catálogo...
                    </div>
                  ) : addItemSearchResults.length > 0 ? (
                    addItemSearchResults.map((result) => {
                      if (isActorList) {
                        const inList = loadedActors.some((a) => a.id === result.id);
                        const profileUrl = result.profile_path
                          ? `https://image.tmdb.org/t/p/w92${result.profile_path}`
                          : '';

                        return (
                          <div
                            key={result.id}
                            className="flex items-center justify-between p-2 rounded-xl bg-white/[0.04] border border-white/5 hover:bg-white/[0.08] transition-all"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <CatalogImage person src={profileUrl} alt={result.name} className="w-8 h-10 rounded-lg object-cover bg-white/5 shrink-0 border border-white/10" />
                              <div className="min-w-0">
                                <h5 className="text-xs font-bold text-white line-clamp-1">{result.name}</h5>
                                <span className="text-[10px] text-white/40">{result.known_for_department || 'Ator'}</span>
                              </div>
                            </div>
                            <button
                              onClick={() => handleToggleAddActor(result)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                                inList
                                  ? 'bg-red-500/15 text-red-400 border border-red-500/20 hover:bg-red-500/25'
                                  : 'bg-purple-600 hover:bg-purple-500 text-white shadow-md'
                              }`}
                            >
                              {inList ? <><Trash2 className="w-3 h-3" /> Remover</> : <><Plus className="w-3 h-3" /> Adicionar</>}
                            </button>
                          </div>
                        );
                      }

                      const inList = loadedMedia.some((m) => m.id === result.id && m.type === result.type);
                      const posterUrl = result.posterPath
                        ? `https://image.tmdb.org/t/p/w92${result.posterPath}`
                        : '';

                      return (
                        <div
                          key={`${result.type}_${result.id}`}
                          className="flex items-center justify-between p-2 rounded-xl bg-white/[0.04] border border-white/5 hover:bg-white/[0.08] transition-all"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <CatalogImage src={posterUrl} alt={result.title} className="w-8 h-11 rounded-lg object-cover bg-white/5 shrink-0 border border-white/10" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] px-1.5 py-0.2 rounded font-semibold border ${
                                  result.type === 'movie'
                                    ? 'bg-purple-500/10 text-purple-300 border-purple-500/20'
                                    : 'bg-violet-500/10 text-violet-300 border-violet-500/20'
                                }`}>
                                  {result.type === 'movie' ? 'Filme' : 'Série'}
                                </span>
                                {result.releaseYear && <span className="text-[10px] text-white/40 font-medium">{result.releaseYear}</span>}
                              </div>
                              <h5 className="text-xs font-bold text-white line-clamp-1 mt-0.5">{result.title}</h5>
                            </div>
                          </div>

                          <button
                            onClick={() => handleToggleAddMedia(result)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                              inList
                                ? 'bg-red-500/15 text-red-400 border border-red-500/20 hover:bg-red-500/25'
                                : 'bg-purple-600 hover:bg-purple-500 text-white shadow-md'
                            }`}
                          >
                            {inList ? <><Trash2 className="w-3 h-3" /> Remover</> : <><Plus className="w-3 h-3" /> Adicionar</>}
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-center text-xs text-white/40 font-medium">
                      Nenhum título encontrado para "{addItemSearchQuery}".
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

        </div>
        {(isActorList ? loadedActors.length : loadedMedia.length)>0 &&
          <div className="lm-list-tools">
            <div className="lm-lib-search">
              <Search size={17}/>
              <input type="search" aria-label="Buscar nesta lista" placeholder="Buscar nesta lista"
                value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/>
            </div>
            {!isActorList && <>
              <div className="lm-switch">
                {(['all','movie','serie'] as const).map((kind,i)=>
                  <button key={kind} aria-pressed={typeFilter===kind} onClick={()=>setTypeFilter(kind)}>
                    {['Todos','Filmes','Séries'][i]}
                  </button>)}
              </div>
              <select aria-label="Nota mínima no TMDB" value={minRating} onChange={e=>setMinRating(Number(e.target.value))}>
                <option value={0}>Todas as notas</option>
                {[8,7,6,5].map(n=><option key={n} value={n}>TMDB {n}+</option>)}
              </select>
              <select aria-label="Ordenar lista" value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)}>
                <option value="default">Ordem da lista</option>
                <option value="rating_desc">Maior nota</option>
                <option value="rating_asc">Menor nota</option>
                <option value="title_asc">Título de A a Z</option>
                <option value="date_desc">Estreia mais recente</option>
              </select>
            </>}
            {(searchQuery || minRating>0 || typeFilter!=='all' || sortBy!=='default') &&
              <button className="lm-reset-list" onClick={()=>{
                setSearchQuery('');setTypeFilter('all');setMinRating(0);setSortBy('default');
              }}>Limpar filtros</button>}
          </div>}

        {/* Content */}
        {!isActorList ? (
          filteredMedia.length === 0 ? (
            <div className="text-center py-16 bg-zinc-900/20 rounded-2xl border border-zinc-800">
              <BookmarkX className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm text-zinc-400">
                {loadedMedia.length === 0
                  ? 'Esta lista está vazia no momento.'
                  : minRating > 0
                  ? `Nenhum título encontrado com nota TMDB ≥ ${minRating.toFixed(1)}.`
                  : 'Nenhum item corresponde aos filtros selecionados.'}
              </p>
              {(minRating > 0 || searchQuery || typeFilter !== 'all') && loadedMedia.length > 0 && (
                <button
                  onClick={() => {
                    setMinRating(0);
                    setSearchQuery('');
                    setTypeFilter('all');
                  }}
                  className="mt-3 px-3 py-1.5 text-xs font-semibold text-indigo-400 hover:underline cursor-pointer"
                >
                  Limpar filtros de busca e nota
                </button>
              )}
            </div>
          ) : (
          <div className="lm-posters">
              {filteredMedia.slice(0,visible).map((item) => (
                <div key={`${item.type}-${item.id}`} className="relative group">
                  <MediaCard
                    id={item.id}
                    title={item.title}
                    posterPath={item.poster}
                    voteAverage={item.voteAverage}
                    releaseDate={item.date}
                    type={item.type}
                    userRating={item.type === 'movie' ? movieRatings[item.id] || null : serieRatings[item.id] || null}
                  />
                  <button
                    aria-label={"Remover "+item.title+" da lista"}
                    onClick={() => handleRemoveMediaItem(item.id, item.type)}
                    className="w-full mt-1.5 py-1 text-xs text-zinc-400 hover:text-red-400 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remover da lista
                  </button>
                </div>
              ))}
            </div>
          )
        ) : filteredActors.length === 0 ? (
          <div className="text-center py-16 bg-zinc-900/20 rounded-2xl border border-zinc-800">
            <Users className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
            <p className="text-sm text-zinc-400">
              {loadedActors.length === 0 ? 'Esta lista de atores está vazia no momento.' : 'Nenhum ator corresponde à busca.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {filteredActors.slice(0,visible).map((actor) => (
              <div
                key={actor.id}
                className="group relative flex flex-col rounded-xl overflow-hidden bg-zinc-900/60 border border-zinc-800/80 hover:border-zinc-700 transition-all"
              >
                <Link to={`/atores/${actor.id}`} className="aspect-[2/3] w-full overflow-hidden bg-zinc-950">
                  <CatalogImage person
                    src={
                      actor.profile_path
                        ? `https://image.tmdb.org/t/p/w185${actor.profile_path}`
                        : ''
                    }
                    alt={actor.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                </Link>
                <div className="p-3 flex items-center justify-between">
                  <Link to={`/atores/${actor.id}`} className="font-semibold text-xs text-zinc-200 hover:text-indigo-300 truncate">
                    {actor.name}
                  </Link>
                  <button
                    onClick={() => handleRemoveActorItem(actor.id)}
                    className="text-zinc-500 hover:text-red-400 p-1 transition-colors cursor-pointer"
                    title="Remover ator da lista"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {(isActorList ? filteredActors.length : filteredMedia.length)>visible &&
          <LoadMore load={()=>setVisible(n=>n+24)} label="Ver mais itens"/>}
      </div>
    </div>
  );
};
