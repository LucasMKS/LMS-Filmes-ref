import { useEffect, useState } from 'react';
import { actorApi } from '../services/api';

interface ActorSearchResult {
  matchedMediaKeys: Set<string>;
  matchedActorNames: string[];
  searchingActors: boolean;
}

const actorCreditsCache = new Map<string, { keys: Set<string>; names: string[] }>();

/**
 * Searches TMDB people matching `query` (>= 3 chars) and returns a Set of
 * `"movie-<id>"` and `"tv-<id>"` keys from their credits, enabling instant
 * actor/actress filtering inside Watchlist, Favorites, Ratings, and Lists.
 */
export function useActorMediaSearch(query: string, enabled = true): ActorSearchResult {
  const trimmed = query.trim();
  const normalized = trimmed.toLowerCase();

  const [matchedMediaKeys, setMatchedMediaKeys] = useState<Set<string>>(() => new Set());
  const [matchedActorNames, setMatchedActorNames] = useState<string[]>([]);
  const [searchingActors, setSearchingActors] = useState(false);

  useEffect(() => {
    if (!enabled || normalized.length < 3) {
      setMatchedMediaKeys(new Set());
      setMatchedActorNames([]);
      setSearchingActors(false);
      return;
    }

    const cached = actorCreditsCache.get(normalized);
    if (cached) {
      setMatchedMediaKeys(cached.keys);
      setMatchedActorNames(cached.names);
      setSearchingActors(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingActors(true);
      try {
        const res = await actorApi.search(trimmed, 1);
        const people = (res.data?.results || []).slice(0, 2);

        if (people.length === 0) {
          if (!cancelled) {
            const empty = { keys: new Set<string>(), names: [] as string[] };
            actorCreditsCache.set(normalized, empty);
            setMatchedMediaKeys(empty.keys);
            setMatchedActorNames(empty.names);
          }
          return;
        }

        const creditsResponses = await Promise.allSettled(
          people.map((person) => actorApi.getCredits(person.id))
        );

        const keys = new Set<string>();
        const names: string[] = [];

        creditsResponses.forEach((result, idx) => {
          if (result.status === 'fulfilled' && result.value.data) {
            const person = people[idx];
            if (person?.name) names.push(person.name);
            const cast = result.value.data.cast || [];
            const crew = result.value.data.crew || [];
            [...cast, ...crew].forEach((credit) => {
              if (!credit?.id) return;
              const mediaType = credit.media_type === 'tv' ? 'tv' : 'movie';
              keys.add(`${mediaType}-${credit.id}`);
            });
          }
        });

        if (!cancelled) {
          actorCreditsCache.set(normalized, { keys, names });
          setMatchedMediaKeys(keys);
          setMatchedActorNames(names);
        }
      } catch {
        if (!cancelled) {
          setMatchedMediaKeys(new Set());
          setMatchedActorNames([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingActors(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [normalized, trimmed, enabled]);

  return { matchedMediaKeys, matchedActorNames, searchingActors };
}
