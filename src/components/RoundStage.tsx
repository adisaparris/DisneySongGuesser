import { clipPlayer } from '../audio/ClipPlayer';
import { chapterName, formatSeconds, secondsInWords, skipGain } from '../game/ladder';
import type { AnswerKind } from '../game/match';
import { clipSeconds, type RoundState } from '../game/round';
import type { Suggestion } from '../game/suggest';
import AttemptList from './AttemptList';
import ChapterRibbon from './ChapterRibbon';
import GuessBox from './GuessBox';
import './RoundStage.css';

/** Focus the guess box on desktop; on phones that would pop the keyboard over the page. */
const FINE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

const getElapsed = () => clipPlayer.playback()?.elapsed ?? null;

type Props = {
  round: RoundState;
  /** The preview has loaded, so the clip can play. */
  ready: boolean;
  /** Announced after each attempt. */
  message: string;
  suggest: (query: string) => Suggestion[];
  onPlay: () => void;
  onGuess: (text: string) => void;
  onSkip: () => void;
  /** What the player is naming. */
  answer?: AnswerKind;
};

/** A round in progress: the chapter ribbon, the play button, the guess box and skipping. */
export default function RoundStage({
  round,
  ready,
  message,
  suggest,
  onPlay,
  onGuess,
  onSkip,
  answer = 'song',
}: Props) {
  const gain = skipGain(round);
  return (
    <section
      className="round"
      aria-label={answer === 'movie' ? 'Name the movie or show' : 'Name this song'}
    >
      <ChapterRibbon round={round} getElapsed={getElapsed} />
      <div className="round__stage">
        <p className="round__chapter">
          <span className="round__chapter-name gilt">{chapterName(round.chapter)}</span>
          <span className="visually-hidden">, </span>
          <span className="round__chapter-words">{secondsInWords(clipSeconds(round))}</span>
        </p>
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
        answer={answer}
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
  );
}
