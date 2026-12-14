/**
 * Player settings for Unlimited (and later Guess the Movie): what the pool
 * holds and how each round is dealt. Daily ignores them, so everyone gets the
 * same song. Pure: the React side lives in src/settingsStore.ts.
 */
import { randomOffset } from '../audio/clipMath';
import { LADDER, PREVIEW_LENGTH_S } from '../config';
import { CATEGORIES, ERAS, type Category, type Era, type Tier } from '../data/schema';
import { LAST_CHAPTER } from './round';

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert', 'impossible'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

type DifficultyRules = {
  label: string;
  description: string;
  /** The deepest tier in the pool (1 = only the biggest hits). */
  maxTier: Tier;
  /** Clips start at a random point in the preview instead of the song's chosen moment. */
  randomStart: boolean;
  lastChapter: number;
};

export const DIFFICULTY_RULES: Record<Difficulty, DifficultyRules> = {
  easy: {
    label: 'Easy',
    description: 'Only the biggest hits.',
    maxTier: 1,
    randomStart: false,
    lastChapter: LAST_CHAPTER,
  },
  medium: {
    label: 'Medium',
    description: 'Big hits and well-known songs.',
    maxTier: 2,
    randomStart: false,
    lastChapter: LAST_CHAPTER,
  },
  hard: {
    label: 'Hard',
    description: 'Every song, deep cuts included.',
    maxTier: 3,
    randomStart: false,
    lastChapter: LAST_CHAPTER,
  },
  expert: {
    label: 'Expert',
    description: 'Every song, and the clip starts at a random point in the song.',
    maxTier: 3,
    randomStart: true,
    lastChapter: LAST_CHAPTER,
  },
  impossible: {
    label: 'Impossible',
    description: 'Expert, with only the first three chapters (up to 2 seconds).',
    maxTier: 3,
    randomStart: true,
    lastChapter: 2,
  },
};

/** Starting-clip choices: begin on chapter I, II, III or IV (0.1, 0.5, 2 or 8 s). */
export const START_CHAPTERS = [0, 1, 2, 3] as const;

export type CategoryFilter = Category | 'all';
export type EraFilter = Era | 'any';

export type Settings = {
  difficulty: Difficulty;
  category: CategoryFilter;
  era: EraFilter;
  /** Index of the chapter rounds start on (see START_CHAPTERS). */
  startChapter: number;
  /** 0 to 1. */
  volume: number;
  /** null: follow the device's reduced-motion setting. */
  reduceMotion: boolean | null;
};

export const DEFAULT_SETTINGS: Settings = {
  difficulty: 'medium',
  category: 'all',
  era: 'any',
  startChapter: 0,
  volume: 0.8,
  reduceMotion: null,
};

function oneOf<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/**
 * Reads settings back from storage field by field, so one bad or missing
 * field (say, from an older version) falls back alone instead of resetting all.
 */
export function sanitizeSettings(raw: unknown): Settings {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;
  const volume = typeof r.volume === 'number' && Number.isFinite(r.volume) ? r.volume : d.volume;
  return {
    difficulty: oneOf(DIFFICULTIES, r.difficulty, d.difficulty),
    category: oneOf<CategoryFilter>(['all', ...CATEGORIES], r.category, d.category),
    era: oneOf<EraFilter>(['any', ...ERAS], r.era, d.era),
    startChapter: (START_CHAPTERS as readonly unknown[]).includes(r.startChapter)
      ? (r.startChapter as number)
      : d.startChapter,
    volume: Math.min(1, Math.max(0, volume)),
    reduceMotion: typeof r.reduceMotion === 'boolean' ? r.reduceMotion : null,
  };
}

/** The settings that decide which songs are in the pool. */
export type PoolFilters = Pick<Settings, 'difficulty' | 'category' | 'era'>;

export function matchesFilters(
  song: { tier: Tier; category: Category; era: Era },
  filters: PoolFilters,
): boolean {
  return (
    song.tier <= DIFFICULTY_RULES[filters.difficulty].maxTier &&
    (filters.category === 'all' || song.category === filters.category) &&
    (filters.era === 'any' || song.era === filters.era)
  );
}

/** How a round is dealt under these settings. */
export type RoundRules = {
  firstChapter: number;
  lastChapter: number;
  randomStart: boolean;
};

export function roundRules(settings: Pick<Settings, 'difficulty' | 'startChapter'>): RoundRules {
  const rules = DIFFICULTY_RULES[settings.difficulty];
  return {
    // Impossible stops at chapter III, so an 8 s start becomes a 2 s start.
    firstChapter: Math.min(settings.startChapter, rules.lastChapter),
    lastChapter: rules.lastChapter,
    randomStart: rules.randomStart,
  };
}

/** Previews can run a little short of 30 s; keep clear of the end. */
const SAFE_PREVIEW_S = PREVIEW_LENGTH_S - 1;

/** A random start that still leaves room for the round's longest clip. */
export function randomStartOffset(lastChapter: number, random: () => number = Math.random): number {
  return randomOffset(LADDER[lastChapter], SAFE_PREVIEW_S, random);
}

/** Reduced motion, from the setting or, when it's unset, the device. */
export function wantsReducedMotion(settings: Settings, systemPrefersReduced: boolean): boolean {
  return settings.reduceMotion ?? systemPrefersReduced;
}
