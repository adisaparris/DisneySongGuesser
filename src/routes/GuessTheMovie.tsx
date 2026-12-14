/**
 * Guess the Movie: the same clips and chapters, but the answer is the movie
 * or show the song is from. Any version counts (see isMovieCorrect), and the
 * mode keeps its own streak.
 */
import EndlessGame, { type EndlessMode } from './EndlessGame';

const GUESS_THE_MOVIE: EndlessMode = {
  answer: 'movie',
  keys: { game: 'movie:game', streak: 'movie:streak', bag: 'movie:bag' },
  intro: 'Name the movie or show each song is from. Any version counts.',
};

export default function GuessTheMovie() {
  return <EndlessGame mode={GUESS_THE_MOVIE} />;
}
