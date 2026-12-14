/** Unlimited, the default mode: name the song, as many as you like. */
import EndlessGame, { type EndlessMode } from './EndlessGame';

const UNLIMITED: EndlessMode = {
  answer: 'song',
  keys: { game: 'unlimited:game', streak: 'unlimited:streak', bag: 'unlimited:bag' },
};

export default function Unlimited() {
  return <EndlessGame mode={UNLIMITED} />;
}
