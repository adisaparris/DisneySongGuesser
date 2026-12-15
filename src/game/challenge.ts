/**
 * Challenge links, #/c/<code>. The code carries what a friend needs to play
 * the same round (the song, the mode, and the round's conditions: starting
 * chapter, last chapter and clip start), plus the sender's result and,
 * if they gave one, their name.
 *
 * A code is base64url of an envelope that every version keeps: a version
 * byte, a 4-byte salt, then the JSON and a 2-byte checksum (of the version
 * and the JSON), each byte XORed against a stream seeded by the salt. The
 * salt makes every link different and the scrambling hides the song ID, so
 * the answer can't be read off the link. The checksum turns a link damaged in
 * copying into an error rather than a different challenge, and tells a link
 * from a newer version apart from a damaged one. It's obfuscation, not
 * security: nothing in a link is secret, it just mustn't give the song away
 * at a glance.
 */
import { APP_NAME, LADDER, PREVIEW_LENGTH_S } from '../config';
import { isDateKey, type DateKey } from './dates';
import { formatSeconds } from './ladder';
import { LAST_CHAPTER, newRound, type RoundState } from './round';

/** The payload format written today. A later version should keep reading this one. */
export const CHALLENGE_VERSION = 1;
/** Longest sender name, in characters. */
export const NAME_MAX = 24;
/** Anything longer than this isn't one of our codes. */
const CODE_MAX = 600;

/** Which game the challenge came from: it decides what the friend names. */
export type ChallengeMode = 'song' | 'movie' | 'daily';
const MODES: readonly string[] = ['song', 'movie', 'daily'];

export type Challenge = {
  songId: string;
  mode: ChallengeMode;
  /** Daily challenges only: the puzzle's date. */
  date?: DateKey;
  firstChapter: number;
  lastChapter: number;
  /** Where the clips start, when the sender's round had a random start (Expert). */
  offset?: number;
  /** The chapter the sender named it on (0-based), or null if they missed. */
  result: number | null;
  /** The sender's name, if they gave one. */
  name?: string;
};

export type DecodedChallenge =
  | { ok: true; challenge: Challenge }
  /** "invalid": not a challenge code, or damaged. "version": made by another version of the app. */
  | { ok: false; reason: 'invalid' | 'version' };

/** The JSON inside a code, with short keys to keep links short. */
type Wire = {
  s: string;
  m: ChallengeMode;
  d?: string;
  f: number;
  l: number;
  o?: number;
  /** -1 for a miss. */
  r: number;
  n?: string;
};

const SONG_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INVALID: DecodedChallenge = { ok: false, reason: 'invalid' };

/** Tidies a typed name: trimmed, single spaces, no control characters, at most NAME_MAX characters. */
export function cleanName(raw: string): string {
  const tidy = raw
    .replace(/\s+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim();
  return Array.from(tidy).slice(0, NAME_MAX).join('').trim();
}

/** mulberry32, one byte per step: the same salt always gives the same stream. */
function keystream(salt: number, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let a = salt >>> 0;
  for (let i = 0; i < length; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = (t ^ (t >>> 14)) & 0xff;
  }
  return out;
}

/** FNV-1a of the version byte and the payload, folded to 16 bits. */
function checksum(version: number, payload: Uint8Array): number {
  let h = 0x811c9dc5;
  for (const b of [version, ...payload]) h = Math.imul(h ^ b, 0x01000193);
  return (h ^ (h >>> 16)) & 0xffff;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return null;
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** A fresh salt for a new link. */
export function randomSalt(random: () => number = Math.random): number {
  return Math.floor(random() * 2 ** 32) >>> 0;
}

/**
 * Wraps a payload in the envelope every version shares. encodeChallenge uses
 * it; tests use it to make links from other versions, or with odd payloads.
 */
export function sealPayload(version: number, payload: unknown, salt: number): string {
  return sealBytes(version, new TextEncoder().encode(JSON.stringify(payload)), salt);
}

/**
 * The envelope around raw bytes, with a valid checksum whatever they hold.
 * Tests use it to seal text that isn't UTF-8 or JSON.
 */
export function sealBytes(version: number, json: Uint8Array, salt: number): string {
  const sum = checksum(version, json);
  const plain = new Uint8Array([...json, sum >>> 8, sum & 0xff]);
  const stream = keystream(salt, plain.length);
  const bytes = new Uint8Array(5 + plain.length);
  bytes[0] = version & 0xff;
  bytes[1] = (salt >>> 24) & 0xff;
  bytes[2] = (salt >>> 16) & 0xff;
  bytes[3] = (salt >>> 8) & 0xff;
  bytes[4] = salt & 0xff;
  for (let i = 0; i < plain.length; i++) bytes[5 + i] = plain[i] ^ stream[i];
  return toBase64Url(bytes);
}

/** Opens the envelope: the version and the payload's JSON text, or null if it's damaged. */
function openPayload(code: string): { version: number; json: string } | null {
  const trimmed = code.trim();
  if (trimmed.length > CODE_MAX) return null;
  const bytes = fromBase64Url(trimmed);
  // Version, salt, at least "{}" and the checksum.
  if (!bytes || bytes.length < 9) return null;
  const version = bytes[0];
  const salt = ((bytes[1] << 24) | (bytes[2] << 16) | (bytes[3] << 8) | bytes[4]) >>> 0;
  const body = bytes.subarray(5);
  const stream = keystream(salt, body.length);
  const plain = body.map((b, i) => b ^ stream[i]);
  const json = plain.subarray(0, -2);
  const sum = (plain[plain.length - 2] << 8) | plain[plain.length - 1];
  if (checksum(version, json) !== sum) return null;
  try {
    return { version, json: new TextDecoder('utf-8', { fatal: true }).decode(json) };
  } catch {
    return null;
  }
}

export function encodeChallenge(challenge: Challenge, salt: number = randomSalt()): string {
  const name = challenge.name === undefined ? '' : cleanName(challenge.name);
  const wire: Wire = {
    s: challenge.songId,
    m: challenge.mode,
    ...(challenge.date === undefined ? {} : { d: challenge.date }),
    f: challenge.firstChapter,
    l: challenge.lastChapter,
    ...(challenge.offset === undefined ? {} : { o: Math.round(challenge.offset * 100) / 100 }),
    r: challenge.result ?? -1,
    ...(name ? { n: name } : {}),
  };
  return sealPayload(CHALLENGE_VERSION, wire, salt);
}

const isChapter = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= LAST_CHAPTER;

/** Checks a decoded payload and turns it back into a Challenge, or null if anything is off. */
function fromWire(value: unknown): Challenge | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const w = value as Record<string, unknown>;
  if (typeof w.s !== 'string' || w.s.length > 100 || !SONG_ID.test(w.s)) return null;
  if (typeof w.m !== 'string' || !MODES.includes(w.m)) return null;
  const mode = w.m as ChallengeMode;
  if (!isChapter(w.f) || !isChapter(w.l) || w.f > w.l) return null;
  const result = w.r;
  if (typeof result !== 'number' || !Number.isInteger(result)) return null;
  if (result !== -1 && (result < w.f || result > w.l)) return null;
  // A daily challenge names its day; the others don't have one.
  if (mode === 'daily' ? !isDateKey(w.d) : w.d !== undefined) return null;
  const offset = w.o;
  if (
    offset !== undefined &&
    (typeof offset !== 'number' ||
      !Number.isFinite(offset) ||
      offset < 0 ||
      offset > PREVIEW_LENGTH_S)
  )
    return null;
  if (w.n !== undefined && (typeof w.n !== 'string' || !w.n || cleanName(w.n) !== w.n)) return null;
  return {
    songId: w.s,
    mode,
    ...(mode === 'daily' ? { date: w.d as DateKey } : {}),
    firstChapter: w.f,
    lastChapter: w.l,
    ...(offset === undefined ? {} : { offset }),
    result: result === -1 ? null : result,
    ...(w.n === undefined ? {} : { name: w.n }),
  };
}

export function decodeChallenge(code: string): DecodedChallenge {
  const opened = openPayload(code);
  if (!opened) return INVALID;
  if (opened.version !== CHALLENGE_VERSION) return { ok: false, reason: 'version' };
  let payload: unknown;
  try {
    payload = JSON.parse(opened.json);
  } catch {
    return INVALID;
  }
  const challenge = fromWire(payload);
  return challenge ? { ok: true, challenge } : INVALID;
}

/** The challenge a finished round makes. */
export function challengeFromRound(
  round: RoundState,
  mode: ChallengeMode,
  extra: { date?: DateKey; name?: string } = {},
): Challenge {
  const name = extra.name === undefined ? '' : cleanName(extra.name);
  return {
    songId: round.songId,
    mode,
    ...(mode === 'daily' && extra.date ? { date: extra.date } : {}),
    firstChapter: round.firstChapter,
    lastChapter: round.lastChapter,
    ...(round.offset === undefined ? {} : { offset: round.offset }),
    result: round.status === 'won' ? round.chapter : null,
    ...(name ? { name } : {}),
  };
}

/** The friend's round: the same song, starting chapter, last chapter and clip start. */
export function roundFromChallenge(challenge: Challenge): RoundState {
  return newRound(challenge.songId, {
    firstChapter: challenge.firstChapter,
    lastChapter: challenge.lastChapter,
    offset: challenge.offset,
  });
}

/** How the sender is named in sentences. */
export function senderName(challenge: Pick<Challenge, 'name'>): string {
  return challenge.name || 'Your friend';
}

/** "A challenge from Adisa", or "A challenge from a friend" without a name. */
export function challengeTitle(challenge: Pick<Challenge, 'name'>): string {
  return `A challenge from ${challenge.name || 'a friend'}`;
}

const at = (chapter: number) => formatSeconds(LADDER[chapter]);

const subject = (mode: ChallengeMode) =>
  mode === 'movie' ? 'this song’s movie' : mode === 'daily' ? 'the Daily Song' : 'this song';

/** What the sender's link says, e.g. "I got this song at 0.5 s on Disney Guessdle. Can you beat that?" */
export function challengeMessage(challenge: Challenge, url: string): string {
  const line =
    challenge.result === null
      ? `I didn’t get ${subject(challenge.mode)} on ${APP_NAME}. Can you?`
      : `I got ${subject(challenge.mode)} at ${at(challenge.result)} on ${APP_NAME}. Can you beat that?`;
  return `${line}\n${url}`;
}

/** The friend's first sight of the challenge, before they play. */
export function challengeIntro(challenge: Challenge): string {
  const who = senderName(challenge);
  return challenge.result === null
    ? `${who} didn’t get this one. Can you?`
    : `${who} got it at ${at(challenge.result)}. Can you beat that?`;
}

export type Comparison = {
  /** Who did better, from the friend's side. */
  outcome: 'you' | 'them' | 'tie' | 'neither';
  headline: string;
  /** e.g. "Adisa got it at 0.5 s. You got it at 2 s." */
  detail: string;
};

/** Compares the sender's result with the friend's: a lower chapter wins, a miss loses. */
export function compareResults(challenge: Challenge, yours: number | null): Comparison {
  const who = senderName(challenge);
  const theirs = challenge.result;
  const detail = [
    theirs === null ? `${who} didn’t get it.` : `${who} got it at ${at(theirs)}.`,
    yours === null ? 'You didn’t get it.' : `You got it at ${at(yours)}.`,
  ].join(' ');
  if (theirs === null && yours === null)
    return { outcome: 'neither', headline: 'Nobody got this one.', detail };
  if (theirs === yours) return { outcome: 'tie', headline: 'It’s a tie.', detail };
  const youWin = theirs === null || (yours !== null && yours < theirs);
  return youWin
    ? { outcome: 'you', headline: 'You win!', detail }
    : { outcome: 'them', headline: `${who} wins this one.`, detail };
}
