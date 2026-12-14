/**
 * All persistence goes through here. Keys are versioned (`aksb:v1:…`): when a
 * stored shape changes incompatibly, bump the version so old data is ignored
 * instead of misread.
 *
 * Reads are checked with a type guard, so hand-edited or stale data falls back
 * to the default. If localStorage is unavailable (blocked, or some private
 * modes) or full, values live in memory for the session instead.
 */

export const STORAGE_PREFIX = 'aksb:v1:';

/** Every key the app stores. */
export type StorageKey =
  /** The current Unlimited round and the song drawn for the next one. */
  | 'unlimited:game'
  /** Unlimited mode's current and best streak. */
  | 'unlimited:streak'
  /** Song IDs already played in the current pass through the pool. */
  | 'unlimited:bag'
  /** Guess the Movie's round and next song, streak, and shuffle bag (as for Unlimited). */
  | 'movie:game'
  | 'movie:streak'
  | 'movie:bag'
  /** The player's settings (difficulty, filters, starting clip, volume, motion). */
  | 'settings'
  /** The latest Daily Song round, finished or not, with its date. */
  | 'daily:game'
  /** Daily games played and won, wins by chapter, and the daily streak. */
  | 'daily:stats'
  /** The name the player puts on challenges they send. */
  | 'challenge:name'
  /** The latest challenge played from a link: its code and the round. */
  | 'challenge:game';

type Backend = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type Store = {
  read<T>(key: StorageKey, isValid: (value: unknown) => value is T): T | null;
  write(key: StorageKey, value: unknown): void;
  remove(key: StorageKey): void;
};

function memoryBackend(): Backend {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

export function createStore(backend: Backend | null): Store {
  const fallback = memoryBackend();
  let primary = backend;
  return {
    read(key, isValid) {
      const name = STORAGE_PREFIX + key;
      let raw: string | null;
      try {
        raw = primary?.getItem(name) ?? fallback.getItem(name);
      } catch {
        raw = fallback.getItem(name);
      }
      if (raw === null) return null;
      try {
        const value: unknown = JSON.parse(raw);
        return isValid(value) ? value : null;
      } catch {
        return null;
      }
    },
    write(key, value) {
      const name = STORAGE_PREFIX + key;
      const raw = JSON.stringify(value);
      fallback.setItem(name, raw);
      if (!primary) return;
      try {
        primary.setItem(name, raw);
      } catch (err) {
        // Full or blocked: keep going in memory for the rest of the session.
        console.warn(`Couldn't save ${name}; keeping it in memory instead.`, err);
        primary = null;
      }
    },
    remove(key) {
      const name = STORAGE_PREFIX + key;
      fallback.removeItem(name);
      try {
        primary?.removeItem(name);
      } catch {
        // Nothing to do: it's gone from memory either way.
      }
    },
  };
}

function browserStorage(): Backend | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const probe = `${STORAGE_PREFIX}probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

/** The app's store, backed by localStorage when it works. */
export const store: Store = createStore(browserStorage());
