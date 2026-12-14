/**
 * Song data schema, shared by the app and scripts/. data/songs.seed.json is the
 * hand-curated source of truth; public/data/songs.json is generated from it by
 * scripts/resolve-songs.ts. No lyrics anywhere: titles and metadata only.
 *
 * Imported by scripts run directly in Node, so imports here use .ts extensions.
 */
import { isDateKey, type DateKey } from '../game/dates.ts';
import { normalize } from '../game/match.ts';

export const CATEGORIES = ['animated', 'pixar', 'channel', 'live-stage'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  animated: 'Animated',
  pixar: 'Pixar',
  channel: 'Disney Channel & DCOMs',
  'live-stage': 'Live-action & Stage',
};

/** 1: everyone knows it · 2: well known · 3: deep cut. */
export const TIERS = [1, 2, 3] as const;
export type Tier = (typeof TIERS)[number];

export const ERAS = ['classic', 'renaissance', '2000s', '2010s', '2020s'] as const;
export type Era = (typeof ERAS)[number];

export const ERA_LABELS: Record<Era, string> = {
  classic: 'Classic (before 1989)',
  renaissance: 'Renaissance (1989–1999)',
  '2000s': '2000s',
  '2010s': '2010s',
  '2020s': '2020s',
};

/** The era is never stored in the seed; it always comes from the year. */
export function eraForYear(year: number): Era {
  if (year < 1989) return 'classic';
  if (year <= 1999) return 'renaissance';
  if (year <= 2009) return '2000s';
  if (year <= 2019) return '2010s';
  return '2020s';
}

/** One entry in data/songs.seed.json. */
export type SeedSong = {
  /** kebab-case title plus year, e.g. "under-the-sea-1989". */
  id: string;
  title: string;
  /** Other accepted names for the song (official alternate titles, spellings). Never lyrics. */
  aliases: string[];
  /** Film, show or stage production. */
  movie: string;
  movieAliases: string[];
  /** Release year of the film, show or production the song is from. */
  year: number;
  category: Category;
  tier: Tier;
  /** iTunes search term. Add the performer to pick one version over another. */
  searchHint: string;
  /** Pin a specific iTunes track when the search picks the wrong one. */
  itunesTrackId: number | null;
  /** Seconds into the 30 s preview where the clip starts. */
  startOffset: number;
};

/** One entry in public/data/songs.json: only what the app needs. */
export type Song = {
  id: string;
  title: string;
  aliases: string[];
  movie: string;
  movieAliases: string[];
  year: number;
  era: Era;
  category: Category;
  tier: Tier;
  previewUrl: string;
  artworkUrl: string;
  appleMusicUrl: string;
  trackId: number;
  startOffset: number;
};

/** Builds a seed id: "Under the Sea", 1989 → "under-the-sea-1989". */
export function songId(title: string, year: number): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug}-${year}`;
}

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-\d{4}$/;
/** Aliases are alternate titles, so keep them short (a guard against lyric lines). */
const MAX_ALIAS_WORDS = 8;
const PREVIEW_LENGTH_S = 30;

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string' && v.trim() !== '');
}

/** Returns a list of problems with the seed; empty when it is valid. */
export function validateSeed(data: unknown): string[] {
  if (!Array.isArray(data)) return ['Seed must be a JSON array.'];
  const problems: string[] = [];
  const ids = new Set<string>();
  const songs = new Set<string>();
  const maxYear = new Date().getFullYear() + 1;

  data.forEach((raw: unknown, index) => {
    const entry = raw as Partial<Record<keyof SeedSong, unknown>>;
    const where = `#${index} (${typeof entry.id === 'string' ? entry.id : 'no id'})`;
    const fail = (message: string) => problems.push(`${where}: ${message}`);

    if (typeof entry.id !== 'string' || !ID_PATTERN.test(entry.id)) {
      fail('id must be kebab-case ending in a 4-digit year');
    } else if (ids.has(entry.id)) {
      fail('duplicate id');
    } else {
      ids.add(entry.id);
    }
    if (typeof entry.title !== 'string' || entry.title.trim() === '') fail('title is required');
    if (typeof entry.movie !== 'string' || entry.movie.trim() === '') fail('movie is required');
    if (!isStringArray(entry.aliases)) fail('aliases must be an array of non-empty strings');
    if (!isStringArray(entry.movieAliases))
      fail('movieAliases must be an array of non-empty strings');
    if (
      typeof entry.year !== 'number' ||
      !Number.isInteger(entry.year) ||
      entry.year < 1930 ||
      entry.year > maxYear
    ) {
      fail(`year must be an integer from 1930 to ${maxYear}`);
    } else if (typeof entry.id === 'string' && !entry.id.endsWith(`-${entry.year}`)) {
      fail('id must end with the year');
    }
    if (!CATEGORIES.includes(entry.category as Category))
      fail(`category must be one of ${CATEGORIES.join(', ')}`);
    if (!TIERS.includes(entry.tier as Tier)) fail('tier must be 1, 2 or 3');
    if (typeof entry.searchHint !== 'string' || entry.searchHint.trim() === '')
      fail('searchHint is required');
    if (
      entry.itunesTrackId !== null &&
      !(
        typeof entry.itunesTrackId === 'number' &&
        Number.isInteger(entry.itunesTrackId) &&
        entry.itunesTrackId > 0
      )
    ) {
      fail('itunesTrackId must be null or a positive integer');
    }
    if (
      typeof entry.startOffset !== 'number' ||
      entry.startOffset < 0 ||
      entry.startOffset >= PREVIEW_LENGTH_S
    ) {
      fail(`startOffset must be a number from 0 to under ${PREVIEW_LENGTH_S}`);
    }

    if (typeof entry.title === 'string' && isStringArray(entry.aliases)) {
      const title = normalize(entry.title);
      for (const alias of entry.aliases) {
        if (alias.split(/\s+/).length > MAX_ALIAS_WORDS)
          fail(`alias "${alias}" is too long for a title`);
        if (normalize(alias) === title) fail(`alias "${alias}" is the same as the title`);
      }
    }
    if (typeof entry.title === 'string' && typeof entry.movie === 'string') {
      const key = `${normalize(entry.title)}|${normalize(entry.movie)}|${String(entry.year)}`;
      if (songs.has(key)) fail('the same song appears twice');
      songs.add(key);
    }
  });

  return problems;
}

/** public/data/daily.json: the Daily Song for each date (in DAILY_TZ), by song ID. */
export type DailySchedule = {
  days: Record<DateKey, string>;
};

export function isDailySchedule(value: unknown): value is DailySchedule {
  if (typeof value !== 'object' || value === null) return false;
  const days = (value as { days?: unknown }).days;
  if (typeof days !== 'object' || days === null || Array.isArray(days)) return false;
  return Object.entries(days).every(([date, id]) => isDateKey(date) && typeof id === 'string');
}
