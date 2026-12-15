import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import {
  challengeFromRound,
  challengeIntro,
  challengeMessage,
  challengeTitle,
  cleanName,
  compareResults,
  decodeChallenge,
  encodeChallenge,
  NAME_MAX,
  randomSalt,
  sealBytes,
  sealPayload,
  roundFromChallenge,
  type Challenge,
} from './challenge';
import { newRound, type RoundState } from './round';

const songs = JSON.parse(
  readFileSync(new URL('../../public/data/songs.json', import.meta.url), 'utf8'),
) as Song[];

const S = ' '; // formatSeconds joins the number and "s" with a no-break space

const base: Challenge = {
  songId: 'let-it-go-2013',
  mode: 'song',
  firstChapter: 0,
  lastChapter: 4,
  result: 1,
};

const roundTrip = (c: Challenge, salt?: number) => decodeChallenge(encodeChallenge(c, salt));

/** The raw bytes of a code, to tamper with. */
const bytesOf = (code: string) =>
  Uint8Array.from(
    atob(code.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - (code.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );
const codeOf = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

describe('encodeChallenge and decodeChallenge', () => {
  it.each<[string, Challenge]>([
    ['a song with a name', { ...base, name: 'Adisa' }],
    ['a miss, no name', { ...base, result: null }],
    ['a movie round', { ...base, songId: 'evermore-2017', mode: 'movie', result: 4 }],
    ['a daily round', { ...base, mode: 'daily', date: '2026-12-14', result: 0 }],
    [
      'an Impossible round with a random start and a later first chapter',
      { ...base, firstChapter: 1, lastChapter: 2, offset: 12.25, result: 2 },
    ],
    ['a name with accents and emoji', { ...base, name: 'Zoë 🎵 Ng' }],
  ])('round-trips %s', (_, challenge) => {
    expect(roundTrip(challenge)).toEqual({ ok: true, challenge });
  });

  it('round-trips every song in the songbook, in every mode', () => {
    for (const s of songs) {
      for (const mode of ['song', 'movie', 'daily'] as const) {
        const challenge: Challenge = {
          ...base,
          songId: s.id,
          mode,
          ...(mode === 'daily' ? { date: '2027-03-01' } : {}),
        };
        expect(roundTrip(challenge)).toEqual({ ok: true, challenge });
      }
    }
  });

  it('makes URL-safe codes that never show the song, even when base64-decoded', () => {
    for (const s of songs) {
      const code = encodeChallenge({ ...base, songId: s.id, name: 'Adisa' });
      expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
      const raw = String.fromCharCode(...bytesOf(code));
      for (const word of s.id.split('-').filter((w) => w.length >= 4)) {
        expect(code.toLowerCase()).not.toContain(word);
        expect(raw.toLowerCase()).not.toContain(word);
      }
      expect(raw).not.toContain('Adisa');
    }
  });

  it('gives each link its own code through the salt', () => {
    expect(encodeChallenge(base, 1)).toBe(encodeChallenge(base, 1));
    expect(encodeChallenge(base, 1)).not.toBe(encodeChallenge(base, 2));
    const codes = new Set(Array.from({ length: 20 }, () => encodeChallenge(base)));
    expect(codes.size).toBe(20);
    expect(randomSalt(() => 0)).toBe(0);
    expect(randomSalt(() => 0.999999999)).toBeLessThan(2 ** 32);
  });

  it('keeps links short', () => {
    const longest = songs.reduce((a, s) => (s.id.length > a.length ? s.id : a), '');
    const code = encodeChallenge({
      ...base,
      songId: longest,
      mode: 'daily',
      date: '2026-12-14',
      offset: 21.37,
      name: 'x'.repeat(NAME_MAX),
    });
    expect(code.length).toBeLessThan(200);
  });

  it('rounds the clip start to hundredths', () => {
    const r = roundTrip({ ...base, offset: 7.123456 });
    expect(r.ok && r.challenge.offset).toBe(7.12);
  });

  it('tidies the name and leaves out an empty one', () => {
    const named = (name: string) => {
      const r = roundTrip({ ...base, name });
      return r.ok ? r.challenge.name : 'not ok';
    };
    expect(named('  Adisa \n  P ')).toBe('Adisa P');
    expect(named('   ')).toBeUndefined();
    expect(named('a'.repeat(40))).toBe('a'.repeat(NAME_MAX));
  });
});

describe('decodeChallenge on bad links', () => {
  const good = encodeChallenge({ ...base, name: 'Adisa' }, 12345);

  it.each([
    ['empty', ''],
    ['plain words', 'hello there'],
    ['not base64url', 'abc$%^'],
    ['too short', 'AQID'],
    ['cut off when copied', good.slice(0, -4)],
    ['cut in half', good.slice(0, good.length / 2)],
    ['far too long', 'A'.repeat(5000)],
    [
      'base64 of plain JSON',
      codeOf(new TextEncoder().encode(JSON.stringify({ s: 'let-it-go-2013' }))),
    ],
    ['one character, which no base64 decoder accepts', 'A'],
    ['sealed bytes that are not UTF-8', sealBytes(1, new Uint8Array([0xff, 0xfe, 0x7b]), 5)],
    ['sealed text that is not JSON', sealBytes(1, new TextEncoder().encode('not json'), 5)],
  ])('rejects a code that is %s', (_, code) => {
    expect(decodeChallenge(code)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects a code with a character changed, rather than reading a different challenge', () => {
    // Every position but the last, whose low bits can be padding.
    for (let i = 1; i < good.length - 1; i++) {
      for (const c of ['A', 'x', '9', '-']) {
        if (good[i] === c) continue;
        const changed = good.slice(0, i) + c + good.slice(i + 1);
        expect(decodeChallenge(changed), `position ${i} → ${c}`).toEqual({
          ok: false,
          reason: 'invalid',
        });
      }
    }
  });

  it('accepts a code with spaces around it', () => {
    expect(decodeChallenge(`  ${good}\n`).ok).toBe(true);
  });

  it('says when a link comes from another version of the app', () => {
    const later = sealPayload(2, { song: 'let-it-go-2013', anything: ['new'] }, 99);
    expect(decodeChallenge(later)).toEqual({ ok: false, reason: 'version' });
    // A damaged link never passes for one from another version.
    const bytes = bytesOf(good);
    for (const v of [0, 2, 3, 200]) {
      bytes[0] = v;
      expect(decodeChallenge(codeOf(bytes))).toEqual({ ok: false, reason: 'invalid' });
    }
  });

  it.each([
    ['a number', 42],
    ['an array', [1, 2]],
    ['null', null],
    ['an empty object', {}],
    ['a payload with a field missing', { s: 'let-it-go-2013', m: 'song', f: 0, l: 4 }],
  ])('rejects a well-sealed payload that is %s', (_, payload) => {
    expect(decodeChallenge(sealPayload(1, payload, 7))).toEqual({ ok: false, reason: 'invalid' });
  });

  it.each<[string, Partial<Challenge> & Record<string, unknown>]>([
    ['a song ID that is not one of ours', { songId: 'Let It Go!' }],
    ['an unknown mode', { mode: 'karaoke' as never }],
    ['a first chapter after the last', { firstChapter: 3, lastChapter: 1, result: 3 }],
    ['a chapter off the ladder', { lastChapter: 7 }],
    ['a result before the first chapter', { firstChapter: 2, result: 1 }],
    ['a result after the last chapter', { lastChapter: 2, result: 3 }],
    ['a fractional result', { result: 1.5 }],
    ['a daily round without a date', { mode: 'daily' }],
    ['a daily round with a bad date', { mode: 'daily', date: '2026-02-30' as never }],
    ['a date on a non-daily round', { date: '2026-12-14' as never }],
    ['a clip start past the preview', { offset: 45 }],
    ['a negative clip start', { offset: -1 }],
  ])('rejects %s', (_, change) => {
    expect(roundTrip({ ...base, ...change } as Challenge)).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
});

describe('challengeFromRound and roundFromChallenge', () => {
  const finished = (status: 'won' | 'lost', chapter: number, extra: Partial<RoundState> = {}) => ({
    ...newRound('evermore-2017', { firstChapter: 1, lastChapter: 2, offset: 9.5 }),
    status,
    chapter,
    ...extra,
  });

  it('records where the sender got it, and the round’s conditions', () => {
    expect(challengeFromRound(finished('won', 2), 'movie', { name: ' Adisa ' })).toEqual({
      songId: 'evermore-2017',
      mode: 'movie',
      firstChapter: 1,
      lastChapter: 2,
      offset: 9.5,
      result: 2,
      name: 'Adisa',
    });
  });

  it('records a miss as null and leaves out an empty name', () => {
    const c = challengeFromRound(finished('lost', 2), 'song', { name: '' });
    expect(c.result).toBeNull();
    expect(c).not.toHaveProperty('name');
  });

  it('only keeps a date for daily challenges', () => {
    const daily = { ...newRound('let-it-go-2013'), status: 'won' as const };
    expect(challengeFromRound(daily, 'daily', { date: '2026-12-14' }).date).toBe('2026-12-14');
    expect(challengeFromRound(daily, 'song', { date: '2026-12-14' })).not.toHaveProperty('date');
  });

  it('gives the friend the same round, fresh', () => {
    const sent = challengeFromRound(finished('won', 2), 'song');
    const decoded = decodeChallenge(encodeChallenge(sent));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(roundFromChallenge(decoded.challenge)).toEqual(
      newRound('evermore-2017', { firstChapter: 1, lastChapter: 2, offset: 9.5 }),
    );
    expect(roundFromChallenge(base)).toEqual(newRound('let-it-go-2013'));
  });
});

describe('challenge wording', () => {
  it('never names the song in the message', () => {
    for (const mode of ['song', 'movie', 'daily'] as const) {
      const text = challengeMessage({ ...base, mode }, 'https://example.test/#/c/abc');
      expect(text).not.toMatch(/let it go|frozen/i);
      expect(text.split('\n')[1]).toBe('https://example.test/#/c/abc');
    }
    expect(challengeMessage(base, 'u')).toBe(
      `I got this song at 0.5${S}s on Disney Guessdle. Can you beat that?\nu`,
    );
    expect(challengeMessage({ ...base, mode: 'movie', result: null }, 'u')).toBe(
      'I didn’t get this song’s movie on Disney Guessdle. Can you?\nu',
    );
    expect(challengeMessage({ ...base, mode: 'daily', date: '2026-12-14' }, 'u')).toMatch(
      /^I got the Daily Song at/,
    );
  });

  it('titles the challenge with the sender’s name, or “a friend”', () => {
    expect(challengeTitle({ name: 'Adisa' })).toBe('A challenge from Adisa');
    expect(challengeTitle({})).toBe('A challenge from a friend');
  });

  it('introduces the challenge with the sender’s result', () => {
    expect(challengeIntro({ ...base, name: 'Adisa' })).toBe(
      `Adisa got it at 0.5${S}s. Can you beat that?`,
    );
    expect(challengeIntro({ ...base, result: null })).toBe(
      'Your friend didn’t get this one. Can you?',
    );
  });
});

describe('compareResults', () => {
  const adisa = (result: number | null): Challenge => ({ ...base, result, name: 'Adisa' });

  it('says who got it sooner, as the plan words it', () => {
    expect(compareResults(adisa(1), 2)).toEqual({
      outcome: 'them',
      headline: 'Adisa wins this one.',
      detail: `Adisa got it at 0.5${S}s. You got it at 2${S}s.`,
    });
    expect(compareResults(adisa(2), 0)).toMatchObject({ outcome: 'you', headline: 'You win!' });
    expect(compareResults(adisa(3), 3)).toMatchObject({ outcome: 'tie', headline: 'It’s a tie.' });
  });

  it('counts a miss as losing to any win', () => {
    expect(compareResults(adisa(null), 4)).toEqual({
      outcome: 'you',
      headline: 'You win!',
      detail: `Adisa didn’t get it. You got it at 15${S}s.`,
    });
    expect(compareResults(adisa(4), null)).toMatchObject({ outcome: 'them' });
    expect(compareResults(adisa(null), null)).toEqual({
      outcome: 'neither',
      headline: 'Nobody got this one.',
      detail: 'Adisa didn’t get it. You didn’t get it.',
    });
  });

  it('calls a nameless sender “Your friend”', () => {
    expect(compareResults({ ...base, result: 0 }, 1).headline).toBe('Your friend wins this one.');
  });
});

describe('cleanName', () => {
  it('drops control characters and squeezes spaces', () => {
    expect(cleanName('\u0000Ad\u0007isa\t\tP')).toBe('Adisa P');
  });

  it('counts emoji as one character each', () => {
    expect(cleanName('🎵'.repeat(30))).toBe('🎵'.repeat(NAME_MAX));
  });
});
