/**
 * The only iTunes Search/Lookup API client in the project. The app never calls
 * the API; it only streams the preview URLs this writes into songs.json.
 *
 * - At most one request every 3.5 s (Apple allows roughly 20 a minute).
 * - Backs off and retries on 403/429/5xx and network errors.
 * - Caches every raw response in data/.cache/ (git-ignored), so reruns are free.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ItunesTrack } from './pick.ts';

const API = 'https://itunes.apple.com';
const MIN_INTERVAL_MS = 3500;
const BACKOFF_MS = [30_000, 60_000, 120_000, 240_000];
const USER_AGENT = 'ak-songbook-resolver/1.0';

type CacheFile = {
  url: string;
  fetchedAt: string;
  body: { resultCount: number; results: ItunesTrack[] };
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class ItunesClient {
  private readonly cacheDir: string;
  private readonly refresh: boolean;
  private lastRequestAt = 0;
  /** Requests that actually went to Apple (cache misses). */
  requests = 0;

  constructor(cacheDir: string, options: { refresh?: boolean } = {}) {
    this.cacheDir = cacheDir;
    this.refresh = options.refresh ?? false;
    mkdirSync(cacheDir, { recursive: true });
  }

  /** Search API: songs only, US store, 10 results. */
  search(term: string): Promise<ItunesTrack[]> {
    const params = new URLSearchParams({
      term,
      entity: 'song',
      media: 'music',
      country: 'us',
      limit: '10',
    });
    return this.get(`${API}/search?${params}`);
  }

  /** Lookup API for a pinned track. */
  lookup(trackId: number): Promise<ItunesTrack[]> {
    const params = new URLSearchParams({ id: String(trackId), entity: 'song', country: 'us' });
    return this.get(`${API}/lookup?${params}`);
  }

  private cachePath(url: string): string {
    return join(this.cacheDir, `${createHash('sha1').update(url).digest('hex').slice(0, 20)}.json`);
  }

  private async get(url: string): Promise<ItunesTrack[]> {
    const file = this.cachePath(url);
    if (!this.refresh && existsSync(file)) {
      return (JSON.parse(readFileSync(file, 'utf8')) as CacheFile).body.results;
    }

    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      let failure: string;
      try {
        this.requests++;
        const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
        if (res.ok) {
          const body = (await res.json()) as CacheFile['body'];
          const entry: CacheFile = { url, fetchedAt: new Date().toISOString(), body };
          writeFileSync(file, JSON.stringify(entry));
          return body.results;
        }
        if (res.status !== 403 && res.status !== 429 && res.status < 500) {
          throw new Error(`iTunes API answered HTTP ${res.status} for ${url}`);
        }
        failure = `HTTP ${res.status}`;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('iTunes API answered')) throw err;
        failure = err instanceof Error ? err.message : String(err);
      }
      const wait = BACKOFF_MS[attempt];
      if (wait === undefined)
        throw new Error(`Giving up on ${url} after ${attempt + 1} tries (${failure})`);
      console.warn(`  ${failure} from iTunes; waiting ${wait / 1000} s before retrying…`);
      await sleep(wait);
    }
  }

  private async throttle(): Promise<void> {
    const wait = this.lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastRequestAt = Date.now();
  }
}
