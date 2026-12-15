import { describe, expect, it } from 'vitest';
import { DAILY_TZ } from '../config';
import type { DailySchedule } from '../data/schema';
import { dateKeyIn, startOfDay } from './dates';
import {
  NO_DAILY_STATS,
  applyDailyEvent,
  currentStreak,
  isDailyGame,
  isDailyStats,
  puzzleFor,
  puzzleNumber,
  recordDaily,
  startDaily,
  winPercent,
  type DailyPuzzle,
  type DailyState,
} from './daily';
import { newRound, type RoundEvent, type RoundState } from './round';

const LAUNCH = '2026-12-14';
const schedule: DailySchedule = {
  days: { '2026-12-14': 'a-2000', '2026-12-15': 'b-2001', '2026-12-16': 'gone-2002' },
};
const known = (id: string) => id !== 'gone-2002';

const won = (chapter: number): RoundState => ({ ...newRound('x-2000'), status: 'won', chapter });
const lost: RoundState = { ...newRound('x-2000'), status: 'lost', chapter: 4 };

function play(state: DailyState, ...events: RoundEvent[]): DailyState {
  return events.reduce(applyDailyEvent, state);
}

describe('puzzles', () => {
  it('numbers puzzles from the launch date', () => {
    expect(puzzleNumber(LAUNCH, LAUNCH)).toBe(1);
    expect(puzzleNumber('2027-12-14', LAUNCH)).toBe(366);
  });

  it("finds the day's song, or says why there isn't one", () => {
    expect(puzzleFor('2026-12-15', schedule, known, LAUNCH)).toEqual({
      kind: 'ready',
      puzzle: { date: '2026-12-15', number: 2, songId: 'b-2001' },
    });
    expect(puzzleFor('2026-12-13', schedule, known, LAUNCH)).toEqual({
      kind: 'before-launch',
      launch: LAUNCH,
    });
    expect(puzzleFor('2026-12-16', schedule, known, LAUNCH)).toEqual({
      kind: 'missing',
      number: 3,
    });
    expect(puzzleFor('2027-06-01', schedule, known, LAUNCH).kind).toBe('missing');
  });

  // Walks the clock in half hours across both 2027 clock changes in Central time.
  it.each([
    ['spring forward', '2027-03-13T00:00:00Z', '2027-03-14', 23],
    ['fall back', '2027-11-06T00:00:00Z', '2027-11-07', 25],
  ])(
    'moves to the next puzzle once a day, at midnight Central, through %s',
    (_, from, short, hours) => {
      const STEP = 30 * 60 * 1000;
      const start = new Date(from).getTime();
      const steps: number[] = [];
      let prev = puzzleNumber(dateKeyIn(DAILY_TZ, new Date(start)), LAUNCH);
      for (let t = start + STEP; t < start + 4 * 24 * 3600 * 1000; t += STEP) {
        const instant = new Date(t);
        const date = dateKeyIn(DAILY_TZ, instant);
        const n = puzzleNumber(date, LAUNCH);
        expect(n - prev, instant.toISOString()).toBeGreaterThanOrEqual(0);
        expect(n - prev, instant.toISOString()).toBeLessThanOrEqual(1);
        if (n !== prev) {
          expect(instant.getTime(), date).toBe(startOfDay(DAILY_TZ, date).getTime());
          steps.push(t);
        }
        prev = n;
      }
      expect(steps.length).toBe(4);
      // The day of the clock change is an hour shorter or longer.
      const changeDay = steps.findIndex((t) => dateKeyIn(DAILY_TZ, new Date(t)) === short);
      expect((steps[changeDay + 1] - steps[changeDay]) / 3600000).toBe(hours);
    },
  );
});

describe('stats', () => {
  it('counts wins by chapter and builds a streak on consecutive days', () => {
    let s = recordDaily(NO_DAILY_STATS, 1, won(0));
    s = recordDaily(s, 2, won(2));
    expect(s).toMatchObject({ played: 2, won: 2, wins: [1, 0, 1, 0, 0], streak: 2, best: 2 });
    expect(winPercent(s)).toBe(100);
  });

  it('ends the streak on a loss, and restarts it after a missed day', () => {
    let s = recordDaily(NO_DAILY_STATS, 1, won(0));
    s = recordDaily(s, 2, won(1));
    s = recordDaily(s, 3, lost);
    expect(s).toMatchObject({ played: 3, won: 2, streak: 0, best: 2 });
    s = recordDaily(s, 4, won(1));
    s = recordDaily(s, 6, won(1)); // day 5 skipped
    expect(s.streak).toBe(1);
    expect(s.best).toBe(2);
    expect(winPercent(s)).toBe(80);
  });

  it('records each puzzle only once', () => {
    const once = recordDaily(NO_DAILY_STATS, 1, won(0));
    expect(recordDaily(once, 1, won(0))).toBe(once);
    expect(recordDaily(once, 1, lost)).toBe(once);
    // An older puzzle can't be slipped in afterwards either.
    const later = recordDaily(once, 3, won(0));
    expect(recordDaily(later, 2, won(0))).toBe(later);
  });

  it('shows a win percentage of 0 before any game, and rounds to whole numbers', () => {
    expect(winPercent(NO_DAILY_STATS)).toBe(0);
    let s = recordDaily(NO_DAILY_STATS, 1, won(0));
    s = recordDaily(s, 2, lost);
    s = recordDaily(s, 3, lost);
    expect(winPercent(s)).toBe(33);
    s = recordDaily(s, 4, won(0));
    s = recordDaily(s, 5, won(0));
    expect(winPercent(s)).toBe(60);
    s = recordDaily(s, 6, won(0));
    expect(winPercent(s)).toBe(67);
  });

  it('ignores a round that is still going', () => {
    expect(recordDaily(NO_DAILY_STATS, 1, newRound('x-2000'))).toBe(NO_DAILY_STATS);
  });

  it('shows the streak only while it is alive', () => {
    const s = recordDaily(recordDaily(NO_DAILY_STATS, 1, won(0)), 2, won(0));
    expect(currentStreak(s, 2)).toBe(2); // won today
    expect(currentStreak(s, 3)).toBe(2); // won yesterday, today not played yet
    expect(currentStreak(s, 4)).toBe(0); // missed a day
  });

  it('checks stats read back from storage', () => {
    expect(isDailyStats(NO_DAILY_STATS)).toBe(true);
    expect(isDailyStats(recordDaily(NO_DAILY_STATS, 1, won(3)))).toBe(true);
    expect(isDailyStats({ ...NO_DAILY_STATS, wins: [0, 0] })).toBe(false);
    expect(isDailyStats({ ...NO_DAILY_STATS, won: 1 })).toBe(false);
    expect(isDailyStats({ ...NO_DAILY_STATS, lastWon: 0 })).toBe(false);
    expect(isDailyStats(null)).toBe(false);
  });
});

describe('a day of play', () => {
  const today: DailyPuzzle = { date: '2026-12-15', number: 2, songId: 'b-2001' };
  const fresh = () => startDaily(today, { game: null, stats: null });

  it('starts a new round from chapter I, ignoring any settings', () => {
    const { game, stats } = fresh();
    expect(game).toEqual({ date: today.date, number: 2, round: newRound('b-2001') });
    expect(stats).toEqual(NO_DAILY_STATS);
  });

  it('records the result when the round ends', () => {
    const s = play(fresh(), { type: 'skip' }, { type: 'guess', text: 'B', correct: true });
    expect(s.game.round.status).toBe('won');
    expect(s.stats).toMatchObject({ played: 1, won: 1, wins: [0, 1, 0, 0, 0], lastPlayed: 2 });
  });

  it("brings back today's saved game after a reload, finished or not", () => {
    const midway = play(fresh(), { type: 'play' }, { type: 'skip' }, { type: 'play' });
    const resumed = startDaily(today, midway);
    expect(resumed.game.round.chapter).toBe(1);
    expect(resumed.game.round.status).toBe('guessing'); // nothing is playing after a reload

    const done = play(fresh(), { type: 'guess', text: 'B', correct: true });
    const again = startDaily(today, done);
    expect(again.game.round.status).toBe('won');
    expect(again.stats.played).toBe(1);
    // Playing on does nothing: the round is over.
    expect(play(again, { type: 'skip' })).toBe(again);
  });

  it("starts fresh on a new day, leaving yesterday's game behind", () => {
    const yesterday = startDaily(
      { date: '2026-12-14', number: 1, songId: 'a-2000' },
      { game: null, stats: null },
    );
    const midway = play(yesterday, { type: 'skip' });
    const next = startDaily(today, midway);
    expect(next.game.round).toEqual(newRound('b-2001'));
    expect(next.stats.played).toBe(0);
  });

  it("counts a finished game whose stats didn't save", () => {
    const done = play(fresh(), { type: 'guess', text: 'B', correct: true });
    const restored = startDaily(today, { game: done.game, stats: null });
    expect(restored.stats).toMatchObject({ played: 1, won: 1 });
  });

  it('checks a game read back from storage', () => {
    expect(isDailyGame(fresh().game)).toBe(true);
    expect(isDailyGame({ ...fresh().game, date: '15/12/2026' })).toBe(false);
    expect(isDailyGame({ ...fresh().game, number: 0 })).toBe(false);
    for (const junk of [null, undefined, 'game', 42, [], [fresh().game]]) {
      expect(isDailyGame(junk), JSON.stringify(junk)).toBe(false);
    }
  });
});
