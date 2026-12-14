/**
 * The Daily Song result as text to share, e.g.
 *
 *   Disney Guessdle #142 🎵 ⬛🟥🟨✅ (8s)
 *
 * One mark per chapter used: ⬛ skipped, 🟥 a wrong song, 🟨 a wrong song
 * from the right movie, ✅ named it. A loss ends in ❌ instead of the clip
 * length. It never names the song, so it can't spoil the day for anyone.
 */
import { APP_NAME, LADDER } from '../config';
import type { Song } from '../data/schema';
import { isCorrect, normalize } from './match';
import type { RoundState } from './round';

export type Mark = 'skip' | 'wrong' | 'close' | 'right';

export const MARK_EMOJI: Record<Mark, string> = {
  skip: '⬛',
  wrong: '🟥',
  close: '🟨',
  right: '✅',
};

function movieNames(song: Pick<Song, 'movie' | 'movieAliases'>): Set<string> {
  return new Set([song.movie, ...song.movieAliases].map(normalize));
}

/** The marks for a finished round, oldest first. */
export function roundMarks(round: RoundState, answer: Song, songs: readonly Song[]): Mark[] {
  const answerMovies = movieNames(answer);
  const marks = round.attempts.map((a): Mark => {
    if (a.kind === 'skip') return 'skip';
    // A guess is matched to songs by its normalized title, never by ID.
    const sameMovie = songs.some(
      (s) => isCorrect(a.text, s) && [...movieNames(s)].some((m) => answerMovies.has(m)),
    );
    return sameMovie ? 'close' : 'wrong';
  });
  return round.status === 'won' ? [...marks, 'right'] : marks;
}

/** Seconds as the share text shows them: 0.1s, 2s, 15s. */
const compactSeconds = (s: number) => `${s}s`;

export function shareText(
  puzzle: number,
  round: RoundState,
  marks: readonly Mark[],
  url?: string,
): string {
  const squares = marks.map((m) => MARK_EMOJI[m]).join('');
  const outcome = round.status === 'won' ? `(${compactSeconds(LADDER[round.chapter])})` : '❌';
  const line = `${APP_NAME} #${puzzle} 🎵 ${squares} ${outcome}`;
  return url ? `${line}\n${url}` : line;
}
