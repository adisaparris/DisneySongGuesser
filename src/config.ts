/**
 * App-wide constants. Rename the app by changing APP_NAME; keep "Disney" out of it.
 */
export const APP_NAME = 'AK Songbook';

/**
 * The reveal ladder: how many seconds of the clip each chapter plays (chapters I–V).
 * Taken from SongSpot. Every step must fit inside a 30 s Apple preview.
 */
export const LADDER = [0.1, 0.5, 2, 8, 15] as const;

/** Roman numerals used to label the chapters on the ribbon. */
export const CHAPTER_NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

/** Below this many songs, the settings drawer warns that songs will come round again soon. */
export const SMALL_POOL = 10;

/** Apple's iTunes previews are 30-second excerpts. */
export const PREVIEW_LENGTH_S = 30;

/** The Daily Song resets at midnight in this IANA timezone (US Central). */
export const DAILY_TZ = 'America/Chicago';

/** Daily puzzle #1 falls on this date (YYYY-MM-DD in DAILY_TZ). */
export const LAUNCH_DATE = '2026-12-14';

/** The daily song comes from tiers 1–2 (scripts/build-daily.ts). */
export const DAILY_MAX_TIER = 2;

/**
 * There are fewer tier 1–2 songs than days in a year, so the daily cycles: every song plays once
 * before any comes back, and a song never returns within this many days.
 */
export const DAILY_MIN_GAP_DAYS = 120;

/** `npm run songs:daily` schedules this many days past today. */
export const DAILY_DAYS_AHEAD = 365;

/** Required on every page. The artwork comes from Apple too, so the credit names both. */
export const FOOTER_DISCLAIMER =
  'Fan-made game. Not affiliated with or endorsed by Disney. Song previews and artwork courtesy of Apple Music.';
