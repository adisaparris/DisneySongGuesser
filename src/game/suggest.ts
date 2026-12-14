/**
 * Autocomplete for guesses: fuzzy search over every song title, or every
 * movie and show, in the full pool (whatever the filters), so the list never
 * hints at the category. Titles and aliases are searched in their normalized
 * form, so accents, punctuation and a leading "the" don't matter.
 */
import Fuse from 'fuse.js';
import { baseMovieTitle, normalize } from './match';

/** One line in the list: what a pick fills in, and a detail shown beside it. */
export type Suggestion = { title: string; detail: string };

type Entry = Suggestion & { key: string; aliasKeys: string[] };

type SongLike = {
  title: string;
  aliases: readonly string[];
  movie: string;
  movieAliases: readonly string[];
  year: number;
};

/** 0 = the title starts with the query, 1 = a word in it does, 2 = anything else. */
function prefixRank(key: string, query: string): number {
  if (key.startsWith(query)) return 0;
  if (key.includes(` ${query}`)) return 1;
  return 2;
}

function suggester(entries: Entry[], limit: number): (query: string) => Suggestion[] {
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
    return (
      fuse
        .search(q, { limit: limit * 3 })
        .map((r, i) => ({ r, i, rank: prefixRank(r.item.key, q) }))
        // Among titles that start with the query, the shortest is the closest completion.
        .sort(
          (a, b) =>
            a.rank - b.rank ||
            (a.rank === 0 ? a.r.item.key.length - b.r.item.key.length : 0) ||
            a.i - b.i,
        )
        .slice(0, limit)
        .map(({ r }) => ({ title: r.item.title, detail: r.item.detail }))
    );
  };
}

/** Song titles, each once, with the movie beside them. */
export function createSuggester(
  songs: readonly SongLike[],
  limit = 8,
): (query: string) => Suggestion[] {
  const entries = new Map<string, Entry>();
  for (const s of songs) {
    const key = normalize(s.title);
    if (entries.has(key)) continue;
    entries.set(key, { title: s.title, detail: s.movie, key, aliasKeys: s.aliases.map(normalize) });
  }
  return suggester([...entries.values()], limit);
}

/**
 * Movies and shows, each once: every version of a story shares one line
 * ("Beauty and the Beast" for the 1991 film, the stage show and the 2017
 * remake), with its years beside it. Aliases ("HSM 2") find it too.
 */
export function createMovieSuggester(
  songs: readonly SongLike[],
  limit = 8,
): (query: string) => Suggestion[] {
  const groups = new Map<string, { title: string; aliases: Set<string>; years: Set<number> }>();
  for (const s of songs) {
    const title = baseMovieTitle(s.movie);
    const key = normalize(title);
    const group = groups.get(key) ?? { title, aliases: new Set(), years: new Set() };
    for (const alias of s.movieAliases) group.aliases.add(normalize(alias));
    group.years.add(s.year);
    groups.set(key, group);
  }
  const entries = [...groups].map(([key, g]): Entry => {
    g.aliases.delete(key);
    return {
      title: g.title,
      detail: [...g.years].sort((a, b) => a - b).join(', '),
      key,
      aliasKeys: [...g.aliases],
    };
  });
  return suggester(entries, limit);
}
