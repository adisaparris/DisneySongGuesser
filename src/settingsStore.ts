/**
 * The player's settings, saved under aksb:v1:settings and shared by every
 * component that reads them. main.tsx keeps the page's motion preference and
 * the audio volume in step with them.
 */
import { useSyncExternalStore } from 'react';
import { sanitizeSettings, type Settings } from './game/settings';
import { store } from './storage';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

let current: Settings = sanitizeSettings(store.read('settings', isObject));
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return current;
}

/** Applies a change, saves it, and tells subscribers. Returns the new settings. */
export function updateSettings(change: Partial<Settings>): Settings {
  const next = sanitizeSettings({ ...current, ...change });
  if (JSON.stringify(next) === JSON.stringify(current)) return current;
  current = next;
  store.write('settings', next);
  for (const listener of listeners) listener();
  return current;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, getSettings);
}
