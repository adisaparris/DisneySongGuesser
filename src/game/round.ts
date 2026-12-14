/**
 * The state machine for one round (one song).
 *
 *   idle ──play──▶ playing ──clip ends──▶ guessing ──play──▶ playing …
 *
 * - "idle" means the current chapter's clip hasn't been heard yet.
 * - A right guess wins from any of those states.
 * - A wrong guess or a skip unlocks the next chapter and goes back to idle,
 *   or loses the round if it was the last chapter.
 *
 * Whether a guess is right is decided by the caller with isCorrect() from
 * match.ts, which compares normalized titles and aliases, never song IDs.
 */
import { LADDER } from '../config';
import { normalize } from './match';

export const LAST_CHAPTER = LADDER.length - 1;

export type RoundStatus = 'idle' | 'playing' | 'guessing' | 'won' | 'lost';

export type Attempt = { kind: 'guess'; text: string } | { kind: 'skip' };

export type RoundState = {
  songId: string;
  status: RoundStatus;
  /** 0-based index into LADDER: chapter I is 0. */
  chapter: number;
  /** The chapter the round started on; earlier ones were unlocked for free. */
  firstChapter: number;
  /** The last chapter this round can reach (Impossible mode stops early). */
  lastChapter: number;
  /**
   * Where in the preview the clips start, in seconds (Expert and Impossible).
   * Unset: use the song's own startOffset.
   */
  offset?: number;
  /** Wrong guesses and skips, oldest first. A winning guess isn't listed. */
  attempts: Attempt[];
};

export type RoundEvent =
  | { type: 'play' }
  | { type: 'clipEnded' }
  | { type: 'guess'; text: string; correct: boolean }
  | { type: 'skip' };

export type RoundOptions = {
  /** Chapter index to start on (the "starting clip" setting). */
  firstChapter?: number;
  lastChapter?: number;
  offset?: number;
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function newRound(songId: string, options: RoundOptions = {}): RoundState {
  const lastChapter = clamp(options.lastChapter ?? LAST_CHAPTER, 0, LAST_CHAPTER);
  const firstChapter = clamp(options.firstChapter ?? 0, 0, lastChapter);
  return {
    songId,
    status: 'idle',
    chapter: firstChapter,
    firstChapter,
    lastChapter,
    attempts: [],
    ...(options.offset === undefined ? {} : { offset: Math.max(0, options.offset) }),
  };
}

/** Nothing has happened yet: no clip played, no guess or skip. */
export function isFresh(state: RoundState): boolean {
  return state.status === 'idle' && state.attempts.length === 0;
}

export function isOver(state: RoundState): boolean {
  return state.status === 'won' || state.status === 'lost';
}

/** Seconds of audio the current chapter plays. */
export function clipSeconds(state: RoundState): number {
  return LADDER[state.chapter];
}

/** The score: the chapter number (1–5) the song was named on, or null if not won. */
export function score(state: RoundState): number | null {
  return state.status === 'won' ? state.chapter + 1 : null;
}

/** True if this exact guess (after normalizing) was already tried and was wrong. */
export function alreadyGuessed(state: RoundState, text: string): boolean {
  const n = normalize(text);
  return state.attempts.some((a) => a.kind === 'guess' && normalize(a.text) === n);
}

function advance(state: RoundState, attempt: Attempt): RoundState {
  const attempts = [...state.attempts, attempt];
  if (state.chapter >= state.lastChapter) return { ...state, status: 'lost', attempts };
  return { ...state, status: 'idle', chapter: state.chapter + 1, attempts };
}

export function roundReducer(state: RoundState, event: RoundEvent): RoundState {
  if (isOver(state)) return state;
  switch (event.type) {
    case 'play':
      return state.status === 'playing' ? state : { ...state, status: 'playing' };
    case 'clipEnded':
      return state.status === 'playing' ? { ...state, status: 'guessing' } : state;
    case 'guess': {
      const text = event.text.trim();
      if (!normalize(text)) return state;
      if (event.correct) return { ...state, status: 'won' };
      if (alreadyGuessed(state, text)) return state;
      return advance(state, { kind: 'guess', text });
    }
    case 'skip':
      return advance(state, { kind: 'skip' });
  }
}

/** For a round restored after a reload: nothing is playing any more. */
export function settle(state: RoundState): RoundState {
  return state.status === 'playing' ? { ...state, status: 'guessing' } : state;
}

const STATUSES: readonly string[] = ['idle', 'playing', 'guessing', 'won', 'lost'];

/** Checks the shape of a round read back from storage. */
export function isRoundState(value: unknown): value is RoundState {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  const chapterOk = (n: unknown) =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= LAST_CHAPTER;
  return (
    typeof r.songId === 'string' &&
    typeof r.status === 'string' &&
    STATUSES.includes(r.status) &&
    chapterOk(r.chapter) &&
    chapterOk(r.firstChapter) &&
    chapterOk(r.lastChapter) &&
    (r.firstChapter as number) <= (r.chapter as number) &&
    (r.chapter as number) <= (r.lastChapter as number) &&
    (r.offset === undefined ||
      (typeof r.offset === 'number' && Number.isFinite(r.offset) && r.offset >= 0)) &&
    Array.isArray(r.attempts) &&
    r.attempts.every(
      (a: unknown) =>
        typeof a === 'object' &&
        a !== null &&
        ((a as Attempt).kind === 'skip' ||
          ((a as Attempt).kind === 'guess' && typeof (a as { text?: unknown }).text === 'string')),
    )
  );
}
