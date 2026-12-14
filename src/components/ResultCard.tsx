import { useEffect, useRef, useState } from 'react';
import { LADDER } from '../config';
import type { Song } from '../data/schema';
import type { ChallengeMode } from '../game/challenge';
import type { DateKey } from '../game/dates';
import { chapterName, formatSeconds } from '../game/ladder';
import type { AnswerKind } from '../game/match';
import type { RoundState } from '../game/round';
import AttemptList from './AttemptList';
import ChallengeFriend from './ChallengeFriend';
import { splitInitial } from './dropCap';
import GiltFrame from './GiltFrame';
import './ResultCard.css';

type Props = {
  song: Song;
  round: RoundState;
  /** The full preview is playing. */
  playing: boolean;
  /** The preview is loaded and can be played. */
  ready: boolean;
  onTogglePreview: () => void;
  /** Unlimited moves on to the next song; Daily has no next song. */
  onNext?: () => void;
  /** What the player was naming: it leads the reveal. */
  answer?: AnswerKind;
  /** Offer "Challenge a friend" with this round. */
  challenge?: { mode: ChallengeMode; date?: DateKey };
  /** Move focus to the answer when the card appears (off when something above takes it). */
  focusOnMount?: boolean;
};

/** The reveal: title, movie, year and artwork, the full preview, and a link to Apple Music. */
export default function ResultCard({
  song,
  round,
  playing,
  ready,
  onTogglePreview,
  onNext,
  answer = 'song',
  challenge,
  focusOnMount = true,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [artFailed, setArtFailed] = useState(false);
  const won = round.status === 'won';
  const heading = answer === 'movie' ? song.movie : song.title;
  const initial = splitInitial(heading);

  // The guess box has gone, so move focus to the answer for keyboard and screen-reader users.
  useEffect(() => {
    if (focusOnMount) headingRef.current?.focus();
  }, [focusOnMount]);

  return (
    <section className="result" aria-labelledby="result-title">
      <p className={`result__verdict result__verdict--${won ? 'won' : 'lost'}`}>
        {won
          ? `Named in ${chapterName(round.chapter)} · ${formatSeconds(LADDER[round.chapter])}`
          : 'Not this time. The song was…'}
      </p>
      <div className="result__body">
        <GiltFrame>
          {song.artworkUrl && !artFailed ? (
            <img
              src={song.artworkUrl}
              alt=""
              width={240}
              height={240}
              onError={() => setArtFailed(true)}
            />
          ) : undefined}
        </GiltFrame>
        <div className="result__text">
          <h2 id="result-title" className="result__title" ref={headingRef} tabIndex={-1}>
            {/* Screen readers get the title whole; the illuminated initial is for the eye. */}
            <span className={initial ? 'result__title-text visually-hidden' : 'result__title-text'}>
              {heading}
            </span>
            {initial && (
              <span aria-hidden="true">
                <span className="dropcap">
                  <span className="dropcap__letter">{initial.initial}</span>
                </span>
                {initial.rest}
              </span>
            )}
          </h2>
          <p className="result__movie">
            {answer === 'movie' ? (
              `“${song.title}”`
            ) : (
              <cite className="result__source">{song.movie}</cite>
            )}{' '}
            · {song.year}
          </p>
        </div>
      </div>
      <AttemptList attempts={round.attempts} />
      <div className="result__actions">
        <button type="button" className="button" onClick={onTogglePreview} disabled={!ready}>
          <span aria-hidden="true">{playing ? '■' : '▶'}</span>
          {playing ? 'Stop' : 'Play the preview'}
        </button>
        <a className="button" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
          Listen on Apple Music <span aria-hidden="true">↗</span>
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
        {onNext && (
          <button type="button" className="button button--primary" onClick={onNext}>
            Next song <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
      {challenge && <ChallengeFriend round={round} mode={challenge.mode} date={challenge.date} />}
    </section>
  );
}
