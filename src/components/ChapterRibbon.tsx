import { useEffect, useRef, type CSSProperties } from 'react';
import { CHAPTER_NUMERALS, LADDER } from '../config';
import { chapterMarks, formatSeconds, ribbonFraction, type ChapterMark } from '../game/ladder';
import type { RoundState } from '../game/round';
import './ChapterRibbon.css';

const MARK_TEXT: Record<ChapterMark, string> = {
  free: 'unlocked at the start',
  missed: 'wrong guess',
  skipped: 'skipped',
  current: 'now playing',
  won: 'named it',
  locked: 'locked',
};

type Props = {
  round: RoundState;
  /** Seconds into the clip that's playing, or null when nothing is. */
  getElapsed: () => number | null;
};

/**
 * The chapter ladder: one step per chapter, labelled I–V, over a ribbon that
 * gilds the chapters unlocked so far, with a playhead that sweeps along while
 * a clip plays.
 */
export default function ChapterRibbon({ round, getElapsed }: Props) {
  const marks = chapterMarks(round);
  const trackRef = useRef<HTMLDivElement>(null);
  const playing = round.status === 'playing';
  const steps = round.lastChapter + 1;

  // Move the playhead every frame by writing a CSS variable, not React state.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    if (!playing) {
      track.dataset.playing = 'false';
      return;
    }
    let frame = 0;
    const tick = () => {
      const elapsed = getElapsed();
      track.dataset.playing = String(elapsed !== null);
      if (elapsed !== null) {
        track.style.setProperty('--playhead', String(ribbonFraction(elapsed, steps)));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, getElapsed, steps]);

  const unlocked = (round.chapter + 1) / steps;

  return (
    <div className="ribbon" style={{ '--steps': steps } as CSSProperties}>
      <ol className="ribbon__steps" aria-label="Chapters">
        {marks.map((mark, i) => (
          <li
            key={i}
            className={`ribbon__step ribbon__step--${mark}`}
            aria-current={mark === 'current' ? 'step' : undefined}
          >
            <span className="ribbon__numeral" aria-hidden="true">
              {CHAPTER_NUMERALS[i]}
            </span>
            <span className="ribbon__seconds">{formatSeconds(LADDER[i])}</span>
            <span className="visually-hidden">
              Chapter {CHAPTER_NUMERALS[i]}: {MARK_TEXT[mark]}
            </span>
          </li>
        ))}
      </ol>
      <div
        className="ribbon__track"
        ref={trackRef}
        style={{ '--unlocked': unlocked } as CSSProperties}
        aria-hidden="true"
      >
        <div className="ribbon__unlocked" />
        <div className="ribbon__playhead" />
      </div>
    </div>
  );
}
