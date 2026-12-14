/**
 * What every mode does with a round: play the clip, take guesses and skips,
 * say what happened, and play the full preview once it's over. The mode owns
 * the state; this hook drives the audio and turns taps and keys into events.
 */
import { useCallback, useState } from 'react';
import { clipPlayer } from '../audio/ClipPlayer';
import { PREVIEW_LENGTH_S } from '../config';
import type { Song } from '../data/schema';
import { chapterName, formatSeconds } from '../game/ladder';
import { matchesAnswer, type AnswerKind } from '../game/match';
import {
  alreadyGuessed,
  clipSeconds,
  isOver,
  type RoundEvent,
  type RoundState,
} from '../game/round';

type Options = {
  /** The current round, read fresh each time so audio callbacks never see a stale one. */
  getRound: () => RoundState;
  songFor: (id: string) => Song;
  /** Applies an event and returns the round after it. */
  dispatch: (event: RoundEvent) => RoundState;
  /** The round's preview has loaded. */
  ready: boolean;
  /** What the player is naming. */
  answer?: AnswerKind;
};

export function useRoundControls({ getRound, songFor, dispatch, ready, answer = 'song' }: Options) {
  const [message, setMessage] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(false);

  /** Plays the current chapter's clip. Must run inside the tap or key press (iOS). */
  const playClip = useCallback(() => {
    const r = getRound();
    const s = songFor(r.songId);
    // Expert and Impossible rounds carry their own random start.
    const offset = r.offset ?? s.startOffset;
    const started = clipPlayer.play(s.previewUrl, offset, clipSeconds(r), () =>
      dispatch({ type: 'clipEnded' }),
    );
    if (started) dispatch({ type: 'play' });
  }, [getRound, songFor, dispatch]);

  const playPreview = useCallback(() => {
    const s = songFor(getRound().songId);
    const started = clipPlayer.play(s.previewUrl, 0, PREVIEW_LENGTH_S, () =>
      setPreviewPlaying(false),
    );
    setPreviewPlaying(started);
  }, [getRound, songFor]);

  const stopPreview = useCallback(() => {
    clipPlayer.stop();
    setPreviewPlaying(false);
  }, []);

  /** After a guess or skip: reveal the song if the round is over, else play the longer clip. */
  function afterAttempt(r: RoundState, note: string) {
    if (isOver(r)) {
      setMessage('');
      playPreview();
      return;
    }
    setMessage(`${note} ${chapterName(r.chapter)}: ${formatSeconds(clipSeconds(r))}.`);
    playClip();
  }

  function onPlay() {
    if (!isOver(getRound()) && ready) playClip();
  }

  function onSkip() {
    if (isOver(getRound())) return;
    afterAttempt(dispatch({ type: 'skip' }), 'Skipped.');
  }

  function onGuess(text: string) {
    const r = getRound();
    if (isOver(r)) return;
    if (alreadyGuessed(r, text)) {
      setMessage(`You’ve already tried “${text}”.`);
      return;
    }
    const correct = matchesAnswer(answer, text, songFor(r.songId));
    afterAttempt(dispatch({ type: 'guess', text, correct }), `Not “${text}”.`);
  }

  return {
    message,
    setMessage,
    previewPlaying,
    playPreview,
    stopPreview,
    onPlay,
    onSkip,
    onGuess,
  };
}
