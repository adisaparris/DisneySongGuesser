/** Loads the generated data files (public/data/*.json) once per page load. */
import { useCallback, useEffect, useState } from 'react';
import { isDailySchedule, type DailySchedule, type Song } from './schema';

function loader<T>(file: string, check: (data: unknown) => T): () => Promise<T> {
  let loading: Promise<T> | null = null;
  return () => {
    // BASE_URL is "/<repo-name>/" on GitHub Pages, so this never assumes the site root.
    loading ??= fetch(`${import.meta.env.BASE_URL}data/${file}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${file}`);
        return res.json() as Promise<unknown>;
      })
      .then(check)
      .catch((err: unknown) => {
        loading = null;
        throw err;
      });
    return loading;
  };
}

export const loadSongs = loader('songs.json', (data) => {
  if (!Array.isArray(data) || data.length === 0) throw new Error('songs.json has no songs');
  return data as Song[];
});

export const loadDailySchedule = loader('daily.json', (data) => {
  if (!isDailySchedule(data)) throw new Error('daily.json is not a valid schedule');
  return data;
});

type Loaded<T> = { data: T | null; error: Error | null; retry: () => void };

function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (value) => {
        if (!cancelled) setData(value);
      },
      (err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error(String(err)));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  return { data, error, retry };
}

export function useSongs(): { songs: Song[] | null; error: Error | null; retry: () => void } {
  const { data, error, retry } = useLoaded(loadSongs);
  return { songs: data, error, retry };
}

export function useDailySchedule(): Loaded<DailySchedule> {
  return useLoaded(loadDailySchedule);
}
