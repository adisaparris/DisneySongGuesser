/**
 * public/data/songs.json → public/data/daily.json, the Daily Song for each date.
 *
 *   npm run songs:daily                       # schedules through today + DAILY_DAYS_AHEAD
 *   npm run songs:daily -- --today 2027-06-01 # pretend it's another day
 *
 * Days already in daily.json are kept, so rerunning (say, after adding songs)
 * only adds days at the end. See scripts/lib/schedule.ts for the rules.
 * .github/workflows/refresh-daily.yml runs it on the 1st of each month and
 * deploys, so the schedule always runs about a year ahead. It never prints
 * song titles, so it doesn't spoil upcoming days.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DAILY_DAYS_AHEAD,
  DAILY_MAX_TIER,
  DAILY_MIN_GAP_DAYS,
  DAILY_TZ,
  LAUNCH_DATE,
} from '../src/config.ts';
import { isDailySchedule, type DailySchedule, type Song } from '../src/data/schema.ts';
import { addDays, dateKeyIn, daysBetween, isDateKey } from '../src/game/dates.ts';
import { extendSchedule } from './lib/schedule.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SONGS_PATH = join(ROOT, 'public/data/songs.json');
const DAILY_PATH = join(ROOT, 'public/data/daily.json');

function todayArg(): string {
  const i = process.argv.indexOf('--today');
  if (i === -1) return dateKeyIn(DAILY_TZ);
  const value = process.argv[i + 1];
  if (!isDateKey(value)) throw new Error(`--today needs a YYYY-MM-DD date, not ${value}`);
  return value;
}

const songs = JSON.parse(readFileSync(SONGS_PATH, 'utf8')) as Song[];
const pool = songs.filter((s) => s.tier <= DAILY_MAX_TIER).map((s) => s.id);

let existing: DailySchedule = { days: {} };
if (existsSync(DAILY_PATH)) {
  const raw: unknown = JSON.parse(readFileSync(DAILY_PATH, 'utf8'));
  if (!isDailySchedule(raw))
    throw new Error(`${DAILY_PATH} isn't a valid schedule; fix or delete it.`);
  existing = raw;
}

const today = todayArg();
const from = today > LAUNCH_DATE ? today : LAUNCH_DATE;
const through = addDays(from, DAILY_DAYS_AHEAD);
const { schedule, added, replanned } = extendSchedule({
  existing: existing.days,
  pool,
  known: new Set(songs.map((s) => s.id)),
  launch: LAUNCH_DATE,
  today,
  through,
  minGap: DAILY_MIN_GAP_DAYS,
});

const out: DailySchedule = { days: schedule };
writeFileSync(DAILY_PATH, `${JSON.stringify(out, null, 2)}\n`);

const dates = Object.keys(schedule).sort();
const last = dates.at(-1) ?? LAUNCH_DATE;
console.log(
  `daily.json: ${dates.length} days, #1 on ${LAUNCH_DATE} to #${dates.length} on ${last}, ` +
    `from ${pool.length} tier 1–${DAILY_MAX_TIER} songs.`,
);
console.log(`Added ${added} day(s). Today in ${DAILY_TZ} is ${today}.`);
if (replanned.length > 0) {
  console.log(
    `Planned ${replanned.length} future day(s) again from ${replanned[0]}, because a song on ` +
      'them is no longer in songs.json.',
  );
}
if (schedule[today] && !songs.some((s) => s.id === schedule[today])) {
  console.warn("Warning: today's song is no longer in songs.json, so today's puzzle won't load.");
}
console.log(`Run this again within ${daysBetween(today, last)} days to keep it going.`);
