/**
 * Phase 0 audio spike (developer page at #/spike).
 *
 * Plays one hard-coded Apple preview at each step of the reveal ladder with
 * two engines, so we can hear and measure whether a 0.1 s clip is really
 * 0.1 s on desktop Chrome and iPhone Safari, and see whether CORS lets us use
 * Web Audio. Findings are in src/spike/FINDINGS.md.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { randomOffset } from '../audio/clipMath';
import { CHAPTER_NUMERALS, LADDER, PREVIEW_LENGTH_S } from '../config';
import { MediaElementClipEngine, type MediaPlayReport } from './mediaElementEngine';
import {
  WebAudioClipEngine,
  type ContextInfo,
  type LoadReport,
  type WebAudioPlayReport,
} from './webAudioEngine';
import './SpikePage.css';

/** One known-good preview, found once with the iTunes Search API (trackId 1440800842). */
const TRACK = {
  title: 'Under the Sea',
  movie: 'The Little Mermaid',
  year: 1989,
  artist: 'Samuel E. Wright',
  previewUrl:
    'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/96/8b/31/968b311d-5de1-6e41-6d7c-232531c5f6b7/mzaf_14548831440903679312.plus.aac.p.m4a',
  appleMusicUrl:
    'https://music.apple.com/us/album/under-the-sea-soundtrack-version/1440800202?i=1440800842',
};

type EngineKind = 'webaudio' | 'media';

type LoadState =
  { kind: 'loading' } | { kind: 'ok'; report: LoadReport } | { kind: 'error'; message: string };

type LogEntry = {
  id: number;
  engine: string;
  requested: number;
  offset: number;
  summary: string;
  warn: boolean;
};

const ENGINE_LABEL: Record<EngineKind, string> = {
  webaudio: 'Web Audio',
  media: '<audio> element',
};

const s3 = (seconds: number) => `${seconds.toFixed(3)} s`;

function describeError(err: unknown): string {
  if (err instanceof TypeError) {
    return `${err.name}: ${err.message}. The browser would not hand the audio bytes to the page, which is what a missing CORS header looks like.`;
  }
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return String(err);
}

function webAudioSummary(r: WebAudioPlayReport): Pick<LogEntry, 'summary' | 'warn'> {
  if (r.stoppedEarly) return { summary: 'Stopped early.', warn: false };
  return {
    summary: `Played exactly ${s3(r.duration)} (${r.samples.toLocaleString()} samples). "ended" fired ${s3(r.observedS)} after the scheduled start.`,
    warn: false,
  };
}

function mediaSummary(r: MediaPlayReport): Pick<LogEntry, 'summary' | 'warn'> {
  if (r.stoppedEarly) return { summary: 'Stopped early.', warn: false };
  const errorMs = Math.round((r.mediaS - r.duration) * 1000);
  return {
    summary: `Media clock advanced ${s3(r.mediaS)} (${errorMs >= 0 ? '+' : ''}${errorMs} ms off). Timer ran ${s3(r.wallS)}; started ${Math.round(r.startLatencyMs)} ms after the tap.`,
    warn: Math.abs(errorMs) > 50,
  };
}

export default function SpikePage() {
  const [webAudio] = useState(() => new WebAudioClipEngine(TRACK.previewUrl));
  const mediaRef = useRef<MediaElementClipEngine | null>(null);
  const rafRef = useRef(0);
  const nextLogId = useRef(1);

  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [engine, setEngine] = useState<EngineKind>('webaudio');
  const [offsetText, setOffsetText] = useState('0');
  const [volume, setVolume] = useState(0.8);
  const [active, setActive] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [ctxInfo, setCtxInfo] = useState<ContextInfo | null>(null);

  const offset = Math.min(Math.max(Number(offsetText) || 0, 0), PREVIEW_LENGTH_S);

  function media(): MediaElementClipEngine {
    mediaRef.current ??= new MediaElementClipEngine(TRACK.previewUrl);
    return mediaRef.current;
  }

  function addLog(entry: Omit<LogEntry, 'id'>) {
    const id = nextLogId.current++;
    setLog((prev) => [{ id, ...entry }, ...prev].slice(0, 30));
  }

  function trackProgress(read: () => number | null) {
    cancelAnimationFrame(rafRef.current);
    const tick = () => {
      const p = read();
      setProgress(p);
      if (p === null) setActive(null);
      else rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  /** Runs inside the click/key handler so audio unlocks on iOS. */
  function playChapter(index: number) {
    const duration = LADDER[index];
    const base = { engine: ENGINE_LABEL[engine], requested: duration };
    setActive(index);

    if (engine === 'webaudio') {
      mediaRef.current?.stop();
      webAudio
        .play(offset, duration, volume, (r) => {
          addLog({ ...base, offset: r.offset, ...webAudioSummary(r) });
          setCtxInfo(webAudio.info());
        })
        .then(() => {
          setCtxInfo(webAudio.info());
          trackProgress(() => webAudio.progress());
        })
        .catch((err: unknown) => {
          setActive(null);
          addLog({ ...base, offset, summary: describeError(err), warn: true });
        });
    } else {
      webAudio.stop();
      const m = media();
      m.play(offset, duration, volume, (r) => {
        addLog({ ...base, offset: r.offset, ...mediaSummary(r) });
      }).catch((err: unknown) => {
        m.stop();
        setActive(null);
        addLog({ ...base, offset, summary: describeError(err), warn: true });
      });
      trackProgress(() => m.progress());
    }
  }

  function stopAll() {
    webAudio.stop();
    mediaRef.current?.stop();
  }

  // Fetch + decode on load: this is the CORS check, and it needs no tap.
  useEffect(() => {
    let cancelled = false;
    webAudio.load().then(
      (report) => {
        if (!cancelled) setLoad({ kind: 'ok', report });
      },
      (err: unknown) => {
        if (cancelled) return;
        setLoad({ kind: 'error', message: describeError(err) });
        setEngine('media');
      },
    );
    return () => {
      cancelled = true;
      webAudio.stop();
    };
  }, [webAudio]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      mediaRef.current?.stop();
    };
  }, []);

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'number') return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= LADDER.length) {
      e.preventDefault();
      playChapter(n - 1);
    } else if (e.key === 'Escape') {
      stopAll();
    }
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <section className="spike">
      <h2>Audio spike</h2>
      <p>
        A developer page for Phase 0. It plays one Apple preview at each step of the reveal ladder,
        using two different playback methods, and measures how long each clip really lasts. Keys{' '}
        <kbd>1</kbd>–<kbd>5</kbd> play the chapters, <kbd>Esc</kbd> stops.
      </p>

      <div className="spike-card">
        <p className="spike-track">
          <strong>{TRACK.title}</strong> · {TRACK.movie} ({TRACK.year}) · {TRACK.artist}
        </p>
        <a href={TRACK.appleMusicUrl} target="_blank" rel="noreferrer">
          Open in Apple Music
        </a>
      </div>

      <div className="spike-card" aria-live="polite">
        <h3>1 · CORS check</h3>
        {load.kind === 'loading' && <p>Fetching and decoding the preview…</p>}
        {load.kind === 'ok' && (
          <p className="spike-ok" data-testid="cors-result" data-cors="allowed">
            ✓ CORS allowed. Fetched {(load.report.bytes / 1024).toFixed(0)} KB (HTTP{' '}
            {load.report.status}, {load.report.contentType ?? 'no content type'}) in{' '}
            {Math.round(load.report.fetchMs)} ms, decoded {load.report.durationS.toFixed(2)} s at{' '}
            {load.report.sampleRate.toLocaleString()} Hz, {load.report.channels} ch in{' '}
            {Math.round(load.report.decodeMs)} ms. Web Audio is usable.
          </p>
        )}
        {load.kind === 'error' && (
          <p className="spike-bad" data-testid="cors-result" data-cors="blocked">
            ✗ {load.message} Switched to the &lt;audio&gt; engine.
          </p>
        )}
      </div>

      <fieldset className="spike-card spike-engines">
        <legend>2 · Engine</legend>
        {(Object.keys(ENGINE_LABEL) as EngineKind[]).map((kind) => (
          <label key={kind}>
            <input
              type="radio"
              name="engine"
              value={kind}
              checked={engine === kind}
              disabled={kind === 'webaudio' && load.kind === 'error'}
              onChange={() => {
                stopAll();
                setEngine(kind);
              }}
            />{' '}
            {ENGINE_LABEL[kind]}
            {kind === 'webaudio' ? ' (sample-accurate)' : ' (timer-based fallback)'}
          </label>
        ))}
      </fieldset>

      <div className="spike-card spike-controls">
        <label>
          Start offset (s){' '}
          <input
            type="number"
            min={0}
            max={PREVIEW_LENGTH_S}
            step={0.1}
            value={offsetText}
            onChange={(e) => setOffsetText(e.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={() =>
            setOffsetText(randomOffset(LADDER[LADDER.length - 1], PREVIEW_LENGTH_S).toFixed(1))
          }
        >
          Random offset
        </button>
        <label>
          Volume{' '}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="spike-ladder">
        {LADDER.map((seconds, i) => (
          <button
            key={seconds}
            type="button"
            className="spike-chapter"
            aria-pressed={active === i}
            onClick={() => playChapter(i)}
          >
            <span className="spike-numeral">{CHAPTER_NUMERALS[i]}</span>
            <span>{seconds} s</span>
          </button>
        ))}
        <button type="button" className="spike-stop" onClick={stopAll}>
          Stop
        </button>
      </div>

      <div
        className="spike-progress"
        role="progressbar"
        aria-label="Clip progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((progress ?? 0) * 100)}
      >
        <div style={{ width: `${(progress ?? 0) * 100}%` }} />
      </div>

      <h3>3 · Log</h3>
      {log.length === 0 ? (
        <p>Play a chapter to see measurements.</p>
      ) : (
        <ol className="spike-log" data-testid="log">
          {log.map((entry) => (
            <li key={entry.id} className={entry.warn ? 'spike-bad' : undefined}>
              <strong>
                {entry.engine} · {entry.requested} s @ {entry.offset.toFixed(2)} s:
              </strong>{' '}
              {entry.summary}
            </li>
          ))}
        </ol>
      )}

      <h3>Environment</h3>
      <dl className="spike-env">
        <dt>Browser</dt>
        <dd>{navigator.userAgent}</dd>
        <dt>AudioContext</dt>
        <dd>
          {ctxInfo
            ? `${ctxInfo.state}, ${ctxInfo.sampleRate.toLocaleString()} Hz, base latency ${
                ctxInfo.baseLatency === null
                  ? 'n/a'
                  : `${(ctxInfo.baseLatency * 1000).toFixed(1)} ms`
              }, output latency ${
                ctxInfo.outputLatency === null
                  ? 'n/a'
                  : `${(ctxInfo.outputLatency * 1000).toFixed(1)} ms`
              }`
            : 'Not started yet (play a chapter).'}
        </dd>
        <dt>Audio session</dt>
        <dd>
          {!ctxInfo
            ? 'Not started yet.'
            : ctxInfo.audioSession
              ? `"${ctxInfo.audioSession}" (plays even with the iPhone's silent switch on)`
              : 'Not supported (only Safari 16.4+ has navigator.audioSession).'}
        </dd>
      </dl>
    </section>
  );
}
