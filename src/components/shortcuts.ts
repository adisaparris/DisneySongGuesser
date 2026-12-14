/**
 * Page-wide keyboard shortcuts: Space plays, S skips, Enter goes to the next
 * song once a round is over. They're off while you're typing in a field or
 * have a button or link focused (Space and Enter already press those), and
 * when a modifier key is held. Enter in the guess box submits the guess.
 */
import { useEffect, useRef } from 'react';

export type Shortcut = 'play' | 'skip' | 'next';

type KeyInfo = {
  key: string;
  modified: boolean;
  repeat: boolean;
  /** Focus is in a text field, button, link or other control. */
  inControl: boolean;
};

export function shortcutFor({ key, modified, repeat, inControl }: KeyInfo): Shortcut | null {
  if (modified || repeat || inControl) return null;
  if (key === ' ') return 'play';
  if (key === 's' || key === 'S') return 'skip';
  if (key === 'Enter') return 'next';
  return null;
}

/** Where the shortcuts stay off: form controls, links, and anything in a dialog (the settings drawer). */
const CONTROLS =
  'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], dialog';

/** Calls the handler for each shortcut; leave one out to turn it off. */
export function useShortcuts(handlers: Partial<Record<Shortcut, () => void>>): void {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      const shortcut = shortcutFor({
        key: e.key,
        modified: e.altKey || e.ctrlKey || e.metaKey,
        repeat: e.repeat,
        inControl: e.target instanceof Element && e.target.closest(CONTROLS) !== null,
      });
      const handler = shortcut ? latest.current[shortcut] : undefined;
      if (!handler) return;
      e.preventDefault();
      handler();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
