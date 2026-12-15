import { useId, useState } from 'react';
import {
  challengeFromRound,
  challengeMessage,
  encodeChallenge,
  NAME_MAX,
  randomSalt,
  type ChallengeMode,
} from '../game/challenge';
import type { DateKey } from '../game/dates';
import type { RoundState } from '../game/round';
import { store } from '../storage';
import ShareButton from './ShareButton';
import './ChallengeFriend.css';

const isString = (v: unknown): v is string => typeof v === 'string';

/** A link to the page for a challenge code, wherever the site is served from. */
function challengeUrl(code: string): string {
  return `${location.origin}${location.pathname}#/c/${code}`;
}

type Props = {
  /** The finished round to challenge someone with. */
  round: RoundState;
  mode: ChallengeMode;
  /** Daily challenges carry their day. */
  date?: DateKey;
};

/**
 * "Challenge a friend": opens to an optional name and a button that shares a
 * link to the same round. The link never shows the song.
 */
export default function ChallengeFriend({ round, mode, date }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(() => store.read('challenge:name', isString) ?? '');
  // One salt per result screen, so the link holds still while the name is typed.
  const [salt] = useState(() => randomSalt());

  const challenge = challengeFromRound(round, mode, { date, name });
  const text = challengeMessage(challenge, challengeUrl(encodeChallenge(challenge, salt)));

  return (
    <div className="challenge-friend">
      <button
        type="button"
        className="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((o) => !o)}
      >
        Challenge a friend
      </button>
      {/* A form, so Enter in the name field sends the challenge. */}
      <form
        id={`${id}-panel`}
        className="challenge-friend__panel"
        hidden={!open}
        onSubmit={(e) => e.preventDefault()}
      >
        <p className="challenge-friend__hint">
          They’ll hear the same clips without seeing the song, then see how you both did.
        </p>
        <label className="challenge-friend__label" htmlFor={`${id}-name`}>
          Your name <span className="challenge-friend__optional">(optional)</span>
        </label>
        <input
          id={`${id}-name`}
          className="challenge-friend__name"
          type="text"
          autoComplete="nickname"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            store.write('challenge:name', e.target.value);
          }}
        />
        <ShareButton
          text={text}
          label="Send the challenge"
          textLabel="Your challenge link"
          submit
        />
      </form>
    </div>
  );
}
