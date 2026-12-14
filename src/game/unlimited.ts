/**
 * Unlimited mode as pure functions: the current round, the streak and the
 * shuffle bag. The route keeps this state, saves it after every change, and
 * plays the audio.
 */
import type { Category, Era, Tier } from '../data/schema';
import { drawFromBag, playablePool, type Bag } from './pool';
import {
  isFresh,
  isOver,
  isRoundState,
  newRound,
  roundReducer,
  settle,
  type RoundEvent,
  type RoundState,
} from './round';
import { randomStartOffset, roundRules, type RoundRules, type Settings } from './settings';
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

/** What the settings say about dealing: the pool of song IDs and how rounds run. */
export type Deal = RoundRules & { pool: readonly string[] };

/**
 * The deal for these settings. `fellBack` is true when the filters matched no
 * songs and every song is in play instead.
 */
export function dealFor(
  songs: readonly { id: string; tier: Tier; category: Category; era: Era }[],
  settings: Pick<Settings, 'difficulty' | 'category' | 'era' | 'startChapter'>,
): Deal & { fellBack: boolean } {
  const { ids, fellBack } = playablePool(songs, settings);
  return { pool: ids, fellBack, ...roundRules(settings) };
}

type Random = () => number;

function dealRound(songId: string, deal: Deal, random: Random): RoundState {
  return newRound(songId, {
    firstChapter: deal.firstChapter,
    lastChapter: deal.lastChapter,
    offset: deal.randomStart ? randomStartOffset(deal.lastChapter, random) : undefined,
  });
}

function withNewRound(
  state: Pick<UnlimitedState, 'streak' | 'bag'>,
  deal: Deal,
  random: Random,
  songId?: string,
): UnlimitedState {
  let bag = state.bag;
  let id = songId;
  if (!id) ({ id, bag } = drawFromBag(deal.pool, bag, random));
  return { game: { round: dealRound(id, deal, random), next: null }, streak: state.streak, bag };
}

/** True when a round that hasn't started was dealt under these rules. */
function fitsDeal(round: RoundState, deal: Deal): boolean {
  return (
    deal.pool.includes(round.songId) &&
    round.firstChapter === deal.firstChapter &&
    round.lastChapter === deal.lastChapter &&
    (round.offset !== undefined) === deal.randomStart
  );
}

/**
 * Picks up where the player left off, including a round in progress, so a
 * reload can't be used to dodge a loss. `known` lists every song that exists:
 * a round in progress is kept even if the filters have since changed.
 */
export function startUnlimited(
  deal: Deal,
  saved: SavedUnlimited,
  random: Random = Math.random,
  known: readonly string[] = deal.pool,
): UnlimitedState {
  const streak = saved.streak ?? NO_STREAK;
  const bag = saved.bag ?? [];
  const game = saved.game;
  if (game && known.includes(game.round.songId)) {
    const round = settle(game.round);
    const next = isOver(round) && game.next ? game.next : null;
    return applyDeal({ game: { round, next }, streak, bag }, deal, random);
  }
  return withNewRound({ streak, bag }, deal, random);
}

/**
 * Brings the state in line with changed settings. A round that hasn't started
 * is re-dealt (keeping its song if it's still in the pool); a round in
 * progress carries on, and the changes apply from the next song.
 */
export function applyDeal(
  state: UnlimitedState,
  deal: Deal,
  random: Random = Math.random,
): UnlimitedState {
  const round = state.game.round;
  if (isOver(round)) {
    const next = state.game.next;
    if (next === null || deal.pool.includes(next)) return state;
    const drawn = drawFromBag(deal.pool, state.bag, random);
    return { ...state, game: { round, next: drawn.id }, bag: drawn.bag };
  }
  if (!isFresh(round) || fitsDeal(round, deal)) return state;
  const keep = deal.pool.includes(round.songId) ? round.songId : undefined;
  return withNewRound(state, deal, random, keep);
}

/** Applies a round event; when the round ends, scores the streak and draws the next song. */
export function applyRoundEvent(
  state: UnlimitedState,
  event: RoundEvent,
  deal: Deal,
  random: Random = Math.random,
): UnlimitedState {
  const round = roundReducer(state.game.round, event);
  if (round === state.game.round) return state;
  if (!isOver(round)) return { ...state, game: { ...state.game, round } };
  const streak = recordResult(state.streak, round.status === 'won');
  const { id, bag } = drawFromBag(deal.pool, state.bag, random);
  return { game: { round, next: id }, streak, bag };
}

/** "Next song": starts the round drawn when the last one ended. */
export function nextRound(
  state: UnlimitedState,
  deal: Deal,
  random: Random = Math.random,
): UnlimitedState {
  const next = state.game.next;
  return withNewRound(state, deal, random, next && deal.pool.includes(next) ? next : undefined);
}

/**
 * Reroll: swap the current song for another. Free before the clip has been
 * played; after that it counts as a loss, or it would be a way to dodge one.
 */
export function rerollRound(
  state: UnlimitedState,
  deal: Deal,
  random: Random = Math.random,
): UnlimitedState {
  const round = state.game.round;
  if (isOver(round)) return nextRound(state, deal, random);
  const streak = isFresh(round) ? state.streak : recordResult(state.streak, false);
  return withNewRound({ ...state, streak }, deal, random);
}

/** True when rerolling now would end the streak. */
export function rerollCosts(state: UnlimitedState): boolean {
  const round = state.game.round;
  return !isOver(round) && !isFresh(round) && state.streak.current > 0;
}

/**
 * The runtime fallback for a preview that won't load: quietly swap in another
 * song. The streak is untouched, since it isn't the player's fault.
 */
export function replaceSong(
  state: UnlimitedState,
  deal: Deal,
  random: Random = Math.random,
): UnlimitedState {
  if (isOver(state.game.round)) return state;
  return withNewRound(state, deal, random);
}

export function isUnlimitedGame(value: unknown): value is UnlimitedGame {
  if (typeof value !== 'object' || value === null) return false;
  const { round, next } = value as Record<string, unknown>;
  return isRoundState(round) && (next === null || typeof next === 'string');
}
