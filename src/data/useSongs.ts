/** Loads the generated song list (public/data/songs.json) once per page load. */
import { useCallback, useEffect, useState } from 'react';
import type { Song } from './schema';

let loading: Promise<Song[]> | null = null;

export function loadSongs(): Promise<Song[]> {
  // BASE_URL is "/<repo-name>/" on GitHub Pages, so this never assumes the site root.
  loading ??= fetch(`${import.meta.env.BASE_URL}data/songs.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} loading songs.json`);
      return res.json() as Promise<unknown>;
    })
    .then((data) => {
      if (!Array.isArray(data) || data.length === 0) throw new Error('songs.json has no songs');
      return data as Song[];
    })
    .catch((err: unknown) => {
      loading = null;
      throw err;
    });
  return loading;
}

export function useSongs(): { songs: Song[] | null; error: Error | null; retry: () => void } {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadSongs().then(
      (list) => {
        if (!cancelled) setSongs(list);
      },
      (err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error(String(err)));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  return { songs, error, retry };
}
