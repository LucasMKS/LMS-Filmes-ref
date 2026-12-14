import React, { useState, useEffect } from 'react';
import {
  X,
  Star,
  MessageSquare,
  RotateCcw,
  Trash2,
  Film,
  Tv,
  Layers,
  Sparkles,
  Minus,
  Plus,
} from 'lucide-react';
import { ratingApi } from '../services/api';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { useWatchlistStore } from '../store/useWatchlistStore';
import { RatedSeason } from '../types';
import { toast } from 'sonner';
import {
  RatingQuestionnaire,
  QuestionnaireAnswers,
  CriterionAnswer,
  getScoreVerdict,
} from './RatingQuestionnaire';

interface RatingModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaId: number;
  mediaType: 'movie' | 'serie' | 'season';
  mediaTitle: string;
  seasonNumber?: number;
  posterPath?: string | null;
  genres?: string[];
  seasonRatings?: RatedSeason[];
  initialRating?: number;
  initialComment?: string;
  initialRewatchCount?: number;
  onSuccess?: () => void;
}

const SUMMARY_PREFIX = 'Avaliação por critérios:';

const mergeSummaryIntoComment = (currentComment: string, summary: string): string => {
  const trimmed = currentComment.trim();
  if (!trimmed) return summary;

  // Substitui um resumo anterior caso o usuário refaça o questionário
  const lines = trimmed.split('\n');
  const existingIndex = lines.findIndex((line) => line.trim().startsWith(SUMMARY_PREFIX));
  if (existingIndex !== -1) {
    lines[existingIndex] = summary;
    return lines.join('\n');
  }

  return `${trimmed}\n\n${summary}`;
};

export const RatingModal: React.FC<RatingModalProps> = ({
  isOpen,
  onClose,
  mediaId,
  mediaType,
  mediaTitle,
  seasonNumber,
  posterPath,
  genres,
  seasonRatings,
  initialRating = 0,
  initialComment = '',
  initialRewatchCount = 0,
  onSuccess,
}) => {
  const [rating, setRating] = useState(initialRating);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState(initialComment);
  const [rewatchCount, setRewatchCount] = useState(initialRewatchCount);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Estado do questionário opcional
  const [showQuestionnaire, setShowQuestionnaire] = useState(false);
  const [questionnaireAnswers, setQuestionnaireAnswers] = useState<QuestionnaireAnswers>({});
  const [includeSummaryInComment, setIncludeSummaryInComment] = useState(false);
  const [appliedFromQuestionnaire, setAppliedFromQuestionnaire] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRating(initialRating);
      setComment(initialComment);
      setRewatchCount(initialRewatchCount);
      setShowQuestionnaire(false);
      setQuestionnaireAnswers({});
      setIncludeSummaryInComment(false);
      setAppliedFromQuestionnaire(false);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, initialRating, initialComment, initialRewatchCount]);

  // Suporte à tecla Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showQuestionnaire) {
          setShowQuestionnaire(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showQuestionnaire, onClose]);

  if (!isOpen) return null;

  const handleManualRatingChange = (newRating: number) => {
    setRating(newRating);
    setAppliedFromQuestionnaire(false);
  };

  const handleChangeAnswer = (criterionId: string, value: CriterionAnswer) => {
    setQuestionnaireAnswers((prev) => ({
      ...prev,
      [criterionId]: value,
    }));
  };

  const handleApplyQuestionnaire = (roundedScore: number, summaryText: string | null) => {
    setRating(roundedScore);
    setAppliedFromQuestionnaire(true);
    if (summaryText) {
      setComment((prev) => mergeSummaryIntoComment(prev, summaryText));
    }
    setShowQuestionnaire(false);
    toast.success(`Nota ${roundedScore.toFixed(1)} aplicada! Revise e salve quando quiser.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating <= 0) {
      toast.error('Selecione uma nota válida maior que zero');
      return;
    }

    setSubmitting(true);
    try {
      if (mediaType === 'season' && seasonNumber != null) {
        await ratingApi.rateSeason({
          serieId: mediaId,
          seasonNumber,
          rating,
          comment: comment.trim() || undefined,
        });
      } else if (mediaType === 'movie') {
        await ratingApi.rateMovie({
          movieId: mediaId,
          rating,
          title: mediaTitle,
          poster_path: posterPath || undefined,
          comment: comment.trim() || undefined,
          rewatchCount,
        });
        useUserRatingsStore.getState().setMovieRating(mediaId, {
          rating,
          comment: comment.trim() || undefined,
          rewatchCount,
        });
        // Remove automaticamente da Watchlist ao avaliar ou reavaliar
        useWatchlistStore.getState().removeMovieWatchlist(mediaId);
      } else {
        await ratingApi.rateSerie({
          serieId: mediaId,
          rating,
          title: mediaTitle,
          poster_path: posterPath || undefined,
          comment: comment.trim() || undefined,
          rewatchCount,
        });
        useUserRatingsStore.getState().setSerieRating(mediaId, {
          rating,
          comment: comment.trim() || undefined,
          rewatchCount,
        });
        // Mantém a série acompanhada no LifeOS com status COMPLETED (sem removê-la)
        useWatchlistStore.getState().markSerieCompleted(mediaId);
      }
      toast.success('Avaliação salva com sucesso!');
      onSuccess?.();
      onClose();
    } catch {
      toast.error('Erro ao salvar avaliação');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Tem certeza de que deseja remover sua avaliação?')) return;

    setDeleting(true);
    try {
      if (mediaType === 'season' && seasonNumber != null) {
        await ratingApi.deleteSeasonRating(mediaId, seasonNumber);
      } else if (mediaType === 'movie') {
        await ratingApi.deleteMovieRating(mediaId);
        useUserRatingsStore.getState().removeMovieRating(mediaId);
      } else {
        await ratingApi.deleteSerieRating(mediaId);
        useUserRatingsStore.getState().removeSerieRating(mediaId);
      }
      toast.info('Avaliação removida');
      onSuccess?.();
      onClose();
    } catch {
      toast.error('Erro ao remover avaliação');
    } finally {
      setDeleting(false);
    }
  };

  const displayRating = hoverRating !== null ? hoverRating : rating;
  const verdict = getScoreVerdict(displayRating);
  const posterUrl = posterPath ? `https://image.tmdb.org/t/p/w185${posterPath}` : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-full ${
          showQuestionnaire ? 'max-w-2xl' : 'max-w-xl'
        } bg-zinc-950 border border-white/[0.08] rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.8)] max-h-[92dvh] flex flex-col overflow-hidden transition-[max-width] duration-200`}
      >
        {/* Cinematic Header */}
        <div className="relative px-5 sm:px-6 pt-5 pb-4 border-b border-white/[0.07] overflow-hidden shrink-0">
          {/* Ambient Blurred Backdrop from Poster */}
          {posterUrl && (
            <div
              className="absolute inset-0 bg-cover bg-center scale-125 blur-2xl opacity-20 pointer-events-none"
              style={{ backgroundImage: `url(${posterUrl})` }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/40 via-zinc-950/80 to-zinc-950 pointer-events-none" />

          <div className="relative flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {/* Poster Thumbnail */}
              <div className="w-11 h-16 sm:w-12 sm:h-[72px] rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shadow-lg shrink-0 flex items-center justify-center">
                {posterUrl ? (
                  <img
                    src={posterUrl}
                    alt={mediaTitle}
                    className="w-full h-full object-cover"
                  />
                ) : mediaType === 'movie' ? (
                  <Film className="w-5 h-5 text-zinc-600" />
                ) : (
                  <Tv className="w-5 h-5 text-zinc-600" />
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                    {mediaType === 'movie' ? (
                      <>
                        <Film className="w-3 h-3" /> Filme
                      </>
                    ) : mediaType === 'season' ? (
                      <>
                        <Layers className="w-3 h-3" /> Temporada {seasonNumber}
                      </>
                    ) : (
                      <>
                        <Tv className="w-3 h-3" /> Série
                      </>
                    )}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-400">
                    {showQuestionnaire
                      ? 'Questionário de Critérios'
                      : initialRating > 0
                        ? 'Editando avaliação'
                        : 'Nova avaliação'}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-2">
                  {mediaTitle}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0 self-start cursor-pointer"
              aria-label="Fechar modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Questionnaire View OR Main Rating Form */}
        {showQuestionnaire ? (
          <RatingQuestionnaire
            mediaType={mediaType === 'movie' ? 'movie' : 'serie'}
            genres={genres}
            answers={questionnaireAnswers}
            onChangeAnswer={handleChangeAnswer}
            includeSummaryInComment={includeSummaryInComment}
            onToggleIncludeSummary={setIncludeSummaryInComment}
            onApply={handleApplyQuestionnaire}
            onBack={() => setShowQuestionnaire(false)}
            onReset={() => setQuestionnaireAnswers({})}
          />
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {/* Season Average Banner (when rating a series with rated seasons) */}
              {mediaType === 'serie' && seasonRatings && seasonRatings.length > 0 && (() => {
                const avgRaw =
                  seasonRatings.reduce((acc, s) => acc + Number(s.rating || 0), 0) /
                  seasonRatings.length;
                const avgRounded = Math.min(10, Math.max(0.5, Math.round(avgRaw * 2) / 2));
                return (
                  <div className="rounded-2xl bg-indigo-500/[0.08] border border-indigo-500/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-indigo-200 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-indigo-400" />
                          Média das temporadas:
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/25 text-xs font-extrabold text-amber-300 tabular-nums">
                          ★ {avgRaw.toFixed(1)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        {seasonRatings.map((sr) => (
                          <span
                            key={sr.seasonNumber}
                            className="px-2 py-0.5 rounded-md bg-zinc-950/70 border border-white/[0.06] text-[10px] font-medium text-zinc-400 tabular-nums"
                          >
                            T{sr.seasonNumber}: <strong className="text-zinc-200">{Number(sr.rating).toFixed(1)}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleManualRatingChange(avgRounded)}
                      className="self-start sm:self-center shrink-0 px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-xs font-semibold text-indigo-200 transition-colors cursor-pointer"
                    >
                      Usar média ({avgRounded.toFixed(1)})
                    </button>
                  </div>
                );
              })()}

              {/* Rating Stage Card */}
              <div className="rounded-2xl bg-gradient-to-b from-zinc-900/75 to-zinc-900/35 border border-white/[0.07] p-4 sm:p-5 space-y-4">
                {/* Score Display + Steppers */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex items-baseline gap-1 px-3.5 py-2 rounded-2xl bg-amber-500/10 border border-amber-500/20 shadow-inner">
                      <span className="text-3xl sm:text-4xl font-black text-amber-400 tabular-nums leading-none">
                        {displayRating > 0 ? displayRating.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-bold text-zinc-500">/10</span>
                    </div>

                    <div className="flex flex-col items-start gap-1 min-w-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors ${verdict.badgeClass}`}
                      >
                        {verdict.label}
                      </span>
                      {appliedFromQuestionnaire && hoverRating === null && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-indigo-300/90 font-medium">
                          <Sparkles className="w-3 h-3 text-indigo-400" />
                          Calculada pelo questionário
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Fine-tuning -0.5 / +0.5 Steppers */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleManualRatingChange(
                          Math.max(0.5, Number((rating - 0.5).toFixed(1))),
                        )
                      }
                      className="h-9 px-2.5 rounded-xl bg-zinc-950/80 border border-white/[0.08] hover:border-indigo-500/40 hover:bg-zinc-900 text-xs text-zinc-300 font-bold transition-all cursor-pointer active:scale-95"
                      title="Diminuir meia estrela (-0.5)"
                    >
                      -0.5
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleManualRatingChange(
                          Math.min(10, Number((rating + 0.5).toFixed(1))),
                        )
                      }
                      className="h-9 px-2.5 rounded-xl bg-zinc-950/80 border border-white/[0.08] hover:border-indigo-500/40 hover:bg-zinc-900 text-xs text-zinc-300 font-bold transition-all cursor-pointer active:scale-95"
                      title="Aumentar meia estrela (+0.5)"
                    >
                      +0.5
                    </button>
                  </div>
                </div>

                {/* Interactive 10-Star Bar (Full and Half Stars) */}
                <div className="flex justify-center">
                  <div className="flex items-center justify-between sm:justify-center gap-0.5 sm:gap-1.5 px-2.5 sm:px-4 py-2.5 rounded-2xl bg-zinc-950/70 border border-white/[0.05] w-full sm:w-auto overflow-x-auto">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((starVal) => {
                      const isFull = displayRating >= starVal;
                      const isHalf = !isFull && displayRating >= starVal - 0.5;

                      return (
                        <div
                          key={starVal}
                          className="relative w-6 h-6 min-[380px]:w-7 min-[380px]:h-7 sm:w-8 sm:h-8 flex items-center justify-center shrink-0 transition-transform hover:scale-110"
                        >
                          {/* Background Empty Star */}
                          <Star className="w-6 h-6 sm:w-7 sm:h-7 text-zinc-800 pointer-events-none transition-colors" />

                          {/* Foreground Filled Star */}
                          {(isFull || isHalf) && (
                            <div
                              className="absolute inset-0 overflow-hidden pointer-events-none flex items-center"
                              style={{ width: isFull ? '100%' : '50%' }}
                            >
                              <Star className="w-6 h-6 sm:w-7 sm:h-7 text-amber-400 fill-amber-400 shrink-0 drop-shadow-[0_0_8px_rgba(251,191,36,0.35)]" />
                            </div>
                          )}

                          {/* Left Half Click Zone (-0.5) */}
                          <button
                            type="button"
                            onClick={() => handleManualRatingChange(starVal - 0.5)}
                            onMouseEnter={() => setHoverRating(starVal - 0.5)}
                            onMouseLeave={() => setHoverRating(null)}
                            className="absolute inset-y-0 left-0 w-1/2 z-10 cursor-pointer"
                            title={`Nota ${starVal - 0.5}`}
                          />

                          {/* Right Half Click Zone (full starVal) */}
                          <button
                            type="button"
                            onClick={() => handleManualRatingChange(starVal)}
                            onMouseEnter={() => setHoverRating(starVal)}
                            onMouseLeave={() => setHoverRating(null)}
                            className="absolute inset-y-0 right-0 w-1/2 z-10 cursor-pointer"
                            title={`Nota ${starVal}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Discreet Optional Questionnaire Trigger */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05]">
                  <span className="text-[11px] text-zinc-500">
                    Em dúvida sobre qual nota dar?
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuestionnaire(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-indigo-300/90 hover:text-indigo-200 bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/20 hover:border-indigo-500/35 transition-all cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    {appliedFromQuestionnaire
                      ? 'Editar questionário'
                      : 'Calcular por critérios'}
                  </button>
                </div>
              </div>

              {/* Comment / Review */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                    <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
                    Resenha / Comentário
                    <span className="text-zinc-500 font-normal">(Opcional)</span>
                  </label>
                  {comment.length > 0 && (
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {comment.length} caracteres
                    </span>
                  )}
                </div>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="O que mais gostou ou não gostou nessa produção?"
                  rows={4}
                  className="w-full bg-zinc-900/60 border border-white/[0.08] hover:border-white/[0.12] rounded-2xl p-3.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/15 resize-none transition-all leading-relaxed"
                />
              </div>

              {/* Rewatch Counter (only for movies & full series) */}
              {mediaType !== 'season' && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 bg-zinc-900/50 border border-white/[0.06] rounded-2xl">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                    <RotateCcw className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-200 leading-tight">
                      Reassistido
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {rewatchCount === 0
                        ? 'Primeira vez assistindo'
                        : rewatchCount === 1
                          ? 'Reassistido 1 vez além da original'
                          : `Reassistido ${rewatchCount} vezes além da original`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 bg-zinc-950/80 p-1 rounded-xl border border-white/[0.06] shrink-0">
                  <button
                    type="button"
                    onClick={() => setRewatchCount(Math.max(0, rewatchCount - 1))}
                    disabled={rewatchCount === 0}
                    className="w-7 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                    aria-label="Diminuir contagem de reassistidas"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center font-bold text-sm text-zinc-100 tabular-nums">
                    {rewatchCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRewatchCount(rewatchCount + 1)}
                    className="w-7 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Aumentar contagem de reassistidas"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              )}
            </div>

            {/* Sticky Footer Actions */}
            <div className="px-5 sm:px-6 py-4 border-t border-white/[0.07] bg-zinc-950/95 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
              {initialRating > 0 ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 rounded-xl transition-all cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{deleting ? 'Excluindo...' : 'Excluir'}</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-zinc-400 hover:text-white hover:bg-white/[0.05] rounded-xl transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || rating <= 0}
                  className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-45 disabled:hover:bg-indigo-600 transition-all shadow-lg shadow-indigo-600/25 cursor-pointer disabled:cursor-not-allowed"
                >
                  {submitting ? 'Salvando...' : 'Salvar Avaliação'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
