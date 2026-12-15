import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import { newRound, type Attempt, type RoundState } from './round';
import { roundMarks, shareText } from './share';

const songs = JSON.parse(
  readFileSync(new URL('../../public/data/songs.json', import.meta.url), 'utf8'),
) as Song[];
const song = (id: string) => songs.find((s) => s.id === id)!;

const finished = (
  songId: string,
  status: 'won' | 'lost',
  chapter: number,
  attempts: Attempt[],
): RoundState => ({ ...newRound(songId), status, chapter, attempts });

describe('roundMarks', () => {
  it('marks skips, wrong songs, songs from the right movie, and the win', () => {
    const round = finished('let-it-go-2013', 'won', 3, [
      { kind: 'skip' },
      { kind: 'guess', text: 'Hakuna Matata' },
      { kind: 'guess', text: 'do you want to build a snowman' }, // also Frozen
    ]);
    expect(roundMarks(round, song('let-it-go-2013'), songs)).toEqual([
      'skip',
      'wrong',
      'close',
      'right',
    ]);
  });

  it('counts a remake or stage version of the movie as the right movie', () => {
    const round = finished('evermore-2017', 'lost', 4, [
      { kind: 'guess', text: 'Gaston' }, // 1991 film
      { kind: 'guess', text: "If I Can't Love Her" }, // Broadway, aliased to the film
      { kind: 'guess', text: 'Once Upon a Dream' }, // Sleeping Beauty: no
      { kind: 'guess', text: 'not a real song' },
      { kind: 'skip' },
    ]);
    expect(roundMarks(round, song('evermore-2017'), songs)).toEqual([
      'close',
      'close',
      'wrong',
      'wrong',
      'skip',
    ]);
  });
});

describe('shareText', () => {
  it('gives the puzzle, one mark per chapter and the clip length', () => {
    const round = finished('let-it-go-2013', 'won', 2, [
      { kind: 'skip' },
      { kind: 'guess', text: 'Frozen Heart' },
    ]);
    const marks = roundMarks(round, song('let-it-go-2013'), songs);
    expect(shareText(142, round, marks)).toBe('Disney Guessdle #142 🎵 ⬛🟨✅ (2s)');
  });

  it('shows a first-chapter win and a loss', () => {
    const first = finished('let-it-go-2013', 'won', 0, []);
    expect(shareText(1, first, ['right'])).toBe('Disney Guessdle #1 🎵 ✅ (0.1s)');
    const lost = finished('let-it-go-2013', 'lost', 4, []);
    expect(shareText(9, lost, ['skip', 'wrong', 'wrong', 'skip', 'close'])).toBe(
      'Disney Guessdle #9 🎵 ⬛🟥🟥⬛🟨 ❌',
    );
  });

  it('adds the link on its own line, and never names the song', () => {
    const round = finished('let-it-go-2013', 'won', 1, [{ kind: 'guess', text: 'Frozen Heart' }]);
    const text = shareText(
      3,
      round,
      roundMarks(round, song('let-it-go-2013'), songs),
      'https://example.test/#/daily',
    );
    expect(text).toBe('Disney Guessdle #3 🎵 🟨✅ (0.5s)\nhttps://example.test/#/daily');
    expect(text).not.toMatch(/let it go|frozen/i);
  });
});
