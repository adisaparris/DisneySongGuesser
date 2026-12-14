/**
 * Endless rounds from a shuffle bag, with a streak that survives reloads:
 * Unlimited (name the song) and Guess the Movie (name its movie or show).
 * The pure rules live in src/game/unlimited.ts; this file keeps that state,
 * saves it after every change, and drives the audio. Each mode keeps its own
 * round, bag and streak, and both follow the player's settings.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clipPlayer } from '../audio/ClipPlayer';
import PageTurn from '../components/PageTurn';
import ResultCard from '../components/ResultCard';
import RoundStage from '../components/RoundStage';
import SettingsDrawer from '../components/SettingsDrawer';
import { useShortcuts } from '../components/shortcuts';
import { useRoundControls } from '../components/useRoundControls';
import type { Song } from '../data/schema';
import { useSongs } from '../data/useSongs';
import { isBag, poolCounts } from '../game/pool';
import { isFresh, isOver, type RoundEvent } from '../game/round';
import type { Settings } from '../game/settings';
import { isStreak } from '../game/streak';
import type { AnswerKind } from '../game/match';
import { createMovieSuggester, createSuggester } from '../game/suggest';
import {
  applyDeal,
  applyRoundEvent,
  dealFor,
  isUnlimitedGame,
  nextRound,
  replaceSong,
  rerollCosts,
  rerollRound,
  startUnlimited,
  type UnlimitedState,
} from '../game/unlimited';
import { updateSettings, useSettings } from '../settingsStore';
import { store, type StorageKey } from '../storage';
import './EndlessGame.css';

/** After this many previews fail in a row, stop swapping songs and say so. */
const MAX_PREVIEW_FAILURES = 3;

export type EndlessMode = {
  /** What the player names. */
  answer: AnswerKind;
  /** Where this mode keeps its round, streak and shuffle bag. */
  keys: { game: StorageKey; streak: StorageKey; bag: StorageKey };
  /** A line under the streak saying what to do. */
  intro?: string;
};

type Keys = EndlessMode['keys'];

function loadSaved(keys: Keys) {
  return {
    game: store.read(keys.game, isUnlimitedGame),
    streak: store.read(keys.streak, isStreak),
    bag: store.read(keys.bag, isBag),
  };
}

function save(keys: Keys, state: UnlimitedState): void {
  store.write(keys.game, state.game);
  store.write(keys.streak, state.streak);
  store.write(keys.bag, state.bag);
}

export default function EndlessGame({ mode }: { mode: EndlessMode }) {
  const { songs, error, retry } = useSongs();
  if (error) {
    return (
      <div className="notice" role="alert">
        <p>Couldn’t open the songbook. Check your connection, then try again.</p>
        <button type="button" className="button" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }
  if (!songs) return <p className="notice">Opening the songbook…</p>;
  return <Game songs={songs} mode={mode} />;
}

function Game({ songs, mode }: { songs: Song[]; mode: EndlessMode }) {
  const { answer, keys } = mode;
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const allIds = useMemo(() => songs.map((s) => s.id), [songs]);
  // Suggestions always cover every song, so they never hint at the filters.
  const suggest = useMemo(
    () => (answer === 'movie' ? createMovieSuggester(songs) : createSuggester(songs)),
    [songs, answer],
  );

  const settings = useSettings();
  const { difficulty, category, era, startChapter } = settings;
  const deal = useMemo(
    () => dealFor(songs, { difficulty, category, era, startChapter }),
    [songs, difficulty, category, era, startChapter],
  );

  const counts = useMemo(
    () => poolCounts(songs, { difficulty, category, era }),
    [songs, difficulty, category, era],
  );

  const [state, setState] = useState(() =>
    startUnlimited(deal, loadSaved(keys), Math.random, allIds),
  );
  // The latest state, readable synchronously from event handlers and audio callbacks.
  const latest = useRef(state);
  const update = useCallback(
    (change: (s: UnlimitedState) => UnlimitedState) => {
      const next = change(latest.current);
      if (next !== latest.current) {
        latest.current = next;
        save(keys, next);
        setState(next);
      }
      return next;
    },
    [keys],
  );

  // The starting state may be a freshly drawn round: save it straight away.
  useEffect(() => save(keys, latest.current), [keys]);

  const round = state.game.round;
  const song = byId.get(round.songId)!;
  const over = isOver(round);

  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const [previewsBroken, setPreviewsBroken] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const failures = useRef(0);

  // Load this round's preview. If it won't load, quietly swap in another song.
  useEffect(() => {
    let cancelled = false;
    const url = song.previewUrl;
    clipPlayer.load(url).then(
      () => {
        if (cancelled) return;
        failures.current = 0;
        setReadyUrl(url);
      },
      (err: unknown) => {
        if (cancelled) return;
        console.warn(`The preview for ${song.id} didn't load.`, err);
        failures.current += 1;
        if (failures.current >= MAX_PREVIEW_FAILURES) setPreviewsBroken(true);
        else update((s) => replaceSong(s, deal));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [song, deal, update, loadAttempt]);

  // Load the next song while the result is showing, so Next is instant.
  const nextId = state.game.next;
  useEffect(() => {
    const next = nextId ? byId.get(nextId) : undefined;
    if (next) clipPlayer.preload(next.previewUrl);
  }, [nextId, byId]);

  // Stop the music when leaving the page.
  useEffect(() => () => clipPlayer.stop(), []);

  const ready = readyUrl === song.previewUrl;

  const getRound = useCallback(() => latest.current.game.round, []);
  const songFor = useCallback((id: string) => byId.get(id)!, [byId]);
  const dispatch = useCallback(
    (event: RoundEvent) => update((s) => applyRoundEvent(s, event, deal)).game.round,
    [update, deal],
  );
  const { message, setMessage, previewPlaying, playPreview, stopPreview, onPlay, onSkip, onGuess } =
    useRoundControls({ getRound, songFor, dispatch, ready, answer });

  function onNext() {
    stopPreview();
    setMessage('');
    update((s) => nextRound(s, deal));
  }

  const [settingsOpen, setSettingsOpen] = useState(false);

  function onSettingsChange(change: Partial<Settings>) {
    const next = updateSettings(change);
    // A round that hasn't started is re-dealt at once; one in progress finishes first.
    update((s) => applyDeal(s, dealFor(songs, next)));
  }

  function onReroll() {
    stopPreview();
    setMessage('');
    setSettingsOpen(false);
    update((s) => rerollRound(s, deal));
  }

  useShortcuts({
    play: over ? (previewPlaying ? stopPreview : playPreview) : onPlay,
    skip: over ? undefined : onSkip,
    next: over ? onNext : undefined,
  });

  if (previewsBroken) {
    return (
      <div className="notice" role="alert">
        <p>The song previews aren’t loading. Check your connection, then try again.</p>
        <button
          type="button"
          className="button"
          onClick={() => {
            failures.current = 0;
            setPreviewsBroken(false);
            setLoadAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="endless">
      <div className="endless__bar">
        <p className="streak">
          Streak <strong>{state.streak.current}</strong>
          <span aria-hidden="true"> · </span>
          <span className="visually-hidden">, </span>
          Best <strong>{state.streak.best}</strong>
        </p>
        {/* A ribbon bookmark hanging from the top of the page. */}
        <button
          type="button"
          className="bookmark"
          aria-haspopup="dialog"
          onClick={() => setSettingsOpen(true)}
        >
          Settings
        </button>
      </div>
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        counts={counts}
        onChange={onSettingsChange}
        roundInProgress={!over && !isFresh(round)}
        onReroll={onReroll}
        rerollEndsStreak={rerollCosts(state) ? state.streak.current : 0}
      />
      {mode.intro && <p className="endless__intro">{mode.intro}</p>}
      {deal.fellBack && (
        <p className="notice">No songs match your settings, so every song is in play.</p>
      )}

      <PageTurn turnKey={round.songId}>
        {over ? (
          <ResultCard
            song={song}
            round={round}
            playing={previewPlaying}
            ready={ready}
            onTogglePreview={previewPlaying ? stopPreview : playPreview}
            onNext={onNext}
            answer={answer}
            challenge={{ mode: answer }}
          />
        ) : (
          <RoundStage
            round={round}
            ready={ready}
            message={message}
            suggest={suggest}
            onPlay={onPlay}
            onGuess={onGuess}
            onSkip={onSkip}
            answer={answer}
          />
        )}
      </PageTurn>
    </div>
  );
}
