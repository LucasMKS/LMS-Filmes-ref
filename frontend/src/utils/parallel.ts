/** Distribui trabalho em poucos slots e preserva a ordem, sem iniciar tudo de uma vez. */
export async function mapLimited<T, U>(items: readonly T[], limit: number, run: (item:T) => Promise<U>, signal?:AbortSignal) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Limite inválido');
  let next = 0;
  const results: U[] = [];
  async function worker() {
    while (next < items.length && !signal?.aborted) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  }
  await Promise.all(Array.from({length: Math.min(items.length,limit)},worker));
  return results;
}
