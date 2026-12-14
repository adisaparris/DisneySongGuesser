/**
 * Unlimited mode: endless rounds from a shuffle bag, with a streak that
 * survives reloads. The pure rules live in src/game/unlimited.ts; this file
 * keeps that state, saves it after every change, and drives the audio.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clipPlayer } from '../audio/ClipPlayer';
import { PREVIEW_LENGTH_S } from '../config';
import AttemptList from '../components/AttemptList';
import ChapterRibbon from '../components/ChapterRibbon';
import GuessBox from '../components/GuessBox';
import ResultCard from '../components/ResultCard';
import { useShortcuts } from '../components/shortcuts';
import type { Song } from '../data/schema';
import { useSongs } from '../data/useSongs';
import { chapterName, formatSeconds, skipGain } from '../game/ladder';
import { isCorrect } from '../game/match';
import { isBag } from '../game/pool';
import { alreadyGuessed, clipSeconds, isOver } from '../game/round';
import { isStreak } from '../game/streak';
import { createSuggester } from '../game/suggest';
import {
  applyRoundEvent,
  isUnlimitedGame,
  nextRound,
  replaceSong,
  startUnlimited,
  type UnlimitedState,
} from '../game/unlimited';
import { store } from '../storage';
import './Unlimited.css';

/** After this many previews fail in a row, stop swapping songs and say so. */
const MAX_PREVIEW_FAILURES = 3;

/** Focus the guess box on desktop; on phones that would pop the keyboard over the page. */
const FINE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

function loadSaved() {
  return {
    game: store.read('unlimited:game', isUnlimitedGame),
    streak: store.read('unlimited:streak', isStreak),
    bag: store.read('unlimited:bag', isBag),
  };
}

function save(state: UnlimitedState): void {
  store.write('unlimited:game', state.game);
  store.write('unlimited:streak', state.streak);
  store.write('unlimited:bag', state.bag);
}

const getElapsed = () => clipPlayer.playback()?.elapsed ?? null;

export default function Unlimited() {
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
  return <UnlimitedGame songs={songs} />;
}

function UnlimitedGame({ songs }: { songs: Song[] }) {
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const pool = useMemo(() => songs.map((s) => s.id), [songs]);
  const suggest = useMemo(() => createSuggester(songs), [songs]);

  const [state, setState] = useState(() => startUnlimited(pool, loadSaved()));
  // The latest state, readable synchronously from event handlers and audio callbacks.
  const latest = useRef(state);
  const update = useCallback((change: (s: UnlimitedState) => UnlimitedState) => {
    const next = change(latest.current);
    if (next !== latest.current) {
      latest.current = next;
      save(next);
      setState(next);
    }
    return next;
  }, []);

  // The starting state may be a freshly drawn round: save it straight away.
  useEffect(() => save(latest.current), []);

  const round = state.game.round;
  const song = byId.get(round.songId)!;
  const over = isOver(round);

  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const [previewsBroken, setPreviewsBroken] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const failures = useRef(0);
  const [message, setMessage] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(false);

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
        else update((s) => replaceSong(s, pool));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [song, pool, update, loadAttempt]);

  // Load the next song while the result is showing, so Next is instant.
  const nextId = state.game.next;
  useEffect(() => {
    const next = nextId ? byId.get(nextId) : undefined;
    if (next) clipPlayer.preload(next.previewUrl);
  }, [nextId, byId]);

  // Stop the music when leaving the page.
  useEffect(() => () => clipPlayer.stop(), []);

  const ready = readyUrl === song.previewUrl;

  /** Plays the current chapter's clip. Must run inside the tap or key press (iOS). */
  const playClip = useCallback(() => {
    const r = latest.current.game.round;
    const s = byId.get(r.songId)!;
    const started = clipPlayer.play(s.previewUrl, s.startOffset, clipSeconds(r), () =>
      update((st) => applyRoundEvent(st, { type: 'clipEnded' }, pool)),
    );
    if (started) update((st) => applyRoundEvent(st, { type: 'play' }, pool));
  }, [byId, pool, update]);

  const playPreview = useCallback(() => {
    const s = byId.get(latest.current.game.round.songId)!;
    const started = clipPlayer.play(s.previewUrl, 0, PREVIEW_LENGTH_S, () =>
      setPreviewPlaying(false),
    );
    setPreviewPlaying(started);
  }, [byId]);

  function stopPreview() {
    clipPlayer.stop();
    setPreviewPlaying(false);
  }

  /** After a guess or skip: reveal the song if the round is over, else play the longer clip. */
  function afterAttempt(next: UnlimitedState, note: string) {
    const r = next.game.round;
    if (isOver(r)) {
      setMessage('');
      playPreview();
      return;
    }
    setMessage(`${note} ${chapterName(r.chapter)}: ${formatSeconds(clipSeconds(r))}.`);
    playClip();
  }

  function onPlay() {
    if (!over && ready) playClip();
  }

  function onSkip() {
    if (isOver(latest.current.game.round)) return;
    afterAttempt(
      update((s) => applyRoundEvent(s, { type: 'skip' }, pool)),
      'Skipped.',
    );
  }

  function onGuess(text: string) {
    const r = latest.current.game.round;
    if (isOver(r)) return;
    if (alreadyGuessed(r, text)) {
      setMessage(`You’ve already tried “${text}”.`);
      return;
    }
    const correct = isCorrect(text, byId.get(r.songId)!);
    afterAttempt(
      update((s) => applyRoundEvent(s, { type: 'guess', text, correct }, pool)),
      `Not “${text}”.`,
    );
  }

  function onNext() {
    stopPreview();
    setMessage('');
    update((s) => nextRound(s, pool));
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

  const gain = skipGain(round);

  return (
    <div className="unlimited">
      <p className="streak">
        Streak <strong>{state.streak.current}</strong>
        <span aria-hidden="true"> · </span>
        <span className="visually-hidden">, </span>
        Best <strong>{state.streak.best}</strong>
      </p>

      {over ? (
        <ResultCard
          song={song}
          round={round}
          playing={previewPlaying}
          ready={ready}
          onTogglePreview={previewPlaying ? stopPreview : playPreview}
          onNext={onNext}
        />
      ) : (
        <section className="round" aria-label="Name this song">
          <ChapterRibbon round={round} getElapsed={getElapsed} />
          <div className="round__stage">
            <p className="round__chapter">{chapterName(round.chapter)}</p>
            <button
              type="button"
              className="play-button"
              onClick={onPlay}
              disabled={!ready}
              aria-label={ready ? `Play ${formatSeconds(clipSeconds(round))}` : 'Loading the song'}
            >
              <span className="play-button__icon" aria-hidden="true">
                ▶
              </span>
              <span className="play-button__label" aria-hidden="true">
                {ready ? formatSeconds(clipSeconds(round)) : 'Loading…'}
              </span>
            </button>
          </div>
          <GuessBox
            key={round.songId}
            suggest={suggest}
            onGuess={onGuess}
            onPlay={onPlay}
            autoFocus={FINE_POINTER}
          />
          <div className="round__actions">
            <button type="button" className="button" onClick={onSkip}>
              {gain === null ? 'Give up' : `Skip (+${formatSeconds(gain)})`}
            </button>
          </div>
          <p className="round__status" role="status">
            {message}
          </p>
          <AttemptList attempts={round.attempts} />
          <p className="round__keys">
            <kbd>Space</kbd> plays · <kbd>Enter</kbd> guesses · <kbd>S</kbd> skips
          </p>
        </section>
      )}
    </div>
  );
}
