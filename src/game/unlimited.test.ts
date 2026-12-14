import { describe, expect, it } from 'vitest';
import { newRound, type RoundEvent } from './round';
import {
  applyRoundEvent,
  isUnlimitedGame,
  nextRound,
  replaceSong,
  startUnlimited,
  type UnlimitedState,
} from './unlimited';

const pool = ['a', 'b', 'c'];
const first = () => 0;
const empty = { game: null, streak: null, bag: null };
const right: RoundEvent = { type: 'guess', text: 'Yes', correct: true };
const skip: RoundEvent = { type: 'skip' };

function lose(state: UnlimitedState): UnlimitedState {
  let s = state;
  for (let i = 0; i < 5; i++) s = applyRoundEvent(s, skip, pool, first);
  return s;
}

describe('Unlimited mode', () => {
  it('starts a fresh round from the bag', () => {
    const s = startUnlimited(pool, empty, first);
    expect(s.game.round.songId).toBe('a');
    expect(s.game.next).toBeNull();
    expect(s.bag).toEqual(['a']);
    expect(s.streak).toEqual({ current: 0, best: 0 });
  });

  it('resumes a saved round, even one in progress, so a reload cannot dodge a loss', () => {
    const round = { ...newRound('b'), status: 'playing' as const, chapter: 2 };
    const s = startUnlimited(pool, { game: { round, next: null }, streak: null, bag: ['b'] });
    expect(s.game.round).toMatchObject({ songId: 'b', chapter: 2, status: 'guessing' });
  });

  it('starts over if the saved song is no longer in the pool', () => {
    const s = startUnlimited(
      pool,
      { game: { round: newRound('gone'), next: null }, streak: null, bag: [] },
      first,
    );
    expect(s.game.round.songId).toBe('a');
  });

  it('scores a win, draws the next song, and starts it on Next', () => {
    let s = startUnlimited(pool, empty, first);
    s = applyRoundEvent(s, right, pool, first);
    expect(s.game.round.status).toBe('won');
    expect(s.streak).toEqual({ current: 1, best: 1 });
    expect(s.game.next).toBe('b');
    expect(s.bag).toEqual(['a', 'b']);
    s = nextRound(s, pool, first);
    expect(s.game.round).toMatchObject({ songId: 'b', status: 'idle', chapter: 0 });
    expect(s.game.next).toBeNull();
    expect(s.bag).toEqual(['a', 'b']);
  });

  it('resets the streak on a loss but keeps the best', () => {
    let s = startUnlimited(pool, { game: null, streak: { current: 4, best: 6 }, bag: null }, first);
    s = lose(s);
    expect(s.game.round.status).toBe('lost');
    expect(s.streak).toEqual({ current: 0, best: 6 });
  });

  it('only scores a round once', () => {
    let s = applyRoundEvent(startUnlimited(pool, empty, first), right, pool, first);
    const again = applyRoundEvent(s, right, pool, first);
    expect(again).toBe(s);
    s = applyRoundEvent(s, skip, pool, first);
    expect(s.streak.current).toBe(1);
  });

  it('swaps in another song when a preview fails, without touching the streak', () => {
    const s = startUnlimited(
      pool,
      { game: null, streak: { current: 2, best: 2 }, bag: null },
      first,
    );
    const swapped = replaceSong(s, pool, first);
    expect(swapped.game.round.songId).toBe('b');
    expect(swapped.streak).toEqual({ current: 2, best: 2 });
    const over = applyRoundEvent(s, right, pool, first);
    expect(replaceSong(over, pool, first)).toBe(over);
  });

  it('validates a saved game', () => {
    expect(isUnlimitedGame({ round: newRound('a'), next: null })).toBe(true);
    expect(isUnlimitedGame({ round: newRound('a'), next: 3 })).toBe(false);
    expect(isUnlimitedGame({ round: {}, next: null })).toBe(false);
  });
});
