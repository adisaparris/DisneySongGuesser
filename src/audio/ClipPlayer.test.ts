import { describe, expect, it, vi } from 'vitest';
import { ClipPlayer } from './ClipPlayer';

/** Just enough of the Web Audio API for ClipPlayer, with the calls recorded. */
function fakeAudio() {
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const node = () => ({
    gain: param(),
    connect<T>(next: T) {
      return next;
    },
    disconnect: vi.fn(),
  });
  const sources: FakeSource[] = [];
  type FakeSource = {
    buffer: unknown;
    onended: (() => void) | null;
    connect<T>(next: T): T;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    end(): void;
  };
  const ctx = {
    state: 'suspended',
    currentTime: 10,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    createGain: node,
    createBufferSource(): FakeSource {
      const source: FakeSource = {
        buffer: null,
        onended: null,
        connect: (next) => next,
        start: vi.fn(),
        stop: vi.fn(() => source.onended?.()),
        end: () => source.onended?.(),
      };
      sources.push(source);
      return source;
    },
    decodeAudioData: vi.fn(async () => ({ duration: 30 })),
  };
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes('broken')) return { ok: false, status: 404 } as Response;
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) } as Response;
  });
  const player = new ClipPlayer({
    createContext: () => ctx as unknown as AudioContext,
    fetch: fetchMock as unknown as typeof fetch,
  });
  return { player, ctx, sources, fetchMock };
}

describe('ClipPlayer', () => {
  it('fetches and decodes each preview once', async () => {
    const { player, fetchMock } = fakeAudio();
    expect(player.isReady('a.m4a')).toBe(false);
    await Promise.all([player.load('a.m4a'), player.load('a.m4a')]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(player.isReady('a.m4a')).toBe(true);
  });

  it('lets a failed load be retried', async () => {
    const { player, fetchMock } = fakeAudio();
    await expect(player.load('broken.m4a')).rejects.toThrow(/404/);
    expect(player.isReady('broken.m4a')).toBe(false);
    await expect(player.load('broken.m4a')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps only the three most recent previews', async () => {
    const { player, fetchMock } = fakeAudio();
    for (const url of ['1', '2', '3', '4']) await player.load(url);
    expect(player.isReady('1')).toBe(false);
    expect(player.isReady('4')).toBe(true);
    await player.load('1');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('plays nothing until the preview is decoded', () => {
    const { player, sources } = fakeAudio();
    expect(player.play('a.m4a', 0, 0.1)).toBe(false);
    expect(sources).toHaveLength(0);
  });

  it('schedules an exact slice, clamped to fit the preview, and resumes the context', async () => {
    const { player, ctx, sources } = fakeAudio();
    await player.load('a.m4a');
    expect(player.play('a.m4a', 25, 15)).toBe(true);
    expect(ctx.resume).toHaveBeenCalled();
    const [when, offset, duration] = sources[0].start.mock.calls[0] as number[];
    expect(when).toBeCloseTo(10.02);
    expect(offset).toBe(15);
    expect(duration).toBe(15);
  });

  it('reports progress through the clip', async () => {
    const { player, ctx } = fakeAudio();
    await player.load('a.m4a');
    player.play('a.m4a', 0, 2);
    ctx.currentTime = 11.02;
    expect(player.playback()).toEqual({ elapsed: 1, duration: 2 });
  });

  it('calls onEnded when the clip finishes, but not when it is cut short', async () => {
    const { player, sources } = fakeAudio();
    await player.load('a.m4a');
    const first = vi.fn();
    const second = vi.fn();
    player.play('a.m4a', 0, 2, first);
    player.play('a.m4a', 0, 8, second); // replaces the first clip
    expect(first).not.toHaveBeenCalled();
    sources[1].end();
    expect(second).toHaveBeenCalledTimes(1);
    expect(player.playback()).toBeNull();
  });

  it('stop() fades out and stops the clip', async () => {
    const { player, sources } = fakeAudio();
    await player.load('a.m4a');
    const ended = vi.fn();
    player.play('a.m4a', 0, 2, ended);
    player.stop();
    expect(sources[0].stop).toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
    expect(player.playback()).toBeNull();
  });
});
