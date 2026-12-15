import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAILY_MAX_TIER, DAILY_MIN_GAP_DAYS, DAILY_TZ, LAUNCH_DATE } from '../config';
import { addDays, dateKeyIn } from '../game/dates';
import { isDailySchedule, type Song } from './schema';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const tiers = new Map((read('../../public/data/songs.json') as Song[]).map((s) => [s.id, s.tier]));
const songs = new Set(tiers.keys());
const daily = read('../../public/data/daily.json');

describe('public/data/daily.json', () => {
  if (!isDailySchedule(daily)) throw new Error('daily.json has the wrong shape');
  const dates = Object.keys(daily.days).sort();
  const order = dates.map((d) => daily.days[d]);

  it('runs day by day from the launch date for at least a year', () => {
    expect(dates[0]).toBe(LAUNCH_DATE);
    dates.forEach((date, i) => expect(date).toBe(addDays(LAUNCH_DATE, i)));
    expect(dates.length).toBeGreaterThanOrEqual(365);
  });

  // Past days keep their song even if it's later removed, so only upcoming days are checked.
  // If this fails, a scheduled song was removed: run `npm run songs:daily` to plan those days again.
  it('has every song from today on in songs.json', () => {
    const today = dateKeyIn(DAILY_TZ);
    for (const date of dates.filter((d) => d >= today)) {
      expect(songs.has(daily.days[date]), `${date}: ${daily.days[date]}`).toBe(true);
    }
  });

  it(`only schedules tier 1–${DAILY_MAX_TIER} songs from today on`, () => {
    const today = dateKeyIn(DAILY_TZ);
    for (const date of dates.filter((d) => d >= today)) {
      const tier = tiers.get(daily.days[date]) ?? Infinity;
      expect(tier, `${date}: ${daily.days[date]}`).toBeLessThanOrEqual(DAILY_MAX_TIER);
    }
  });

  it(`never repeats a song within ${DAILY_MIN_GAP_DAYS} days`, () => {
    const last = new Map<string, number>();
    order.forEach((id, day) => {
      const prev = last.get(id);
      if (prev !== undefined) expect(day - prev, id).toBeGreaterThanOrEqual(DAILY_MIN_GAP_DAYS);
      last.set(id, day);
    });
  });
});
