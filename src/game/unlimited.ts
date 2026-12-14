/**
 * Unlimited mode as pure functions: the current round, the streak and the
 * shuffle bag. The route keeps this state, saves it after every change, and
 * plays the audio.
 */
import { drawFromBag, type Bag } from './pool';
import { isOver, isRoundState, newRound, roundReducer, settle } from './round';
import type { RoundEvent, RoundState } from './round';
import { NO_STREAK, recordResult, type Streak } from './streak';

export type UnlimitedGame = {
  round: RoundState;
  /** Drawn as soon as a round ends, so its preview can load while the result shows. */
  next: string | null;
};

export type UnlimitedState = { game: UnlimitedGame; streak: Streak; bag: Bag };

export type SavedUnlimited = {
  game: UnlimitedGame | null;
  streak: Streak | null;
  bag: Bag | null;
};

type Random = () => number;

function withNewRound(
  state: Pick<UnlimitedState, 'streak' | 'bag'>,
  pool: readonly string[],
  random: Random,
  songId?: string,
): UnlimitedState {
  let bag = state.bag;
  let id = songId;
  if (!id) ({ id, bag } = drawFromBag(pool, bag, random));
  return { game: { round: newRound(id), next: null }, streak: state.streak, bag };
}

/**
 * Picks up where the player left off, including a round in progress, so a
 * reload can't be used to dodge a loss. Starts a fresh round if the saved one
 * is missing or its song has left the pool.
 */
export function startUnlimited(
  pool: readonly string[],
  saved: SavedUnlimited,
  random: Random = Math.random,
): UnlimitedState {
  const streak = saved.streak ?? NO_STREAK;
  const bag = saved.bag ?? [];
  const game = saved.game;
  if (game && pool.includes(game.round.songId)) {
    const round = settle(game.round);
    const next = isOver(round) && game.next && pool.includes(game.next) ? game.next : null;
    return { game: { round, next }, streak, bag };
  }
  return withNewRound({ streak, bag }, pool, random);
}

/** Applies a round event; when the round ends, scores the streak and draws the next song. */
export function applyRoundEvent(
  state: UnlimitedState,
  event: RoundEvent,
  pool: readonly string[],
  random: Random = Math.random,
): UnlimitedState {
  const round = roundReducer(state.game.round, event);
  if (round === state.game.round) return state;
  if (!isOver(round)) return { ...state, game: { ...state.game, round } };
  const streak = recordResult(state.streak, round.status === 'won');
  const { id, bag } = drawFromBag(pool, state.bag, random);
  return { game: { round, next: id }, streak, bag };
}

/** "Next song": starts the round drawn when the last one ended. */
export function nextRound(
  state: UnlimitedState,
  pool: readonly string[],
  random: Random = Math.random,
): UnlimitedState {
  const next = state.game.next;
  return withNewRound(state, pool, random, next && pool.includes(next) ? next : undefined);
}

/**
 * The runtime fallback for a preview that won't load: quietly swap in another
 * song. The streak is untouched, since it isn't the player's fault.
 */
export function replaceSong(
  state: UnlimitedState,
  pool: readonly string[],
  random: Random = Math.random,
): UnlimitedState {
  if (isOver(state.game.round)) return state;
  return withNewRound(state, pool, random);
}

export function isUnlimitedGame(value: unknown): value is UnlimitedGame {
  if (typeof value !== 'object' || value === null) return false;
  const { round, next } = value as Record<string, unknown>;
  return isRoundState(round) && (next === null || typeof next === 'string');
}
