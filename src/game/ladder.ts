/** Helpers for showing the chapter ladder: labels, ribbon marks and the playhead. */
import { CHAPTER_NUMERALS, LADDER } from '../config';
import type { RoundState } from './round';

/** "0.1 s" or "15 s", joined by a no-break space so it never wraps. */
export function formatSeconds(seconds: number): string {
  return `${Math.round(seconds * 10) / 10}\u00a0s`;
}

const WORDS: Record<number, string> = {
  0.1: 'a tenth of a second',
  0.25: 'a quarter of a second',
  0.5: 'half a second',
  1: 'one second',
  2: 'two seconds',
  3: 'three seconds',
  4: 'four seconds',
  5: 'five seconds',
  8: 'eight seconds',
  10: 'ten seconds',
  15: 'fifteen seconds',
  30: 'thirty seconds',
};

/** A clip length in words, as a chapter's subtitle: "a tenth of a second". */
export function secondsInWords(seconds: number): string {
  return WORDS[seconds] ?? formatSeconds(seconds);
}

export function chapterName(chapter: number): string {
  return `Chapter ${CHAPTER_NUMERALS[chapter]}`;
}

/** Extra seconds the next chapter adds, or null on the last one. */
export function skipGain(round: RoundState): number | null {
  if (round.chapter >= round.lastChapter) return null;
  return Math.round((LADDER[round.chapter + 1] - LADDER[round.chapter]) * 10) / 10;
}

export type ChapterMark = 'free' | 'missed' | 'skipped' | 'current' | 'won' | 'locked';

/**
 * One mark per chapter the round can reach. "free" chapters came with the
 * starting-clip setting; each attempt used up the chapter it was made on.
 */
export function chapterMarks(round: RoundState): ChapterMark[] {
  const marks: ChapterMark[] = [];
  for (let i = 0; i <= round.lastChapter; i++) {
    const attempt = round.attempts[i - round.firstChapter];
    if (i < round.firstChapter) marks.push('free');
    else if (attempt) marks.push(attempt.kind === 'skip' ? 'skipped' : 'missed');
    else if (i === round.chapter) marks.push(round.status === 'won' ? 'won' : 'current');
    else marks.push('locked');
  }
  return marks;
}

/**
 * Where a moment `elapsed` seconds into a clip sits on the ribbon, from 0 to 1.
 * Each chapter gets an equal share of the ribbon, so the playhead races
 * through chapter I's tenth of a second and slows down in later chapters.
 */
export function ribbonFraction(elapsed: number, chapters: number = LADDER.length): number {
  const steps = LADDER.slice(0, chapters);
  let previous = 0;
  for (const [i, end] of steps.entries()) {
    if (elapsed <= end)
      return (i + Math.max(0, elapsed - previous) / (end - previous)) / steps.length;
    previous = end;
  }
  return 1;
}
