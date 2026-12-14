/**
 * The Daily Song: the same song for everyone each day, from
 * public/data/daily.json. One attempt per day, saved, with its own streak and
 * stats. Settings don't apply, so every player gets the same round.
 */
import { LADDER, LAUNCH_DATE } from '../config';
import type { DailySchedule } from '../data/schema';
import { daysBetween, isDateKey, type DateKey } from './dates';
import {
  isOver,
  isRoundState,
  newRound,
  roundReducer,
  settle,
  type RoundEvent,
  type RoundState,
} from './round';

/** Puzzle #1 is on the launch date. */
export function puzzleNumber(date: DateKey, launch: DateKey = LAUNCH_DATE): number {
  return daysBetween(launch, date) + 1;
}

export type DailyPuzzle = { date: DateKey; number: number; songId: string };

export type DailyLookup =
  | { kind: 'ready'; puzzle: DailyPuzzle }
  /** The first Daily Song is still to come. */
  | { kind: 'before-launch'; launch: DateKey }
  /** Nothing scheduled for the date, or its song has been removed. */
  | { kind: 'missing'; number: number };

export function puzzleFor(
  date: DateKey,
  schedule: DailySchedule,
  isKnown: (songId: string) => boolean,
  launch: DateKey = LAUNCH_DATE,
): DailyLookup {
  const number = puzzleNumber(date, launch);
  if (number < 1) return { kind: 'before-launch', launch };
  const songId = schedule.days[date];
  if (!songId || !isKnown(songId)) return { kind: 'missing', number };
  return { kind: 'ready', puzzle: { date, number, songId } };
}

/** The round for one day's puzzle. */
export type DailyGame = { date: DateKey; number: number; round: RoundState };

export type DailyStats = {
  played: number;
  won: number;
  /** Wins by the chapter they came on: wins[0] is chapter I. */
  wins: number[];
  /** Consecutive daily wins, as of the last win. */
  streak: number;
  best: number;
  /** Puzzle number of the last game recorded. A puzzle is only ever recorded once. */
  lastPlayed: number | null;
  lastWon: number | null;
};

export const NO_DAILY_STATS: DailyStats = {
  played: 0,
  won: 0,
  wins: LADDER.map(() => 0),
  streak: 0,
  best: 0,
  lastPlayed: null,
  lastWon: null,
};

/** Adds a finished puzzle to the stats, once: recording it again changes nothing. */
export function recordDaily(stats: DailyStats, number: number, round: RoundState): DailyStats {
  if (!isOver(round)) return stats;
  if (stats.lastPlayed !== null && number <= stats.lastPlayed) return stats;
  if (round.status === 'lost') {
    return { ...stats, played: stats.played + 1, streak: 0, lastPlayed: number };
  }
  const streak = stats.lastWon === number - 1 ? stats.streak + 1 : 1;
  return {
    played: stats.played + 1,
    won: stats.won + 1,
    wins: stats.wins.map((n, chapter) => (chapter === round.chapter ? n + 1 : n)),
    streak,
    best: Math.max(stats.best, streak),
    lastPlayed: number,
    lastWon: number,
  };
}

/** The streak as it stands on `today`: it's gone once a day passes without a win. */
export function currentStreak(stats: DailyStats, today: number): number {
  return stats.lastWon !== null && stats.lastWon >= today - 1 ? stats.streak : 0;
}

export function winPercent(stats: DailyStats): number {
  return stats.played === 0 ? 0 : Math.round((stats.won / stats.played) * 100);
}

export type DailyState = { game: DailyGame; stats: DailyStats };

/**
 * Today's game: the saved one if it's for this puzzle (finished or not, so a
 * reload can't replay it), otherwise a new round from chapter I.
 */
export function startDaily(
  puzzle: DailyPuzzle,
  saved: { game: DailyGame | null; stats: DailyStats | null },
): DailyState {
  const same =
    saved.game?.date === puzzle.date && saved.game.round.songId === puzzle.songId
      ? saved.game
      : null;
  const game: DailyGame = same
    ? { ...same, round: settle(same.round) }
    : { date: puzzle.date, number: puzzle.number, round: newRound(puzzle.songId) };
  // Recording is idempotent, so a finished game whose stats didn't save is counted now.
  const stats = recordDaily(saved.stats ?? NO_DAILY_STATS, game.number, game.round);
  return { game, stats };
}

export function applyDailyEvent(state: DailyState, event: RoundEvent): DailyState {
  const round = roundReducer(state.game.round, event);
  if (round === state.game.round) return state;
  const game = { ...state.game, round };
  return { game, stats: recordDaily(state.stats, game.number, round) };
}

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
const isPuzzle = (n: unknown) => n === null || (Number.isInteger(n) && (n as number) >= 1);

export function isDailyGame(value: unknown): value is DailyGame {
  if (typeof value !== 'object' || value === null) return false;
  const g = value as Record<string, unknown>;
  return (
    isDateKey(g.date) &&
    Number.isInteger(g.number) &&
    (g.number as number) >= 1 &&
    isRoundState(g.round)
  );
}

export function isDailyStats(value: unknown): value is DailyStats {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    isCount(s.played) &&
    isCount(s.won) &&
    s.won <= s.played &&
    Array.isArray(s.wins) &&
    s.wins.length === LADDER.length &&
    s.wins.every(isCount) &&
    isCount(s.streak) &&
    isCount(s.best) &&
    s.streak <= s.best &&
    isPuzzle(s.lastPlayed) &&
    isPuzzle(s.lastWon)
  );
}
