/**
 * Answer matching. Answers are compared as normalized strings (plus aliases),
 * never by song ID. Shared with scripts/ (run directly by Node), so imports in
 * this file must use explicit .ts extensions.
 */

/**
 * Normalizes a title for comparison: lowercase, accents stripped, "&" → "and",
 * apostrophes dropped ("Wan'na" → "wanna"), other punctuation → spaces, and a
 * leading "the" removed.
 */
export function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '');
}

/** True when a guess names the song: its title or one of its aliases, after normalizing. */
export function isCorrect(
  guess: string,
  answer: { title: string; aliases: readonly string[] },
): boolean {
  const g = normalize(guess);
  if (!g) return false;
  return [answer.title, ...answer.aliases].some((a) => normalize(a) === g);
}

/**
 * A movie's title without a trailing qualifier, so every version of a story
 * shares one name: "Aladdin (Broadway)" → "Aladdin".
 */
export function baseMovieTitle(movie: string): string {
  return movie.replace(/\s*\([^()]*\)\s*$/, '').trim() || movie.trim();
}

/**
 * True when a guess names the song's movie or show: its title or one of its
 * aliases, after normalizing. Versions count as the same answer: remakes share
 * a title already ("Beauty and the Beast" is the 1991 film and the 2017 one),
 * and a qualifier such as "(Broadway)" is ignored on both sides.
 */
export function isMovieCorrect(
  guess: string,
  answer: { movie: string; movieAliases: readonly string[] },
): boolean {
  const g = normalize(baseMovieTitle(guess));
  if (!g) return false;
  return [answer.movie, ...answer.movieAliases].some((m) => normalize(baseMovieTitle(m)) === g);
}

/** What a mode asks the player to name. */
export type AnswerKind = 'song' | 'movie';

/** True when a guess is right for the mode: the song's title, or its movie or show. */
export function matchesAnswer(
  kind: AnswerKind,
  guess: string,
  answer: {
    title: string;
    aliases: readonly string[];
    movie: string;
    movieAliases: readonly string[];
  },
): boolean {
  return kind === 'movie' ? isMovieCorrect(guess, answer) : isCorrect(guess, answer);
}
