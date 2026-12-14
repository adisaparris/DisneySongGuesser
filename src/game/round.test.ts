import { describe, expect, it } from 'vitest';
import {
  alreadyGuessed,
  clipSeconds,
  isFresh,
  isRoundState,
  newRound,
  roundReducer,
  score,
  settle,
  type RoundEvent,
  type RoundState,
} from './round';

function run(state: RoundState, ...events: RoundEvent[]): RoundState {
  return events.reduce(roundReducer, state);
}

const wrong = (text: string): RoundEvent => ({ type: 'guess', text, correct: false });
const right: RoundEvent = { type: 'guess', text: 'Let It Go', correct: true };

describe('round state machine', () => {
  it('starts idle on chapter I with a 0.1 s clip', () => {
    const r = newRound('let-it-go-2013');
    expect(r).toMatchObject({
      status: 'idle',
      chapter: 0,
      firstChapter: 0,
      lastChapter: 4,
      attempts: [],
    });
    expect(clipSeconds(r)).toBe(0.1);
  });

  it('goes idle → playing → guessing, and replays from guessing', () => {
    let r = run(newRound('x'), { type: 'play' });
    expect(r.status).toBe('playing');
    r = run(r, { type: 'clipEnded' });
    expect(r.status).toBe('guessing');
    r = run(r, { type: 'play' });
    expect(r.status).toBe('playing');
  });

  it('ignores a clip ending when nothing is playing', () => {
    const r = newRound('x');
    expect(run(r, { type: 'clipEnded' })).toBe(r);
  });

  it('wins on a right guess and scores the chapter number', () => {
    const r = run(newRound('x'), { type: 'play' }, { type: 'skip' }, { type: 'play' }, right);
    expect(r.status).toBe('won');
    expect(score(r)).toBe(2);
  });

  it('can be won before the clip is played', () => {
    expect(run(newRound('x'), right).status).toBe('won');
  });

  it('unlocks the next chapter on a wrong guess or a skip', () => {
    const r = run(newRound('x'), { type: 'play' }, wrong('Into the Unknown'), { type: 'skip' });
    expect(r.status).toBe('idle');
    expect(r.chapter).toBe(2);
    expect(clipSeconds(r)).toBe(2);
    expect(r.attempts).toEqual([{ kind: 'guess', text: 'Into the Unknown' }, { kind: 'skip' }]);
  });

  it('loses after missing the last chapter', () => {
    const skip: RoundEvent = { type: 'skip' };
    const r = run(newRound('x'), skip, skip, skip, skip, wrong('Some Other Song'));
    expect(r.status).toBe('lost');
    expect(r.chapter).toBe(4);
    expect(r.attempts).toHaveLength(5);
    expect(score(r)).toBeNull();
  });

  it('ignores every event once the round is over', () => {
    const won = run(newRound('x'), right);
    expect(run(won, { type: 'skip' }, { type: 'play' }, wrong('Nope'))).toBe(won);
  });

  it('does not charge for the same wrong guess twice', () => {
    const once = run(newRound('x'), wrong('Into the Unknown'));
    const twice = run(once, wrong('into the unknown!'));
    expect(twice).toBe(once);
    expect(alreadyGuessed(once, 'INTO THE UNKNOWN')).toBe(true);
  });

  it('ignores blank guesses', () => {
    const r = newRound('x');
    expect(run(r, wrong('  ?! '))).toBe(r);
  });

  it('honours a later first chapter and an earlier last chapter', () => {
    const r = newRound('x', { firstChapter: 2, lastChapter: 2 });
    expect(r.firstChapter).toBe(2);
    expect(clipSeconds(r)).toBe(2);
    expect(run(r, { type: 'skip' }).status).toBe('lost');
    expect(newRound('x', { firstChapter: 9, lastChapter: 9 })).toMatchObject({
      chapter: 4,
      lastChapter: 4,
    });
  });

  it('stores a start offset only when one is given', () => {
    expect(newRound('x')).not.toHaveProperty('offset');
    expect(newRound('x', { offset: 12.5 }).offset).toBe(12.5);
  });

  it('knows when nothing has happened yet', () => {
    expect(isFresh(newRound('x'))).toBe(true);
    expect(isFresh(run(newRound('x'), { type: 'play' }, { type: 'clipEnded' }))).toBe(false);
    expect(isFresh(run(newRound('x'), { type: 'skip' }))).toBe(false);
  });

  it('settles a restored round that was playing', () => {
    const r = run(newRound('x'), { type: 'play' });
    expect(settle(r).status).toBe('guessing');
    const idle = newRound('x');
    expect(settle(idle)).toBe(idle);
  });
});

describe('isRoundState', () => {
  it('accepts real rounds and rejects junk', () => {
    expect(isRoundState(run(newRound('x'), wrong('A'), { type: 'skip' }))).toBe(true);
    expect(isRoundState(null)).toBe(false);
    expect(isRoundState({ ...newRound('x'), status: 'paused' })).toBe(false);
    expect(isRoundState({ ...newRound('x'), chapter: 7 })).toBe(false);
    expect(isRoundState({ ...newRound('x'), attempts: [{ kind: 'guess' }] })).toBe(false);
    expect(isRoundState(newRound('x', { offset: 3 }))).toBe(true);
    expect(isRoundState({ ...newRound('x'), offset: -1 })).toBe(false);
  });
});
