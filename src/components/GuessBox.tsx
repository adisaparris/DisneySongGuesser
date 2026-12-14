import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { Suggestion } from '../game/suggest';
import './GuessBox.css';

type Props = {
  suggest: (query: string) => Suggestion[];
  onGuess: (text: string) => void;
  /** Space in the empty box plays the clip, as it does outside it. */
  onPlay: () => void;
  autoFocus?: boolean;
};

/**
 * The guess input: an ARIA combobox with a fuzzy list of every title.
 * Arrow keys move through the list (the top match starts highlighted) and
 * Enter guesses the highlighted title. Tapping a title fills the box, so a
 * mis-tap doesn't cost a chapter; "Guess" then submits it.
 */
export default function GuessBox({ suggest, onGuess, onPlay, autoFocus }: Props) {
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const suggestions = useMemo(() => (open ? suggest(value) : []), [open, suggest, value]);
  const expanded = suggestions.length > 0;
  const activeIndex = Math.min(active, suggestions.length - 1);
  const optionId = (i: number) => `${id}-option-${i}`;

  function submit(text: string) {
    const guess = text.trim();
    if (!guess) return;
    onGuess(guess);
    setValue('');
    setOpen(false);
    setActive(0);
  }

  function submitCurrent() {
    submit(expanded ? suggestions[activeIndex].title : value);
  }

  function choose(title: string) {
    setValue(title);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault();
        if (!expanded) {
          setOpen(true);
          return;
        }
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setActive((activeIndex + step + suggestions.length) % suggestions.length);
        return;
      }
      case 'Enter':
        e.preventDefault();
        submitCurrent();
        return;
      case 'Escape':
        if (expanded) setOpen(false);
        else setValue('');
        return;
      case ' ':
        if (value === '') {
          e.preventDefault();
          onPlay();
        }
        return;
    }
  }

  return (
    <form
      className="guess-box"
      onSubmit={(e) => {
        e.preventDefault();
        submitCurrent();
      }}
    >
      <label htmlFor={inputId} className="visually-hidden">
        Your guess: the song’s title
      </label>
      <div className="guess-box__field">
        <input
          id={inputId}
          className="guess-box__input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded ? optionId(activeIndex) : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder="Name the song…"
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label="Song titles"
          className="guess-box__list"
          hidden={!expanded}
        >
          {suggestions.map((s, i) => (
            <li
              key={s.title}
              id={optionId(i)}
              role="option"
              aria-selected={i === activeIndex}
              className="guess-box__option"
              // Keep focus in the input so the list doesn't close before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(s.title)}
            >
              <span className="guess-box__title">{s.title}</span>
              <span className="guess-box__movie">{s.movie}</span>
            </li>
          ))}
        </ul>
      </div>
      <button type="submit" className="button button--primary">
        Guess
      </button>
    </form>
  );
}
