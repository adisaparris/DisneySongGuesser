/**
 * Plans the Daily Song: which song plays on each date.
 *
 * - Every song in the pool plays once before any song comes back (a shuffle
 *   bag), and a song never returns within `minGap` days.
 * - Days already scheduled are kept, so adding songs later never changes them.
 *   The one exception: a future day whose song has been removed from the list
 *   is planned again, along with every day after it.
 * - Picks are seeded by the date, so rerunning on the same inputs gives the
 *   same schedule.
 */
import { addDays, type DateKey } from '../../src/game/dates.ts';

/** Date → song ID. */
export type Schedule = Record<DateKey, string>;

export type ScheduleInput = {
  /** The current schedule (empty on the first run). */
  existing: Schedule;
  /** Song IDs new days may use. */
  pool: readonly string[];
  /** Every song ID in songs.json; scheduled songs missing from it have been removed. */
  known: ReadonlySet<string>;
  /** Puzzle #1. */
  launch: DateKey;
  /** Days up to and including this one are never changed. */
  today: DateKey;
  /** Schedule up to and including this date. */
  through: DateKey;
  minGap: number;
};

export type ScheduleResult = {
  schedule: Schedule;
  /** Days added at the end. */
  added: number;
  /** Future days planned again because their song is gone (or the dates had a hole). */
  replanned: DateKey[];
};

/** A number in [0, 1) that depends only on the date. */
export function randomForDate(date: DateKey): number {
  // FNV-1a, then one round of mulberry32.
  let h = 0x811c9dc5;
  for (const ch of `aksb-daily:${date}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  let t = (h + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function extendSchedule(input: ScheduleInput): ScheduleResult {
  const { existing, pool, known, launch, today, through, minGap } = input;
  if (pool.length === 0) throw new Error('The daily pool is empty.');

  // Keep the existing days, which must run without a gap from launch, up to
  // the first future day whose song has been removed.
  const dates = Object.keys(existing)
    .filter((d) => d >= launch)
    .sort();
  const kept: [DateKey, string][] = [];
  let expected = launch;
  for (const date of dates) {
    const id = existing[date];
    if (date !== expected || (date > today && !known.has(id))) break;
    kept.push([date, id]);
    expected = addDays(date, 1);
  }
  const replanned = dates.slice(kept.length);

  // Rebuild the bag. A new pass always opens with a song from the last one
  // (the last pass held every song), so the first repeat marks where it began.
  let bag = new Set<string>();
  const lastDay = new Map<string, number>();
  kept.forEach(([, id], day) => {
    if (bag.has(id)) bag = new Set();
    bag.add(id);
    lastDay.set(id, day);
  });

  const schedule: Schedule = Object.fromEntries(kept);
  let added = 0;
  for (let day = kept.length, date = addDays(launch, day); date <= through;) {
    let remaining = pool.filter((id) => !bag.has(id));
    if (remaining.length === 0) {
      bag = new Set();
      remaining = [...pool];
    }
    const rested = remaining.filter((id) => day - (lastDay.get(id) ?? -Infinity) >= minGap);
    // With a pool too small for the gap, fall back to whatever played longest ago.
    const oldest = Math.min(...remaining.map((id) => lastDay.get(id) ?? -Infinity));
    const choices =
      rested.length > 0
        ? rested
        : remaining.filter((id) => (lastDay.get(id) ?? -Infinity) === oldest);
    const id = choices[Math.floor(randomForDate(date) * choices.length)];

    schedule[date] = id;
    bag.add(id);
    lastDay.set(id, day);
    added++;
    day++;
    date = addDays(date, 1);
  }

  return { schedule, added, replanned };
}
