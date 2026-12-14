import { describe, expect, it } from 'vitest';
import { LADDER } from '../config';
import {
  chapterMarks,
  chapterName,
  formatSeconds,
  ribbonFraction,
  secondsInWords,
  skipGain,
} from './ladder';
import { newRound, roundReducer, type RoundEvent, type RoundState } from './round';

function run(state: RoundState, ...events: RoundEvent[]): RoundState {
  return events.reduce(roundReducer, state);
}
const skip: RoundEvent = { type: 'skip' };
const wrong: RoundEvent = { type: 'guess', text: 'Nope', correct: false };
const right: RoundEvent = { type: 'guess', text: 'Yes', correct: true };

describe('labels', () => {
  it('formats seconds and chapter names', () => {
    expect(formatSeconds(0.1)).toBe('0.1\u00a0s');
    expect(formatSeconds(15)).toBe('15\u00a0s');
    expect(chapterName(0)).toBe('Chapter I');
    expect(chapterName(4)).toBe('Chapter V');
  });

  it('says how much longer the next chapter is', () => {
    expect(skipGain(newRound('x'))).toBe(0.4);
    expect(skipGain(run(newRound('x'), skip, skip))).toBe(6);
    expect(skipGain(run(newRound('x'), skip, skip, skip, skip))).toBeNull();
  });
});

describe('secondsInWords', () => {
  it('says each chapter of the ladder in words', () => {
    expect(LADDER.map(secondsInWords)).toEqual([
      'a tenth of a second',
      'half a second',
      'two seconds',
      'eight seconds',
      'fifteen seconds',
    ]);
  });

  it('falls back to figures for lengths it has no words for', () => {
    expect(secondsInWords(0.3)).toBe('0.3\u00a0s');
  });
});

describe('chapterMarks', () => {
  it('marks the current chapter and locks the rest', () => {
    expect(chapterMarks(newRound('x'))).toEqual([
      'current',
      'locked',
      'locked',
      'locked',
      'locked',
    ]);
  });

  it('records misses, skips and the winning chapter', () => {
    expect(chapterMarks(run(newRound('x'), wrong, skip, right))).toEqual([
      'missed',
      'skipped',
      'won',
      'locked',
      'locked',
    ]);
  });

  it('marks every chapter used when the round is lost', () => {
    expect(chapterMarks(run(newRound('x'), skip, skip, skip, skip, wrong))).toEqual([
      'skipped',
      'skipped',
      'skipped',
      'skipped',
      'missed',
    ]);
  });

  it('shows chapters unlocked by a later starting clip, and stops at the last chapter', () => {
    expect(chapterMarks(newRound('x', { firstChapter: 1, lastChapter: 2 }))).toEqual([
      'free',
      'current',
      'locked',
    ]);
  });
});

describe('ribbonFraction', () => {
  it('gives each chapter an equal share of the ribbon', () => {
    expect(ribbonFraction(0)).toBe(0);
    expect(ribbonFraction(0.1)).toBeCloseTo(0.2);
    expect(ribbonFraction(0.3)).toBeCloseTo(0.3);
    expect(ribbonFraction(2)).toBeCloseTo(0.6);
    expect(ribbonFraction(15)).toBeCloseTo(1);
    expect(ribbonFraction(30)).toBe(1);
  });

  it('scales to a shorter ladder', () => {
    expect(ribbonFraction(0.5, 3)).toBeCloseTo(2 / 3);
    expect(ribbonFraction(2, 3)).toBeCloseTo(1);
  });
});
