import { useState } from 'react';
import './ShareButton.css';

type Outcome = 'idle' | 'copied' | 'failed';

/** Phones get the share sheet; elsewhere the text goes to the clipboard. */
function prefersShareSheet(): boolean {
  return (
    typeof navigator.share === 'function' &&
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
  );
}

type Props = {
  text: string;
  /** The button's words. */
  label?: string;
  /** Names the text shown for copying by hand when sharing fails. */
  textLabel?: string;
  /** Makes it its form's submit button, so Enter in the form's field shares. */
  submit?: boolean;
};

/**
 * Shares text (a result, a challenge link) with the Web Share API or the
 * clipboard. If both fail, the text is shown so it can be copied by hand.
 */
export default function ShareButton({
  text,
  label = 'Share your result',
  textLabel = 'Your result',
  submit = false,
}: Props) {
  const [outcome, setOutcome] = useState<Outcome>('idle');

  async function share() {
    if (prefersShareSheet()) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        // Closing the share sheet is a choice, not a failure.
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setOutcome('copied');
    } catch {
      setOutcome('failed');
    }
  }

  return (
    <div className="share">
      <button
        type={submit ? 'submit' : 'button'}
        className="button button--primary"
        onClick={() => void share()}
      >
        {label}
      </button>
      <p className="share__status" role="status">
        {outcome === 'copied' && 'Copied. Paste it wherever you like.'}
        {outcome === 'failed' && 'Couldn’t copy it. Select the text below and copy it yourself.'}
      </p>
      {outcome === 'failed' && (
        <textarea
          className="share__text"
          readOnly
          value={text}
          rows={3}
          aria-label={textLabel}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </div>
  );
}
