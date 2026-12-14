import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { AnswerKind } from '../game/match';
import type { Suggestion } from '../game/suggest';
import { Quill } from '../theme/ornaments';
import './GuessBox.css';

type Props = {
  suggest: (query: string) => Suggestion[];
  onGuess: (text: string) => void;
  /** Space in the empty box plays the clip, as it does outside it. */
  onPlay: () => void;
  autoFocus?: boolean;
  /** What the player is naming. */
  answer?: AnswerKind;
};

const WORDING: Record<AnswerKind, { label: string; placeholder: string; list: string }> = {
  song: {
    label: 'Your guess: the song’s title',
    placeholder: 'Name the song…',
    list: 'Song titles',
  },
  movie: {
    label: 'Your guess: the movie or show the song is from',
    placeholder: 'Name the movie or show…',
    list: 'Movies and shows',
  },
};

/**
 * The guess input: an ARIA combobox with a fuzzy list of every title (and,
 * when naming a song, every song of a movie whose name is typed).
 * Arrow keys move through the list (the top match starts highlighted) and
 * Enter guesses the highlighted title. Tapping a title fills the box, so a
 * mis-tap doesn't cost a chapter; "Guess" then submits it.
 */
export default function GuessBox({ suggest, onGuess, onPlay, autoFocus, answer = 'song' }: Props) {
  const wording = WORDING[answer];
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
        const next = (activeIndex + step + suggestions.length) % suggestions.length;
        setActive(next);
        // The list scrolls past about five lines, so keep the highlighted one in view.
        document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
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
        {wording.label}
      </label>
      <div className="guess-box__field">
        <Quill className="guess-box__quill" />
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
          placeholder={wording.placeholder}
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
          aria-label={wording.list}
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
              // Only a real move picks an option: arrowing scrolls the list and the page, sliding
              // options under a resting pointer, and that mustn't steal the keyboard's choice.
              onMouseMove={(e) => {
                if (e.movementX !== 0 || e.movementY !== 0) setActive(i);
              }}
              onClick={() => choose(s.title)}
            >
              <span className="guess-box__title">{s.title}</span>
              <span className="guess-box__movie">{s.detail}</span>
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
