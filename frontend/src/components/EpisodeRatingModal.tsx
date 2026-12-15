import { Stars } from './Stars';
import { Modal } from './Modal';
import React, { useState, useEffect } from 'react';
import { X, Star, MessageSquare, Trash2, AlertCircle } from 'lucide-react';
import { ratingApi } from '../services/api';
import { toast } from 'sonner';

import { isMediaReleased as isEpisodeReleased } from '../utils/mediaFilters';

interface EpisodeRatingModalProps {
  isOpen: boolean;
  onClose: () => void;
  serieId: number | string;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle?: string;
  serieTitle?: string;
  airDate?: string | null;
  initialRating?: number;
  initialComment?: string;
  onSuccess?: () => void;
}

export const EpisodeRatingModal: React.FC<EpisodeRatingModalProps> = ({
  isOpen,
  onClose,
  serieId,
  seasonNumber,
  episodeNumber,
  episodeTitle = '',
  serieTitle = '',
  airDate,
  initialRating = 0,
  initialComment = '',
  onSuccess,
}) => {
  const [rating, setRating] = useState(initialRating);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState(initialComment);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isReleased = airDate ? isEpisodeReleased(airDate) : true;
  const isBlocked = !isReleased && initialRating <= 0;

  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setRating(initialRating);
      setComment(initialComment);
      setError('');
    }
  }, [isOpen, initialRating, initialComment]);

  const busy = submitting || deleting;
  const close = () => { if (!busy) onClose(); };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (isBlocked) {
      setError('Este episódio ainda não foi lançado. Não é possível avaliá-lo.');
      return;
    }
    if (rating <= 0) {
      setError('Selecione uma nota válida');
      return;
    }

    setSubmitting(true);
    try {
      await ratingApi.rateEpisode({
        serieId: Number(serieId),
        seasonNumber,
        episodeNumber,
        rating,
        comment: comment.trim() || undefined,
      });
      toast.success(`Episódio ${seasonNumber}x${episodeNumber} avaliado!`);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError('Erro ao avaliar episódio');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (busy) return;
    setError('');
    if (!window.confirm(`Tem certeza de que deseja remover a avaliação do episódio T${seasonNumber} E${episodeNumber}?`)) return;

    setDeleting(true);
    try {
      await ratingApi.deleteEpisodeRating(serieId, seasonNumber, episodeNumber);
      toast.info('Avaliação do episódio removida');
      onSuccess?.();
      onClose();
    } catch {
      setError('Erro ao remover avaliação do episódio');
    } finally {
      setDeleting(false);
    }
  };

  const displayRating = hoverRating !== null ? hoverRating : rating;

  return (
    <Modal title="Avaliar episódio" className="lm-episode-rating" close={close}>
      <div className="relative w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">
                Avaliar T{seasonNumber} E{episodeNumber}
              </h3>
              {serieTitle && (
                <span className="text-xs text-indigo-400 font-semibold truncate max-w-[180px]">
                  · {serieTitle}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 truncate max-w-xs">{episodeTitle || `Episódio ${episodeNumber}`}</p>
          </div>
          <button
            aria-label="Fechar avaliação" onClick={close} disabled={busy}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p className="lm-modal-error" role="alert">{error}</p>}
        <form onSubmit={handleSubmit} className="space-y-4 pt-3 sm:pt-4">
          {isBlocked && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                Este episódio ainda não foi lançado{airDate ? ` (estreia prevista para ${new Date(airDate + 'T00:00:00').toLocaleDateString('pt-BR')})` : ''}.
                Avaliações ficam liberadas após o lançamento.
              </span>
            </div>
          )}

          <div className="flex flex-col items-center justify-center gap-3">
              <Stars value={rating} display={displayRating} preview={setHoverRating} choose={setRating}/>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRating((prev) => Math.max(0.5, Number((prev - 0.5).toFixed(1))))}
                className="px-2 py-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 font-bold hover:bg-zinc-800 hover:border-indigo-500/40 cursor-pointer"
              >
                -0.5
              </button>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <span className="text-2xl font-black text-amber-400">
                  {displayRating > 0 ? displayRating.toFixed(1) : '-'}
                </span>
                <span className="text-xs text-zinc-500">/ 10</span>
              </div>
              <button
                type="button"
                onClick={() => setRating((prev) => Math.min(10, Number((prev + 0.5).toFixed(1))))}
                className="px-2 py-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 font-bold hover:bg-zinc-800 hover:border-indigo-500/40 cursor-pointer"
              >
                +0.5
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
              <MessageSquare className="w-3 h-3 text-indigo-400" />
              Comentário (Opcional)
            </label>
            <textarea aria-label="Comentário sobre o episódio"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Comentário sobre este episódio..."
              rows={2}
              className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl p-2.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500/80 focus:ring-1 focus:ring-indigo-500/20 resize-none"
            />
          </div>

          <div className="lm-modal-actions flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 mt-4">
            <div>
              {initialRating > 0 && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting || submitting}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                  title="Remover avaliação deste episódio"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deleting ? 'Removendo...' : 'Remover'}</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={close} disabled={busy}
                className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || deleting || rating <= 0 || isBlocked}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-all shadow-md shadow-indigo-600/20 cursor-pointer disabled:cursor-not-allowed"
              >
                {submitting ? 'Salvando...' : 'Salvar Nota'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};
