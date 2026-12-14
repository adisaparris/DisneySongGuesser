import { describe, expect, it, vi } from 'vitest';
import { createStore, STORAGE_PREFIX } from './storage';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

type Streak = { current: number; best: number };
const isStreak = (v: unknown): v is Streak =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Streak).current === 'number' &&
  typeof (v as Streak).best === 'number';

describe('storage', () => {
  it('writes JSON under a versioned key and reads it back', () => {
    const backend = fakeStorage();
    const store = createStore(backend);
    store.write('unlimited:streak', { current: 2, best: 5 });
    expect(backend.data.get('aksb:v1:unlimited:streak')).toBe('{"current":2,"best":5}');
    expect(STORAGE_PREFIX).toBe('aksb:v1:');
    expect(store.read('unlimited:streak', isStreak)).toEqual({ current: 2, best: 5 });
  });

  it('returns null for missing, corrupt or wrongly shaped data', () => {
    const backend = fakeStorage();
    const store = createStore(backend);
    expect(store.read('unlimited:streak', isStreak)).toBeNull();
    backend.data.set('aksb:v1:unlimited:streak', '{not json');
    expect(store.read('unlimited:streak', isStreak)).toBeNull();
    backend.data.set('aksb:v1:unlimited:streak', '{"current":"lots"}');
    expect(store.read('unlimited:streak', isStreak)).toBeNull();
  });

  it('removes keys', () => {
    const store = createStore(fakeStorage());
    store.write('unlimited:bag', ['a']);
    store.remove('unlimited:bag');
    expect(store.read('unlimited:bag', Array.isArray)).toBeNull();
  });

  it('works in memory when localStorage is unavailable', () => {
    const store = createStore(null);
    store.write('unlimited:streak', { current: 1, best: 1 });
    expect(store.read('unlimited:streak', isStreak)).toEqual({ current: 1, best: 1 });
  });

  it('falls back to memory when a write fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const backend = fakeStorage();
    backend.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const store = createStore(backend);
    store.write('unlimited:streak', { current: 3, best: 3 });
    expect(store.read('unlimited:streak', isStreak)).toEqual({ current: 3, best: 3 });
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
