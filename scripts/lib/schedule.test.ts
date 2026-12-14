import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/game/dates.ts';
import { extendSchedule, randomForDate, type Schedule, type ScheduleInput } from './schedule.ts';

const LAUNCH = '2026-12-14';
const ids = (n: number, prefix = 'song') => Array.from({ length: n }, (_, i) => `${prefix}-${i}`);

function plan(input: Partial<ScheduleInput> & { pool: readonly string[] }) {
  return extendSchedule({
    existing: {},
    known: new Set(input.pool),
    launch: LAUNCH,
    today: LAUNCH,
    through: addDays(LAUNCH, 364),
    minGap: 120,
    ...input,
  });
}

/** The song IDs in date order, checking the dates run without a gap from launch. */
function inOrder(schedule: Schedule): string[] {
  const dates = Object.keys(schedule).sort();
  dates.forEach((date, i) => expect(date).toBe(addDays(LAUNCH, i)));
  return dates.map((d) => schedule[d]);
}

/** The shortest gap, in days, between two plays of the same song. */
function shortestGap(order: string[]): number {
  const last = new Map<string, number>();
  let shortest = Infinity;
  order.forEach((id, day) => {
    const prev = last.get(id);
    if (prev !== undefined) shortest = Math.min(shortest, day - prev);
    last.set(id, day);
  });
  return shortest;
}

describe('extendSchedule', () => {
  const pool = ids(172);

  it('fills every day from launch through the last date', () => {
    const { schedule, added, replanned } = plan({ pool });
    expect(inOrder(schedule)).toHaveLength(365);
    expect(added).toBe(365);
    expect(replanned).toEqual([]);
  });

  it('plays every song once before any comes back, then never within the gap', () => {
    const order = inOrder(plan({ pool, through: addDays(LAUNCH, 3 * 365) }).schedule);
    expect(new Set(order.slice(0, 172)).size).toBe(172);
    expect(new Set(order.slice(172, 344)).size).toBe(172);
    expect(shortestGap(order)).toBeGreaterThanOrEqual(120);
  });

  it('gives the same schedule for the same inputs', () => {
    expect(plan({ pool }).schedule).toEqual(plan({ pool }).schedule);
  });

  it('keeps every scheduled day when run again later, and carries on the cycle', () => {
    const first = plan({ pool }).schedule;
    const later = plan({
      pool,
      existing: first,
      today: addDays(LAUNCH, 200),
      through: addDays(LAUNCH, 564),
    });
    expect(later.added).toBe(200);
    for (const [date, id] of Object.entries(first)) expect(later.schedule[date]).toBe(id);
    expect(inOrder(later.schedule)).toEqual(
      inOrder(plan({ pool, through: addDays(LAUNCH, 564) }).schedule),
    );
  });

  it('changes nothing when run twice on the same day', () => {
    const first = plan({ pool }).schedule;
    const again = plan({ pool, existing: first });
    expect(again.added).toBe(0);
    expect(again.schedule).toEqual(first);
  });

  it('works new songs into the rest of the current pass without changing scheduled days', () => {
    const first = plan({ pool, through: addDays(LAUNCH, 99) }).schedule;
    const bigger = [...pool, ...ids(10, 'new')];
    const later = plan({ pool: bigger, existing: first, through: addDays(LAUNCH, 181) });
    for (const [date, id] of Object.entries(first)) expect(later.schedule[date]).toBe(id);
    // 100 played + 82 more = all 182, so the first pass ends exactly on day 182.
    const order = inOrder(later.schedule);
    expect(new Set(order).size).toBe(182);
  });

  it('plans again from the first future day whose song was removed', () => {
    const today = addDays(LAUNCH, 50);
    const first = plan({ pool }).schedule;
    const gone = first[addDays(LAUNCH, 80)];
    const pastGone = first[addDays(LAUNCH, 10)];
    const known = new Set(pool.filter((id) => id !== gone && id !== pastGone));
    const result = plan({
      pool: [...known],
      known,
      existing: first,
      today,
    });
    expect(result.replanned[0]).toBe(addDays(LAUNCH, 80));
    expect(result.replanned).toHaveLength(365 - 80);
    // Up to day 80 nothing changes, even the past day whose song is gone.
    for (let day = 0; day < 80; day++) {
      const date = addDays(LAUNCH, day);
      expect(result.schedule[date]).toBe(first[date]);
    }
    const order = inOrder(result.schedule);
    expect(order).toHaveLength(365);
    expect(order.slice(80)).not.toContain(gone);
    expect(order.slice(80)).not.toContain(pastGone);
  });

  it('never changes today or earlier, even if their song was removed', () => {
    const first = plan({ pool }).schedule;
    const gone = first[LAUNCH];
    const known = new Set(pool.filter((id) => id !== gone));
    const result = plan({ pool: [...known], known, existing: first, today: LAUNCH });
    expect(result.schedule[LAUNCH]).toBe(gone);
    // Its next turn, in the second pass, is planned again.
    const nextTurn = Object.keys(first)
      .sort()
      .find((d) => d > LAUNCH && first[d] === gone);
    expect(result.replanned[0]).toBe(nextTurn);
    expect(Object.values(result.schedule).filter((id) => id === gone)).toHaveLength(1);
  });

  it('copes with a pool smaller than the gap', () => {
    const small = ids(5);
    const order = inOrder(plan({ pool: small, through: addDays(LAUNCH, 49) }).schedule);
    for (let start = 0; start + 5 <= order.length; start += 5) {
      expect(new Set(order.slice(start, start + 5)).size).toBe(5);
    }
    // The gap can't be met, so each pass opens with whatever played longest ago.
    expect(shortestGap(order)).toBeGreaterThanOrEqual(5);
  });

  it('refuses an empty pool', () => {
    expect(() => plan({ pool: [] })).toThrow(/empty/);
  });
});

describe('randomForDate', () => {
  it('is stable and spread out', () => {
    expect(randomForDate('2026-12-14')).toBe(randomForDate('2026-12-14'));
    const values = Array.from({ length: 365 }, (_, i) => randomForDate(addDays(LAUNCH, i)));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean).toBeGreaterThan(0.4);
    expect(mean).toBeLessThan(0.6);
  });
});
