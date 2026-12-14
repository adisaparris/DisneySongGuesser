/**
 * Calendar dates as "YYYY-MM-DD" strings, and the moment a day starts in a
 * given time zone. The daily schedule is keyed by these dates.
 *
 * Shared with scripts/ (run directly by Node), so this file has no imports.
 */

/** A calendar date, "YYYY-MM-DD". */
export type DateKey = string;

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parse(key: DateKey): number {
  const m = DATE_KEY.exec(key);
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${key}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function format(utcMs: number): DateKey {
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function isDateKey(value: unknown): value is DateKey {
  if (typeof value !== 'string' || !DATE_KEY.test(value)) return false;
  return format(parse(value)) === value;
}

export function addDays(key: DateKey, days: number): DateKey {
  return format(parse(key) + days * DAY_MS);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: DateKey, to: DateKey): number {
  return Math.round((parse(to) - parse(from)) / DAY_MS);
}

type Clock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function wallClock(timeZone: string, instant: Date): Clock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** The calendar date at `instant` in `timeZone`. */
export function dateKeyIn(timeZone: string, instant: Date = new Date()): DateKey {
  const c = wallClock(timeZone, instant);
  return format(Date.UTC(c.year, c.month - 1, c.day));
}

/** How far `timeZone`'s clock is ahead of UTC at `instant`, in ms. */
function offsetAt(timeZone: string, instant: Date): number {
  const c = wallClock(timeZone, instant);
  const asUtc = Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant `date` begins (00:00) in `timeZone`. */
export function startOfDay(timeZone: string, date: DateKey): Date {
  const midnightUtc = parse(date);
  // Guess with the offset at UTC midnight, then correct it once in case a
  // daylight-saving change falls in between.
  const guess = midnightUtc - offsetAt(timeZone, new Date(midnightUtc));
  return new Date(midnightUtc - offsetAt(timeZone, new Date(guess)));
}

/** "December 14, 2026", in the reader's own language. */
export function longDate(date: DateKey): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** The instant the day after `instant`'s date begins in `timeZone`. */
export function nextMidnight(timeZone: string, instant: Date = new Date()): Date {
  return startOfDay(timeZone, addDays(dateKeyIn(timeZone, instant), 1));
}
