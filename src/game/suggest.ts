/**
 * Autocomplete for guesses: fuzzy search over every song title in the full
 * pool (whatever the filters), so the list never hints at the category.
 * Titles and aliases are searched in their normalized form, so accents,
 * punctuation and a leading "the" don't matter.
 */
import Fuse from 'fuse.js';
import { normalize } from './match';

export type Suggestion = { title: string; movie: string };

type Entry = Suggestion & { key: string; aliasKeys: string[] };

type SongLike = { title: string; movie: string; aliases: readonly string[] };

/** 0 = the title starts with the query, 1 = a word in it does, 2 = anything else. */
function prefixRank(key: string, query: string): number {
  if (key.startsWith(query)) return 0;
  if (key.includes(` ${query}`)) return 1;
  return 2;
}

export function createSuggester(
  songs: readonly SongLike[],
  limit = 8,
): (query: string) => Suggestion[] {
  const seen = new Set<string>();
  const entries: Entry[] = [];
  for (const s of songs) {
    const key = normalize(s.title);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ title: s.title, movie: s.movie, key, aliasKeys: s.aliases.map(normalize) });
  }
  const fuse = new Fuse(entries, {
    keys: [
      { name: 'key', weight: 2 },
      { name: 'aliasKeys', weight: 1 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    includeScore: true,
  });

  return (query: string) => {
    const q = normalize(query);
    if (!q) return [];
    return fuse
      .search(q, { limit: limit * 3 })
      .map((r, i) => ({ r, i, rank: prefixRank(r.item.key, q) }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .slice(0, limit)
      .map(({ r }) => ({ title: r.item.title, movie: r.item.movie }));
  };
}
