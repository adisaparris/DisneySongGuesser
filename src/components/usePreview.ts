/**
 * Loads one fixed song's preview, for modes that can't swap in another song
 * when it won't load (Daily, challenges): they offer a retry instead. Stops
 * the music when the page goes.
 */
import { useCallback, useEffect, useState } from 'react';
import { clipPlayer } from '../audio/ClipPlayer';
import type { Song } from '../data/schema';

export function usePreview(song: Song): { ready: boolean; failed: boolean; retry: () => void } {
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const url = song.previewUrl;
    clipPlayer.load(url).then(
      () => {
        if (!cancelled) setReadyUrl(url);
      },
      (err: unknown) => {
        if (cancelled) return;
        console.warn(`The preview for ${song.id} didn't load.`, err);
        setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [song, attempt]);

  useEffect(() => () => clipPlayer.stop(), []);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return { ready: readyUrl === song.previewUrl, failed, retry };
}
