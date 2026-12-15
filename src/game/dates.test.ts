import { afterEach, describe, expect, it } from 'vitest';
import {
  addDays,
  dateKeyIn,
  daysBetween,
  isDateKey,
  longDate,
  nextMidnight,
  startOfDay,
} from './dates';

const CHICAGO = 'America/Chicago';

describe('date keys', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('counts the days between two dates', () => {
    expect(daysBetween('2026-12-14', '2026-12-14')).toBe(0);
    expect(daysBetween('2026-12-14', '2027-12-14')).toBe(365);
    expect(daysBetween('2027-12-14', '2026-12-14')).toBe(-365);
    // Daylight saving doesn't matter: these are calendar days.
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
  });

  it('accepts only real dates', () => {
    expect(isDateKey('2026-12-14')).toBe(true);
    expect(isDateKey('2027-02-30')).toBe(false);
    expect(isDateKey('2026-1-4')).toBe(false);
    expect(isDateKey(20261214)).toBe(false);
  });
});

describe('days in a time zone', () => {
  it('changes date at midnight Central, not midnight UTC', () => {
    // 23:59:59 CST on the 14th is already the 15th in UTC.
    expect(dateKeyIn(CHICAGO, new Date('2026-12-15T05:59:59Z'))).toBe('2026-12-14');
    expect(dateKeyIn(CHICAGO, new Date('2026-12-15T06:00:00Z'))).toBe('2026-12-15');
    // In summer Central is UTC-5.
    expect(dateKeyIn(CHICAGO, new Date('2027-07-01T04:59:59Z'))).toBe('2027-06-30');
    expect(dateKeyIn(CHICAGO, new Date('2027-07-01T05:00:00Z'))).toBe('2027-07-01');
  });

  it('finds when a day starts, either side of a daylight-saving change', () => {
    expect(startOfDay(CHICAGO, '2026-12-15').toISOString()).toBe('2026-12-15T06:00:00.000Z');
    expect(startOfDay(CHICAGO, '2027-03-14').toISOString()).toBe('2027-03-14T06:00:00.000Z');
    expect(startOfDay(CHICAGO, '2027-03-15').toISOString()).toBe('2027-03-15T05:00:00.000Z');
    expect(startOfDay(CHICAGO, '2027-11-07').toISOString()).toBe('2027-11-07T05:00:00.000Z');
    expect(startOfDay(CHICAGO, '2027-11-08').toISOString()).toBe('2027-11-08T06:00:00.000Z');
  });

  it('gives the next midnight', () => {
    expect(nextMidnight(CHICAGO, new Date('2026-12-14T18:00:00Z')).toISOString()).toBe(
      '2026-12-15T06:00:00.000Z',
    );
    // Late evening Central, already the next day in UTC.
    expect(nextMidnight(CHICAGO, new Date('2026-12-15T05:30:00Z')).toISOString()).toBe(
      '2026-12-15T06:00:00.000Z',
    );
    // The spring-forward day is 23 hours long.
    expect(nextMidnight(CHICAGO, new Date('2027-03-14T12:00:00Z')).toISOString()).toBe(
      '2027-03-15T05:00:00.000Z',
    );
  });
});

describe('longDate', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });

  // The two time zones furthest apart: a date shouldn't slip a day in either.
  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC'])(
    'keeps the same day in %s',
    (zone) => {
      process.env.TZ = zone;
      for (const date of ['2026-12-14', '2027-01-01', '2028-02-29']) {
        const [year, , day] = date.split('-').map(Number);
        const text = longDate(date);
        expect(text, `${zone} ${date}`).toMatch(new RegExp(`\\b${day}\\b`));
        expect(text, `${zone} ${date}`).toContain(String(year));
      }
    },
  );
});
