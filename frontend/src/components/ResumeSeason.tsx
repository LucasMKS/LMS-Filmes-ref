import { useProfile } from '../hooks/useProfile';
import { preferences } from '../utils/storage';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '../store/useAuthStore';
import { serieApi, watchedEpisodeApi } from '../services/api';
import { isMediaReleased as isEpisodeReleased } from '../utils/mediaFilters';
import { nextEpisode } from '../utils/nextEpisode';

function readSeason(key: string): number[] {
  try {
    const value = JSON.parse(preferences.getItem(key) ?? 'null');
    if (Array.isArray(value) && value.length === 2 && value.every(n => Number.isSafeInteger(n) && n > 0)) return value;
  } catch { /* Sem sessão recente. */ }
  return [];
}

export function ResumeSeason() {
  const user = useAuthStore(s => s.user);
  if (!user) return null;
  const [id, season] = readSeason('lms:resume:' + user.id);
  if (!id) return null;
  return <SeasonCard key={[user.id, id, season].join('-')} owner={user.id} id={id} season={season} />;
}

function SeasonCard({ owner, id, season }: { owner: string | number; id: number; season: number }) {
  const {allows}=useProfile();
  const [undo, setUndo] = useState<number>();
  const [pending, setPending] = useState(false);
  const query = useQuery({
    queryKey: ['resume', owner, id, season],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      const [series, details, history] = await Promise.all([
        serieApi.getDetails(id), serieApi.getSeasonDetails(id, season), watchedEpisodeApi.getWatchedEpisodes(id),
      ]);
      const episodes = details.data.episodes ?? [];
      const seen = new Set(history.data.filter(e => e.seasonNumber === season).map(e => e.episodeNumber));
      return {
        genres:series.data.genres,
        title: series.data.name,
        count: episodes.filter(e => seen.has(e.episode_number)).length,
        total: episodes.length,
        next: nextEpisode(episodes, seen, isEpisodeReleased),
      };
    },
  });
  if (!query.data || query.isError || !allows(query.data)) return null;
  const { title, count, total, next } = query.data;
  if (!total) return null;
  async function change(episode: number, remove: boolean) {
    if (pending) return;
    setPending(true);
    try {
      if (remove) await watchedEpisodeApi.unmarkWatched(id, season, episode);
      else await watchedEpisodeApi.markWatched({ serieId: id, seasonNumber: season, episodeNumber: episode });
      setUndo(remove ? undefined : episode);
      const result = await query.refetch();
      if (result.isError) toast.warning('Progresso salvo. Recarregue para atualizar a fila.');
    } catch {
      toast.error('Não foi possível alterar seu progresso.');
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-label="Última temporada aberta" className="lm-resume">
      <div className="rounded-2xl border border-white/10 bg-[#191c24] p-5 flex flex-wrap items-center gap-5">
        <div className="grow min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Última temporada aberta</p>
          <Link className="block text-xl font-bold text-white hover:underline mt-1 break-words" to={`/series/${id}/season/${season}`}>{title} · T{season}</Link>
          <p aria-live="polite" className="text-sm text-zinc-300 my-2">{count} de {total} vistos · {next ? 'Próximo episódio ' + next : count === total ? 'Temporada concluída' : 'Aguardando lançamento'}</p>
          <progress className="block w-full max-w-sm h-1.5 accent-amber-400" aria-label="Progresso na temporada" max={total} value={count} />
        </div>
        <div className="flex flex-wrap gap-2">
          {next && <button disabled={pending || query.isFetching} className="inline-flex items-center gap-2 bg-[#ffbe54] hover:bg-amber-300 rounded-xl text-sm font-bold text-zinc-950 px-4 min-h-11 disabled:opacity-50" onClick={() => change(next, false)}><Check size={16}/>Marcar E{next} como visto</button>}
          {undo && <button disabled={pending || query.isFetching} className="inline-flex items-center gap-2 text-sm px-3 min-h-11 text-zinc-200" onClick={() => change(undo, true)}><Undo2 size={16}/>Desfazer E{undo}</button>}
        </div>
      </div>
    </section>
  );
}
