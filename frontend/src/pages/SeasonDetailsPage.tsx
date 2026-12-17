import { Poster, SummaryText } from '../components/DetailIntro';
import { RatingModal, EpisodeRatingModal } from '../components/DeferredDialogs';
import { mapLimited } from '../utils/parallel';
import { preferences } from '../utils/storage';
import { calendarDate } from '../utils/calendar';
import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { serieApi, watchedEpisodeApi, ratingApi } from '../services/api';
import { SeasonDetail, EpisodeRatingResponse, RatedSeason, TmdbEpisode } from '../types';
import { isMediaReleased as isEpisodeReleased } from '../utils/mediaFilters';
import { useAuthStore } from '../store/useAuthStore';
import { 
  ArrowLeft, 
  CheckCircle2, 
  Circle, 
  Star, 
  Calendar, 
  Clock, 
  CheckCheck 
} from 'lucide-react';
import { toast } from 'sonner';

export const SeasonDetailsPage: React.FC = () => {
  const { id, seasonNumber } = useParams<{ id: string; seasonNumber: string }>();
  const navigate = useNavigate();
  const serieId = Number(id);
  const seasonNum = Number(seasonNumber);
  const { isAuthenticated, user } = useAuthStore();
  const [hideSpoilers, setHideSpoilers] = useState(() => preferences.getItem('lms:spoilers') === 'hide');

  const [season, setSeason] = useState<SeasonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [historyState, setHistoryState] = useState<'loading'|'error'|'ready'>('loading');
  const [watchedMap, setWatchedMap] = useState<Record<number, boolean>>({});
  const [ratingsMap, setRatingsMap] = useState<Record<number, EpisodeRatingResponse>>({});
  const [seasonRating, setSeasonRating] = useState<RatedSeason | null>(null);
  const [isSeasonRatingModalOpen, setIsSeasonRatingModalOpen] = useState(false);

  // Episode Rating Modal
  const [selectedEpisode, setSelectedEpisode] = useState<{
    number: number;
    title: string;
    airDate?: string | null;
    rating?: number;
    comment?: string;
  } | null>(null);

  useEffect(() => {
    if (serieId && !isNaN(seasonNum)) {
      loadSeason();
      if (isAuthenticated) {
        loadUserData();
      }
    }
  }, [serieId, seasonNum, isAuthenticated]);

  const loadSeason = async () => {
    setLoading(true);
    try {
      const res = await serieApi.getSeasonDetails(serieId, seasonNum);
      setSeason(res.data);
      if (user && seasonNum > 0) {
        try {
          preferences.setItem('lms:resume:' + user.id, JSON.stringify([serieId, seasonNum]));
        } catch { /* A leitura da temporada funciona mesmo sem persistência. */ }
      }
    } catch (err) {
      toast.error('Erro ao carregar detalhes da temporada');
    } finally {
      setLoading(false);
    }
  };

  const loadUserData = async () => {
    try {
      const [watchedRes, ratingsRes, seasonRateRes] = await Promise.allSettled([
        watchedEpisodeApi.getWatchedEpisodes(serieId),
        ratingApi.getSeasonEpisodeRatings(serieId, seasonNum),
        ratingApi.getSeasonRating(serieId, seasonNum),
      ]);

      if (watchedRes.status === 'fulfilled') {
        setHistoryState('ready');
        const map: Record<number, boolean> = {};
        watchedRes.value.data
          .filter((item) => item.seasonNumber === seasonNum)
          .forEach((item) => {
            map[item.episodeNumber] = true;
          });
        setWatchedMap(map);
      } else {
        setHistoryState('error');
      }

      if (ratingsRes.status === 'fulfilled') {
        const rMap: Record<number, EpisodeRatingResponse> = {};
        ratingsRes.value.data.forEach((r) => {
          rMap[r.episodeNumber] = r;
        });
        setRatingsMap(rMap);
      }

      if (seasonRateRes.status === 'fulfilled' && seasonRateRes.value.data) {
        setSeasonRating(seasonRateRes.value.data);
      } else {
        setSeasonRating(null);
      }
    } catch (err) {
      setHistoryState('error');
    }
  };

  const handleToggleWatched = async (episodeNumber: number, airDate?: string | null) => {
    if (!isAuthenticated) {
      toast.error('Faça login para marcar episódios como assistidos');
      return;
    }

    if (saving || historyState !== 'ready') return;
    const isWatched = !!watchedMap[episodeNumber];

    if (!isWatched && !isEpisodeReleased(airDate)) {
      toast.warning('Este episódio ainda não foi lançado. Não é possível marcá-lo como assistido.');
      return;
    }

    setSaving(true);
    try {
      if (isWatched) {
        await watchedEpisodeApi.unmarkWatched(serieId, seasonNum, episodeNumber);
        setWatchedMap((prev) => ({ ...prev, [episodeNumber]: false }));
        toast.info(`Episódio ${episodeNumber} desmarcado`);
      } else {
        await watchedEpisodeApi.markWatched({
          serieId,
          seasonNumber: seasonNum,
          episodeNumber,
        });
        setWatchedMap((prev) => ({ ...prev, [episodeNumber]: true }));
        toast.success(`Episódio ${episodeNumber} assistido!`);
      }
    } catch (err) {
      toast.error('Erro ao atualizar status do episódio');
    } finally { setSaving(false); }
  };

  const handleOpenRatingModal = (ep: TmdbEpisode) => {
    if (!isAuthenticated) {
      toast.error('Faça login para avaliar episódios');
      return;
    }

    const ratingObj = ratingsMap[ep.episode_number];
    const isReleased = isEpisodeReleased(ep.air_date);

    if (!isReleased && !ratingObj) {
      toast.warning('Este episódio ainda não foi lançado. Não é possível avaliá-lo.');
      return;
    }

    setSelectedEpisode({
      number: ep.episode_number,
      title: hideSpoilers && !watchedMap[ep.episode_number] ? 'Episódio ' + ep.episode_number : ep.name,
      airDate: ep.air_date,
      rating: ratingObj?.rating,
      comment: ratingObj?.comment,
    });
  };

  const pendingEpisodes = season?.episodes?.filter(ep =>
    !watchedMap[ep.episode_number] && isEpisodeReleased(ep.air_date)
  ) || [];

  const handleMarkAllSeason = async () => {
    if (!isAuthenticated || !pendingEpisodes.length || saving || historyState !== 'ready') return;
    setSaving(true);
    try {
      const marked:Record<number,boolean> = {};
      await mapLimited(pendingEpisodes,3,async ep => {
        try {
          await watchedEpisodeApi.markWatched({serieId, seasonNumber:seasonNum, episodeNumber:ep.episode_number});
          marked[ep.episode_number] = true;
        } catch { /* As marcações válidas são preservadas em caso de falha parcial. */ }
      });
      setWatchedMap(previous => ({...previous,...marked}));
      const failed = pendingEpisodes.length - Object.keys(marked).length;
      if (failed) toast.warning('Não foi possível marcar ' + failed + ' episódio(s). Tente novamente.');
      else toast.success('Todos os episódios lançados estão marcados como assistidos.');
    } finally { setSaving(false); }
  };

  const {hash} = useLocation();
  useEffect(() => {
    if (loading || !season || !/^#episodio-\d+$/.test(hash)) return;
    const target = document.getElementById(hash.slice(1));
    if (target) {
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
    }
  }, [loading,season,hash]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!season) {
    return (
      <div className="min-h-screen max-w-7xl mx-auto px-4 py-20 text-center">
        <h2 className="text-2xl font-bold text-white">Temporada não encontrada</h2>
        <Link to={`/series/${serieId}`} className="text-indigo-400 hover:text-indigo-300 hover:underline mt-4 inline-block">
          Voltar para a série
        </Link>
      </div>
    );
  }

  const total = season.episodes?.length || 0;
  const seen = season.episodes?.filter(ep => watchedMap[ep.episode_number]).length || 0;
  return (
    <div className="lm-season">
      <div className="lm-wrap">
        {/* Navigation & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <button
            type="button"
            onClick={() => {
              if (window.history.state?.idx > 0) {
                navigate(-1);
              } else {
                navigate(`/series/${serieId}`);
              }
            }}
            className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>

          {isAuthenticated && (
            <button
              disabled={saving || !pendingEpisodes.length || historyState !== 'ready'}
              className="lm-mark"
              onClick={handleMarkAllSeason}
            >
              <CheckCheck className="w-4 h-4" />
              {saving ? 'Salvando…' : historyState !== 'ready' ? 'Marcar lançados como vistos' :
                pendingEpisodes.length ? 'Marcar lançados como vistos (' + pendingEpisodes.length + ')' : 'Nenhum episódio lançado pendente'}
            </button>
          )}
        </div>

        {isAuthenticated && historyState === 'error' && <div className="lm-history-error" role="alert">
          Não foi possível carregar seu progresso.
          <button onClick={() => {setHistoryState('loading'); void loadUserData();}}>Tentar novamente</button>
        </div>}
        {/* Season Header Banner */}
        <div className="lm-season-head">
          {season.poster_path && <Poster key={season.poster_path} path={season.poster_path}/>}
          <div className="flex-1 w-full min-w-0 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black text-white">{season.name}</h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {total} {total===1?'episódio':'episódios'} •{' '}
                  {season.air_date ? calendarDate(season.air_date) : 'Ano N/A'}
                </p>
              </div>

              {isAuthenticated && (
                <button
                  type="button"
                  data-rate
                  onClick={() => setIsSeasonRatingModalOpen(true)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer shrink-0 self-start sm:self-center ${
                    seasonRating
                      ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20'
                  }`}
                >
                  <Star className={`w-4 h-4 ${seasonRating ? 'fill-amber-400 text-amber-400' : 'fill-white/80 text-white/80'}`} />
                  {seasonRating
                    ? `Nota da Temporada: ${Number(seasonRating.rating).toFixed(1)}/10`
                    : 'Avaliar Temporada'}
                </button>
              )}
            </div>

            {isAuthenticated && historyState==='ready' && total>0 &&
              <label className="lm-season-progress">{seen} de {total} vistos
                <progress value={seen} max={total}/>
              </label>}
            {seasonRating?.comment && (
              <p className="text-xs text-zinc-300 italic bg-zinc-950/60 border border-zinc-800/80 rounded-xl px-3 py-2">
                "{seasonRating.comment}"
              </p>
            )}

            <SummaryText compact key={season.name+hideSpoilers} text={hideSpoilers ? 'Sinopse oculta para evitar spoilers.' : season.overview || 'Nenhuma descrição disponível para esta temporada.'}/>
          </div>
        </div>

        {/* Episodes List */}
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3 items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-white">Episódios</h2>
            <label className="inline-flex gap-2 min-h-11 items-center text-sm text-indigo-200">
              <input type="checkbox" checked={hideSpoilers} onChange={e => {
                setHideSpoilers(e.target.checked);
                preferences.setItem('lms:spoilers', e.target.checked ? 'hide' : 'show');
              }}/> Ocultar spoilers
            </label>
          </div>

          {season.episodes?.map((ep) => {
            const isWatched = !!watchedMap[ep.episode_number];
            const hidden = hideSpoilers && !isWatched;
            const ratingObj = ratingsMap[ep.episode_number];
            const isReleased = isEpisodeReleased(ep.air_date);

            return (
              <div
                key={ep.episode_number}
                id={'episodio-'+ep.episode_number} tabIndex={-1}
                className={`lm-episode flex flex-col sm:flex-row gap-4 p-4 rounded-xl border transition-all ${
                  isWatched
                    ? 'bg-zinc-900/40 border-indigo-500/25'
                    : 'bg-zinc-900/70 border-zinc-800/80 hover:border-zinc-700'
                }`}
              >
                {!hidden && ep.still_path && (
                  <div className="lm-still">
                    <img loading="lazy" decoding="async" width="300" height="169" alt=""
                      src={'https://image.tmdb.org/t/p/w300'+ep.still_path}
                      onError={e => {e.currentTarget.hidden = true;}}/>
                  </div>
                )}

                {/* Info & Details */}
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-white">
                           {hidden ? 'Episódio ' + ep.episode_number : ep.episode_number + '. ' + ep.name}
                        </h3>
                        {!isReleased && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            Não lançado
                          </span>
                        )}
                      </div>

                      {/* Watched Checkbox Button */}
                      <button
                        aria-pressed={isWatched}
                        aria-label={(isWatched ? 'Desmarcar' : 'Marcar') + ' episódio ' + ep.episode_number + ' como visto'}
                        onClick={() => handleToggleWatched(ep.episode_number, ep.air_date)}
                        disabled={saving || historyState !== 'ready' || (!isReleased && !isWatched)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          isWatched
                            ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500/25 cursor-pointer'
                            : !isReleased
                            ? 'bg-zinc-800/40 text-zinc-600 border border-zinc-800/60 cursor-not-allowed opacity-60'
                            : 'bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700 cursor-pointer'
                        }`}
                        title={
                          isWatched
                            ? 'Marcar como não assistido'
                            : !isReleased
                            ? 'Este episódio ainda não foi lançado'
                            : 'Marcar como assistido'
                        }
                      >
                        {isWatched ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 fill-indigo-500/20 text-indigo-400" />
                            Assistido
                          </>
                        ) : !isReleased ? (
                          <>
                            <Circle className="w-4 h-4" />
                            Não Lançado
                          </>
                        ) : (
                          <>
                            <Circle className="w-4 h-4" />
                            Marcar
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-zinc-400 mt-1 mb-2">
                      {ep.air_date && <span>{calendarDate(ep.air_date)}</span>}
                      {ep.runtime && <span>• {ep.runtime} min</span>}
                      {!hidden && ep.vote_average > 0 && (
                        <span className="flex items-center gap-1 text-amber-400 font-semibold">
                          <Star className="w-3 h-3 fill-amber-400" />
                          {ep.vote_average.toFixed(1)}
                        </span>
                      )}
                    </div>

                      <SummaryText compact key={String(hidden)} text={hidden ? 'Sinopse disponível após assistir.' : ep.overview || 'Sem descrição para este episódio.'}/>
                  </div>

                  {/* Episode Rating Action */}
                  <div className="flex flex-wrap gap-2 items-center justify-between pt-3 mt-2 border-t border-zinc-800/60">
                    {ratingObj ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-amber-400 flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-400" /> Minha Nota: {ratingObj.rating}/10
                        </span>
                        {!hidden && ratingObj.comment && (
                          <span className="text-[11px] text-zinc-400 italic">
                            "{ratingObj.comment}"
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        {!isReleased ? 'Lançamento futuro' : 'Ainda não avaliado'}
                      </span>
                    )}

                    <button
                      onClick={() => handleOpenRatingModal(ep)}
                      disabled={!isReleased && !ratingObj}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors border ${
                        !isReleased && !ratingObj
                          ? 'text-zinc-600 bg-zinc-850/50 border-zinc-800 cursor-not-allowed opacity-50'
                          : 'text-zinc-300 hover:text-indigo-300 bg-zinc-800/80 hover:bg-zinc-800 border-zinc-700/60 cursor-pointer'
                      }`}
                      title={!isReleased && !ratingObj ? 'Episódio ainda não lançado' : undefined}
                    >
                      {ratingObj ? 'Editar Nota' : 'Avaliar Episódio'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Episode Rating Modal */}
      {selectedEpisode && (
        <EpisodeRatingModal
          isOpen={!!selectedEpisode}
          onClose={() => setSelectedEpisode(null)}
          serieId={serieId}
          seasonNumber={seasonNum}
          episodeNumber={selectedEpisode.number}
          episodeTitle={selectedEpisode.title}
          serieTitle={season.name}
          airDate={selectedEpisode.airDate}
          initialRating={selectedEpisode.rating || 0}
          initialComment={selectedEpisode.comment || ''}
          onSuccess={loadUserData}
        />
      )}

      {/* Season Rating Modal */}
      <RatingModal
        isOpen={isSeasonRatingModalOpen}
        onClose={() => setIsSeasonRatingModalOpen(false)}
        mediaId={serieId}
        mediaType="season"
        seasonNumber={seasonNum}
        mediaTitle={season.name}
        posterPath={season.poster_path}
        initialRating={seasonRating?.rating || 0}
        initialComment={seasonRating?.comment || ''}
        onSuccess={loadUserData}
      />
    </div>
  );
};
