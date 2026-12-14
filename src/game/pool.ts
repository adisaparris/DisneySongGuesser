/**
 * The song pool and the shuffle bag: no song repeats until every song in the
 * pool has been played. The bag is just the IDs drawn so far in this pass, so
 * it copes with the pool changing (new songs, or a change of filters).
 */
import type { Category, Era, Tier } from '../data/schema';
import { matchesFilters, type PoolFilters } from './settings';

type Filterable = { id: string; tier: Tier; category: Category; era: Era };

/** The songs that pass the difficulty, category and era filters. */
export function filterPool<T extends Filterable>(songs: readonly T[], filters: PoolFilters): T[] {
  return songs.filter((s) => matchesFilters(s, filters));
}

/**
 * IDs to deal from. If the filters match nothing (say, saved settings from
 * before a song list change) it falls back to every song and says so.
 */
export function playablePool(
  songs: readonly Filterable[],
  filters: PoolFilters,
): { ids: string[]; fellBack: boolean } {
  const ids = filterPool(songs, filters).map((s) => s.id);
  if (ids.length > 0) return { ids, fellBack: false };
  return { ids: songs.map((s) => s.id), fellBack: true };
}

/** IDs drawn in the current pass, oldest first. */
export type Bag = string[];

export function drawFromBag(
  pool: readonly string[],
  bag: Bag,
  random: () => number = Math.random,
): { id: string; bag: Bag } {
  if (pool.length === 0) throw new Error('The song pool is empty.');
  const inPool = new Set(pool);
  let played = bag.filter((id) => inPool.has(id));
  const playedSet = new Set(played);
  let remaining = pool.filter((id) => !playedSet.has(id));
  if (remaining.length === 0) {
    // Everything's been played: start a new pass, but not with the song just heard.
    const last = played.at(-1);
    played = [];
    remaining = pool.length > 1 ? pool.filter((id) => id !== last) : [...pool];
  }
  const index = Math.min(remaining.length - 1, Math.floor(random() * remaining.length));
  const id = remaining[index];
  return { id, bag: [...played, id] };
}

export function isBag(value: unknown): value is Bag {
  return Array.isArray(value) && value.every((id) => typeof id === 'string');
}
