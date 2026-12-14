/**
 * data/songs.seed.json → iTunes → public/data/songs.json + data/review.md
 *
 *   npm run songs:resolve              # uses the cache in data/.cache/
 *   npm run songs:resolve -- --refresh # ignores the cache and asks Apple again
 *
 * The npm script passes --use-env-proxy so Node's fetch honours HTTPS_PROXY
 * where one is set (it does nothing otherwise).
 *
 * Pinned songs (itunesTrackId set) use the Lookup API. Everything else is
 * searched with its searchHint, then "title movie", then the bare title, stopping as soon as a
 * confident match turns up. Songs with no usable match are left out of
 * songs.json and listed in review.md.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eraForYear, validateSeed, type SeedSong, type Song } from '../src/data/schema.ts';
import { ItunesClient } from './lib/itunes.ts';
import { pickTrack, type ItunesTrack, type Pick } from './lib/pick.ts';
import { renderReview, yearMismatch, type Outcome } from './lib/review.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEED_PATH = join(ROOT, 'data/songs.seed.json');
const SONGS_PATH = join(ROOT, 'public/data/songs.json');
const REVIEW_PATH = join(ROOT, 'data/review.md');
const CACHE_DIR = join(ROOT, 'data/.cache');

const ARTWORK_SIZE = 600;

function toSong(seed: SeedSong, track: ItunesTrack): Song {
  const appleMusicUrl = new URL(
    track.trackViewUrl ?? `https://music.apple.com/us/song/${track.trackId}`,
  );
  appleMusicUrl.searchParams.delete('uo');
  return {
    id: seed.id,
    title: seed.title,
    aliases: seed.aliases,
    movie: seed.movie,
    movieAliases: seed.movieAliases,
    year: seed.year,
    era: eraForYear(seed.year),
    category: seed.category,
    tier: seed.tier,
    previewUrl: track.previewUrl!,
    artworkUrl: (track.artworkUrl100 ?? '').replace(
      /\/\d+x\d+bb\.(jpg|png)$/,
      `/${ARTWORK_SIZE}x${ARTWORK_SIZE}bb.$1`,
    ),
    appleMusicUrl: appleMusicUrl.toString(),
    trackId: track.trackId,
    startOffset: seed.startOffset,
  };
}

/** Tried in order until one gives a confident match. */
function searchQueries(seed: SeedSong): string[] {
  return [...new Set([seed.searchHint, `${seed.title} ${seed.movie}`, seed.title])];
}

async function resolvePinned(client: ItunesClient, seed: SeedSong): Promise<Outcome> {
  const id = seed.itunesTrackId!;
  const results = await client.lookup(id);
  const track = results.find((r) => r.trackId === id);
  const pick: Pick = { best: null, confidence: 'low', reasons: [], ranked: [], rejected: [] };
  if (!track) pick.reasons.push(`pinned track ${id} not found in the US store`);
  else if (!track.previewUrl) pick.reasons.push(`pinned track ${id} has no preview`);
  else {
    pick.best = {
      track,
      score: 1,
      titleScore: 1,
      movieInAlbum: true,
      movieInTitle: false,
      hintMatch: null,
      altTake: null,
      combined: false,
      rejected: null,
    };
    pick.confidence = 'high';
  }
  return {
    seed,
    pinned: true,
    queries: [`lookup ${id}`],
    pick,
    song: pick.best ? toSong(seed, pick.best.track) : null,
  };
}

async function resolveSearched(client: ItunesClient, seed: SeedSong): Promise<Outcome> {
  const queries: string[] = [];
  const candidates: ItunesTrack[] = [];
  let pick = pickTrack(seed, candidates);
  for (const query of searchQueries(seed)) {
    queries.push(query);
    candidates.push(...(await client.search(query)));
    pick = pickTrack(seed, candidates);
    if (pick.confidence === 'high') break;
  }
  return {
    seed,
    pinned: false,
    queries,
    pick,
    song: pick.best ? toSong(seed, pick.best.track) : null,
  };
}

async function main() {
  const refresh = process.argv.includes('--refresh');
  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8')) as unknown;
  const problems = validateSeed(seed);
  if (problems.length) {
    console.error(`data/songs.seed.json has ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }

  const client = new ItunesClient(CACHE_DIR, { refresh });
  const entries = seed as SeedSong[];
  const outcomes: Outcome[] = [];
  const width = String(entries.length).length;

  for (const [i, entry] of entries.entries()) {
    const outcome = entry.itunesTrackId
      ? await resolvePinned(client, entry)
      : await resolveSearched(client, entry);
    outcomes.push(outcome);
    const status = !outcome.song
      ? '✗ no match'
      : outcome.pinned
        ? '✓ pinned'
        : outcome.pick.confidence === 'high'
          ? '✓'
          : `? ${outcome.pick.reasons.join('; ')}`;
    console.log(`[${String(i + 1).padStart(width)}/${entries.length}] ${entry.id} ${status}`);
  }

  const songs = outcomes.flatMap((o) => (o.song ? [o.song] : []));
  mkdirSync(dirname(SONGS_PATH), { recursive: true });
  writeFileSync(SONGS_PATH, `${JSON.stringify(songs, null, 2)}\n`);
  writeFileSync(REVIEW_PATH, renderReview(outcomes));

  const missing = outcomes.filter((o) => !o.song).length;
  const unsure = outcomes.filter((o) => o.song && !o.pinned && o.pick.confidence === 'low').length;
  const years = outcomes.filter((o) => yearMismatch(o) !== null).length;
  console.log(
    `\n${songs.length}/${entries.length} songs written to public/data/songs.json ` +
      `(${client.requests} iTunes requests, the rest from cache).`,
  );
  console.log(
    `data/review.md: ${missing} no match, ${unsure} low confidence (${years} year differences for information).`,
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
