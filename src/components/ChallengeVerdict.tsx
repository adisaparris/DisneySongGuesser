import { useEffect, useRef } from 'react';
import { compareResults, type Challenge } from '../game/challenge';
import { score, type RoundState } from '../game/round';
import './ChallengeVerdict.css';

/**
 * How the friend did against the sender, shown above the reveal. It takes
 * focus when it appears (the reveal doesn't, here), so screen readers hear
 * who won first.
 */
export default function ChallengeVerdict({
  challenge,
  round,
}: {
  challenge: Challenge;
  round: RoundState;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const won = score(round);
  const { outcome, headline, detail } = compareResults(challenge, won === null ? null : won - 1);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className={`verdict verdict--${outcome}`} aria-labelledby="verdict-headline">
      <h2 id="verdict-headline" className="verdict__headline" ref={headingRef} tabIndex={-1}>
        {headline}
      </h2>
      <p className="verdict__detail">{detail}</p>
    </section>
  );
}
