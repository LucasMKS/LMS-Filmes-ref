import { useEffect, useEffectEvent } from 'react';
import { CARD_BATCH_SIZE, libraryCards } from '../services/api';

type Cards = Awaited<ReturnType<typeof libraryCards>>;

// Arredonda o trecho visível para aproveitar o lote atual antes de buscar o próximo.
export function cardLimit(visible: number) {
  return Math.ceil(visible / CARD_BATCH_SIZE) * CARD_BATCH_SIZE;
}

export function useCardWindow(
  movieIds: number[], serieIds: number[], enabled: boolean, legacyFallback: boolean,
  apply: (movies: Set<number>, series: Set<number>, cards: Cards) => void,
) {
  // A busca por ator e as mudanças de layout podem renderizar a mesma janela várias vezes.
  const movies = movieIds.join(',');
  const series = serieIds.join(',');
  const receive = useEffectEvent(apply);
  useEffect(() => {
    if (!enabled || (!movies && !series)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const movieKeys = movies ? movies.split(',').map(Number) : [];
    const serieKeys = series ? series.split(',').map(Number) : [];
    const finish = (cards: Cards) => {
      if (!signal.aborted) receive(new Set(movieKeys), new Set(serieKeys), cards);
    };
    void libraryCards(movieKeys, serieKeys, signal, legacyFallback).then(finish, () => {
      finish({moviesBatch:{}, seriesBatch:{}, fallbackMovies:{}, fallbackSeries:{}, partial:true});
    });
    return () => controller.abort();
  }, [movies, series, enabled, legacyFallback]);
  return enabled && !!(movies || series);
}
