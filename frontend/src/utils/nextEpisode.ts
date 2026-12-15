export function nextEpisode(
  episodes: { episode_number: number; air_date?: string | null }[],
  seen: Set<number>,
  released: (date?: string | null) => boolean,
) {
  return episodes.find(ep => !seen.has(ep.episode_number) && released(ep.air_date))?.episode_number;
}
