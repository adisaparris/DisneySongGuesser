import { describe, expect, it } from 'vitest';
import { newRound, roundReducer, type RoundEvent } from './round';
import {
  applyDeal,
  applyRoundEvent,
  isUnlimitedGame,
  nextRound,
  replaceSong,
  rerollCosts,
  rerollRound,
  startUnlimited,
  type Deal,
  type UnlimitedState,
} from './unlimited';

const deal: Deal = { pool: ['a', 'b', 'c'], firstChapter: 0, lastChapter: 4, randomStart: false };
const first = () => 0;
const empty = { game: null, streak: null, bag: null };
const right: RoundEvent = { type: 'guess', text: 'Yes', correct: true };
const skip: RoundEvent = { type: 'skip' };
const play: RoundEvent = { type: 'play' };

function lose(state: UnlimitedState): UnlimitedState {
  let s = state;
  for (let i = 0; i < 5; i++) s = applyRoundEvent(s, skip, deal, first);
  return s;
}

describe('Unlimited mode', () => {
  it('starts a fresh round from the bag', () => {
    const s = startUnlimited(deal, empty, first);
    expect(s.game.round.songId).toBe('a');
    expect(s.game.next).toBeNull();
    expect(s.bag).toEqual(['a']);
    expect(s.streak).toEqual({ current: 0, best: 0 });
  });

  it('resumes a saved round, even one in progress, so a reload cannot dodge a loss', () => {
    const round = { ...newRound('b'), status: 'playing' as const, chapter: 2 };
    const s = startUnlimited(deal, { game: { round, next: null }, streak: null, bag: ['b'] });
    expect(s.game.round).toMatchObject({ songId: 'b', chapter: 2, status: 'guessing' });
  });

  it('keeps a round in progress whose song the filters now leave out', () => {
    const round = roundReducer(newRound('z'), skip);
    const saved = { game: { round, next: null }, streak: null, bag: null };
    expect(startUnlimited(deal, saved, first, ['a', 'b', 'c', 'z']).game.round.songId).toBe('z');
  });

  it('starts over if the saved song no longer exists', () => {
    const saved = { game: { round: newRound('gone'), next: null }, streak: null, bag: [] };
    expect(startUnlimited(deal, saved, first).game.round.songId).toBe('a');
  });

  it('scores a win, draws the next song, and starts it on Next', () => {
    let s = startUnlimited(deal, empty, first);
    s = applyRoundEvent(s, right, deal, first);
    expect(s.game.round.status).toBe('won');
    expect(s.streak).toEqual({ current: 1, best: 1 });
    expect(s.game.next).toBe('b');
    expect(s.bag).toEqual(['a', 'b']);
    s = nextRound(s, deal, first);
    expect(s.game.round).toMatchObject({ songId: 'b', status: 'idle', chapter: 0 });
    expect(s.game.next).toBeNull();
    expect(s.bag).toEqual(['a', 'b']);
  });

  it('resets the streak on a loss but keeps the best', () => {
    let s = startUnlimited(deal, { game: null, streak: { current: 4, best: 6 }, bag: null }, first);
    s = lose(s);
    expect(s.game.round.status).toBe('lost');
    expect(s.streak).toEqual({ current: 0, best: 6 });
  });

  it('only scores a round once', () => {
    let s = applyRoundEvent(startUnlimited(deal, empty, first), right, deal, first);
    expect(applyRoundEvent(s, right, deal, first)).toBe(s);
    s = applyRoundEvent(s, skip, deal, first);
    expect(s.streak.current).toBe(1);
  });

  it('swaps in another song when a preview fails, without touching the streak', () => {
    const streak = { current: 2, best: 2 };
    const s = startUnlimited(deal, { game: null, streak, bag: null }, first);
    const swapped = replaceSong(s, deal, first);
    expect(swapped.game.round.songId).toBe('b');
    expect(swapped.streak).toEqual(streak);
    const over = applyRoundEvent(s, right, deal, first);
    expect(replaceSong(over, deal, first)).toBe(over);
  });

  it('validates a saved game', () => {
    expect(isUnlimitedGame({ round: newRound('a'), next: null })).toBe(true);
    expect(isUnlimitedGame({ round: newRound('a'), next: 3 })).toBe(false);
    expect(isUnlimitedGame({ round: {}, next: null })).toBe(false);
  });
});

describe('Unlimited mode: settings', () => {
  it('deals rounds from the starting clip and stops at the last chapter', () => {
    const s = startUnlimited({ ...deal, firstChapter: 1, lastChapter: 2 }, empty, first);
    expect(s.game.round).toMatchObject({ chapter: 1, firstChapter: 1, lastChapter: 2 });
    expect(s.game.round).not.toHaveProperty('offset');
  });

  it('gives Expert rounds a random start that leaves room for the longest clip', () => {
    const s = startUnlimited({ ...deal, randomStart: true }, empty, () => 0.999);
    expect(s.game.round.offset).toBeGreaterThan(13);
    expect(s.game.round.offset! + 15).toBeLessThanOrEqual(29);
    const impossible = startUnlimited(
      { ...deal, randomStart: true, lastChapter: 2 },
      empty,
      () => 0.999,
    );
    expect(impossible.game.round.offset! + 2).toBeLessThanOrEqual(29);
  });

  it('re-deals a round that has not started when the settings change', () => {
    const s = startUnlimited(deal, empty, first);
    const narrower: Deal = { ...deal, pool: ['b', 'c'] };
    expect(applyDeal(s, narrower, first).game.round.songId).toBe('b');
    const later = applyDeal(s, { ...deal, firstChapter: 3 }, first);
    expect(later.game.round).toMatchObject({ songId: 'a', chapter: 3 });
  });

  it('leaves the state alone when nothing relevant changed', () => {
    const s = startUnlimited(deal, empty, first);
    expect(applyDeal(s, { ...deal }, first)).toBe(s);
  });

  it('lets a round in progress finish under the old settings', () => {
    const s = applyRoundEvent(startUnlimited(deal, empty, first), play, deal, first);
    expect(applyDeal(s, { ...deal, pool: ['b'] }, first)).toBe(s);
  });

  it('redraws the next song if the new filters leave it out', () => {
    const over = applyRoundEvent(startUnlimited(deal, empty, first), right, deal, first);
    expect(over.game.next).toBe('b');
    const s = applyDeal(over, { ...deal, pool: ['c'] }, first);
    expect(s.game.next).toBe('c');
    expect(s.game.round).toBe(over.game.round);
  });

  it('rerolls for free before the clip is played, and as a loss after', () => {
    const streak = { current: 3, best: 3 };
    const fresh = startUnlimited(deal, { game: null, streak, bag: null }, first);
    expect(rerollCosts(fresh)).toBe(false);
    const free = rerollRound(fresh, deal, first);
    expect(free.game.round.songId).not.toBe('a');
    expect(free.streak).toEqual(streak);

    const played = applyRoundEvent(fresh, play, deal, first);
    expect(rerollCosts(played)).toBe(true);
    const costly = rerollRound(played, deal, first);
    expect(costly.game.round.songId).not.toBe('a');
    expect(costly.streak).toEqual({ current: 0, best: 3 });
  });
});
