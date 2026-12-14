/**
 * The book's ornaments: original SVG drawings, all decoration (hidden from
 * screen readers). They draw in currentColor, which .ornament sets to gold.
 * No castles, mouse ears, characters or borrowed lettering.
 */

type Props = { className?: string };

const svg = (className: string | undefined, base: string) => ({
  className: ['ornament', base, className].filter(Boolean).join(' '),
  'aria-hidden': true,
  focusable: false,
});

/** One arm of the flourish, drawn from the centre outwards to the left. */
const ARM =
  'M106 12 C 94 12, 87 6.5, 76 7.5 C 65 8.5, 61 15.5, 49 15.3 C 39 15.1, 35 9.2, 27.5 9.6 ' +
  'C 21 10, 18.8 15.4, 23.2 16.9 C 26.6 18, 29.2 14.6, 26.6 12.9';
const TWIG = 'M76 7.5 C 74 4.5, 70.5 3.6, 68 4.6 M49 15.3 C 51.5 18, 55 18.6, 57.6 17.4';

/** A horizontal flourish: scrolled arms either side of a four-point star. */
export function Flourish({ className }: Props) {
  return (
    <svg viewBox="0 0 240 24" width="240" height="24" {...svg(className, 'flourish')}>
      <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
        <path d={ARM} />
        <path d={TWIG} />
        <g transform="matrix(-1 0 0 1 240 0)">
          <path d={ARM} />
          <path d={TWIG} />
        </g>
      </g>
      <g fill="currentColor">
        <path d="M120 2.2 C 120.9 8, 123.4 10.9, 129.6 12 C 123.4 13.1, 120.9 16, 120 21.8 C 119.1 16, 116.6 13.1, 110.4 12 C 116.6 10.9, 119.1 8, 120 2.2 Z" />
        <circle cx="107.6" cy="12" r="1.7" />
        <circle cx="132.4" cy="12" r="1.7" />
      </g>
    </svg>
  );
}

/** A four-point sparkle with curved sides. */
export function Sparkle({ className }: Props) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" {...svg(className, 'sparkle')}>
      <path
        fill="currentColor"
        d="M12 1 C 12.8 7.5, 16.5 11.2, 23 12 C 16.5 12.8, 12.8 16.5, 12 23 C 11.2 16.5, 7.5 12.8, 1 12 C 7.5 11.2, 11.2 7.5, 12 1 Z"
      />
    </svg>
  );
}

/** A writing quill: the feather, its shaft, and the nib. */
export function Quill({ className }: Props) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" {...svg(className, 'quill')}>
      <path
        fill="currentColor"
        d="M21.6 2.4 C 14.7 2.7, 9 7.2, 6.8 14 C 6.4 15.2, 6.2 16.4, 6.1 17.6 L 8 17 L 9.2 15.5 L 9.6 16.5 C 15.5 14.2, 20.2 9.1, 21.6 2.4 Z"
      />
      <path
        fill="none"
        stroke="var(--color-page)"
        strokeWidth="0.9"
        strokeLinecap="round"
        d="M19.4 4.7 L 9.1 15.1"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        d="M8 16.2 L 3.2 21"
      />
    </svg>
  );
}

/** A frame corner, drawn for the top left; CSS turns it for the others. */
export function Corner({ className }: Props) {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" {...svg(className, 'corner')}>
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path strokeWidth="1.6" d="M3 29 V 9 C 3 5.7, 5.7 3, 9 3 H 29" />
        <path strokeWidth="1.2" d="M8.5 25 C 8.5 15.5, 15.5 8.5, 25 8.5" />
        <path
          strokeWidth="1.1"
          d="M14 3 C 15.5 6, 18.5 6.6, 20.5 4.4 M3 14 C 6 15.5, 6.6 18.5, 4.4 20.5"
        />
      </g>
      <circle cx="9.6" cy="9.6" r="2.4" fill="currentColor" />
    </svg>
  );
}
