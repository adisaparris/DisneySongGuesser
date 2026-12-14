import type { Attempt } from '../game/round';
import './AttemptList.css';

/** Wrong guesses and skips so far, oldest first. */
export default function AttemptList({ attempts }: { attempts: readonly Attempt[] }) {
  if (attempts.length === 0) return null;
  return (
    <ol className="attempts" aria-label="Your attempts">
      {attempts.map((a, i) => (
        <li key={i} className={`attempts__item attempts__item--${a.kind}`}>
          <span className="attempts__mark" aria-hidden="true">
            {a.kind === 'skip' ? '–' : '✗'}
          </span>
          {a.kind === 'skip' ? (
            'Skipped'
          ) : (
            <>
              <span className="visually-hidden">Wrong: </span>
              {a.text}
            </>
          )}
        </li>
      ))}
    </ol>
  );
}
