/**
 * Picks the best iTunes track for a seed song and says how sure it is.
 * Pure functions (no network), so the matching rules are unit-tested.
 */
import type { SeedSong } from '../../src/data/schema.ts';
import { normalize } from '../../src/game/match.ts';

/** The fields we use from an iTunes Search/Lookup result. */
export type ItunesTrack = {
  wrapperType?: string;
  kind?: string;
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  previewUrl?: string;
  trackViewUrl?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
};

export type Scored = {
  track: ItunesTrack;
  score: number;
  titleScore: number;
  movieInAlbum: boolean;
  /** The track name says "(From "Movie")", as compilations do. Weaker than the album: covers do it too. */
  movieInTitle: boolean;
  /** Share of the hint's extra words (performer, "Broadway"…) found on the track; null if none. */
  hintMatch: number | null;
  altTake: string | null;
  /** The title only matched one half of a combined cue such as "A / B". */
  combined: boolean;
  rejected: string | null;
};

export type Confidence = 'high' | 'low';

export type Pick = {
  best: Scored | null;
  confidence: Confidence;
  reasons: string[];
  /** Accepted candidates, best first. */
  ranked: Scored[];
  /** Rejected candidates, for the review file. */
  rejected: Scored[];
};

/** Versions we never want unless the seed's title or hint asks for them. */
const REJECT_WORDS = [
  'karaoke',
  'instrumental',
  'sing along',
  'singalong',
  'cover',
  'covers',
  'tribute',
  'lullaby',
  'lullabies',
  'music box',
  '8 bit',
  'made famous',
  'in the style of',
  'originally performed',
  'workout',
  'lofi',
  'lo fi',
  'piano',
  'ukulele',
  'acoustic',
  'pianomation',
  'kidz bop',
  'countdown kids',
  'rockabye baby',
  'remix',
  'remixed',
  'a cappella',
  'acapella',
  'jazz',
  'string quartet',
  'ballet',
  // Foreign-language soundtrack editions.
  'hebrew',
  'spanish',
  'espanol',
  'castellano',
  'latino',
  'french',
  'francais',
  'german',
  'deutsch',
  'italian',
  'italiano',
  'japanese',
  'portuguese',
  'brazilian',
  'dutch',
  'polish',
  'swedish',
  'norwegian',
  'danish',
  'finnish',
  'mandarin',
  'cantonese',
  'korean',
  'russian',
  'turkish',
  'arabic',
  'hindi',
  'banda sonora',
  'bande originale',
  'colonna sonora',
  'trilha sonora',
];

/** Alternate takes of the right song: allowed, but never a confident pick. */
const ALT_TAKE_WORDS = [
  'reprise',
  'demo',
  'live',
  'outtake',
  'work tape',
  'medley',
  'finale',
  'end title',
  'end credit',
  'end credits',
  'pop version',
  'single version',
  'radio edit',
  'extended',
  'inspired by',
  're recording',
  're recorded',
  'compilation',
];

/** "(Soundtrack Version)" and the like are the film recording; any other "… Version" is not. */
const NEUTRAL_VERSION =
  /\b(soundtrack|film|movie|original|album|motion picture|tv|series) version\b/;
/** Singles and EPs: tie-ins or covers unless they're by the hinted performer around the film's release. */
const SINGLE_PATTERN = /\s-\s(single|ep)$/i;
const SAME_RECORDING_MS = 1500;
/** Album notes that mean a different performance of the song. */
const ALT_ALBUM_WORDS = ['live', 'concert', 'demo', 'demos'];
/** Title-card labels that ride along in a track name without being a second cue. */
const GENERIC_CUE = /^(main titles?|end titles?)$/;

const SOUNDTRACK_PATTERN =
  /\b(soundtrack|original|motion picture|cast recording|music from|songs from|score)\b/;
const HINT_STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'of',
  'in',
  'to',
  'for',
  'from',
  'original',
  'soundtrack',
]);
const AMBIGUITY_MARGIN = 0.1;
/**
 * A pick Apple dates this many years after the film may be a remake's recording
 * (Dumbo 2019 for Dumbo 1941) unless it's by the performer the hint names.
 */
const LATE_RELEASE_YEARS = 15;

function containsPhrase(haystack: string, phrase: string): boolean {
  return ` ${haystack} `.includes(` ${phrase} `);
}

/** "Let It Go (From "Frozen"/Soundtrack Version)" → "Let It Go"; also drops " - From …" suffixes. */
export function baseTitle(name: string): string {
  return name
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .trim();
}

/** Text in a track name's brackets or " - " suffix: where "Reprise", "Demo" and so on live. */
function versionText(name: string): string {
  const parts = [...name.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => m[1]);
  const dash = name.match(/\s+-\s+(.*)$/);
  if (dash) parts.push(dash[1]);
  return normalize(parts.join(' '));
}

function bigrams(text: string): Map<string, number> {
  const s = text.replace(/ /g, '');
  const grams = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    grams.set(g, (grams.get(g) ?? 0) + 1);
  }
  return grams;
}

/** Dice similarity of two normalized strings (1 = identical). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const ga = bigrams(a);
  const gb = bigrams(b);
  let overlap = 0;
  let total = 0;
  for (const [g, n] of ga) {
    overlap += Math.min(n, gb.get(g) ?? 0);
    total += n;
  }
  for (const n of gb.values()) total += n;
  return total === 0 ? 0 : (2 * overlap) / total;
}

function bestSimilarity(seedForms: string[], trackForms: string[]): number {
  let best = 0;
  for (const s of seedForms) for (const t of trackForms) best = Math.max(best, similarity(s, t));
  return best;
}

/**
 * How well the track's title matches the seed (1 = same after normalizing).
 * Classic soundtracks often join two cues in one track ("Where Did I Put That
 * Thing / Bibbidi-Bobbidi-Boo"); a match on one half sets `combined`.
 */
function titleScore(seed: SeedSong, trackName: string): { score: number; combined: boolean } {
  const seedForms = [seed.title, baseTitle(seed.title), ...seed.aliases].map(normalize);
  const whole = bestSimilarity(seedForms, [trackName, baseTitle(trackName)].map(normalize));
  const halves = baseTitle(trackName)
    .split(/\s*\/\s*/)
    .filter((h) => !GENERIC_CUE.test(normalize(h)));
  if (halves.length === 1) {
    // "The Gospel Truth I / Main Titles": one song plus a cue label.
    return {
      score: Math.max(whole, bestSimilarity(seedForms, [normalize(halves[0])])),
      combined: false,
    };
  }
  if (halves.length < 2) return { score: whole, combined: false };
  const part = bestSimilarity(
    seedForms,
    halves.map((h) => normalize(baseTitle(h))),
  );
  return part > whole ? { score: part, combined: true } : { score: whole, combined: false };
}

const GENERIC_CREDIT = /\b(chorus|cast|orchestra|ensemble|choir|singers)$/;

/** Individual performers in an artist credit, minus generic ones like "Chorus". */
function performers(artist: string): Set<string> {
  return new Set(
    artist
      .split(/,|&|\/|\bfeat\.?|\bft\.?|\bwith\b|\band\b/i)
      .map(normalize)
      .filter((p) => p && !GENERIC_CREDIT.test(p)),
  );
}

/** True when two credits share a named performer ("Ilene Woods" vs "Ilene Woods & Mice Chorus"). */
export function samePerformer(a: string, b: string): boolean {
  const pa = performers(a);
  const pb = performers(b);
  if (pa.size === 0 || pb.size === 0) return normalize(a) === normalize(b);
  for (const p of pa) if (pb.has(p)) return true;
  return false;
}

/** Words in the search hint beyond the title and movie: usually the performer. */
function hintOnlyWords(seed: SeedSong): string[] {
  const known = new Set(
    [seed.title, seed.movie, ...seed.movieAliases].flatMap((s) => normalize(s).split(' ')),
  );
  return normalize(seed.searchHint)
    .split(' ')
    .filter((w) => w && !known.has(w) && !HINT_STOPWORDS.has(w));
}

export function releaseYear(track: ItunesTrack): number | null {
  const y = Number(track.releaseDate?.slice(0, 4));
  return Number.isFinite(y) && y > 0 ? y : null;
}

export function scoreTrack(seed: SeedSong, track: ItunesTrack): Scored {
  const result: Scored = {
    track,
    score: 0,
    titleScore: 0,
    movieInAlbum: false,
    movieInTitle: false,
    hintMatch: null,
    altTake: null,
    combined: false,
    rejected: null,
  };
  if (
    (track.wrapperType && track.wrapperType !== 'track') ||
    (track.kind && track.kind !== 'song')
  ) {
    result.rejected = 'not a song';
    return result;
  }
  if (!track.previewUrl) {
    result.rejected = 'no preview';
    return result;
  }

  const asked = normalize(`${seed.title} ${seed.searchHint}`);
  const everything = normalize(
    `${track.trackName} ${track.collectionName ?? ''} ${track.artistName}`,
  );
  const unwanted = REJECT_WORDS.find(
    (w) => containsPhrase(everything, w) && !containsPhrase(asked, w),
  );
  if (unwanted) {
    result.rejected = `${unwanted} version`;
    return result;
  }

  const title = titleScore(seed, track.trackName);
  result.titleScore = title.score;
  result.combined = title.combined;
  if (result.titleScore < 0.6) {
    result.rejected = 'different title';
    return result;
  }

  const extra = hintOnlyWords(seed);
  if (extra.length > 0) {
    const found = extra.filter((w) => containsPhrase(everything, w)).length;
    result.hintMatch = found / extra.length;
  }

  const collection = track.collectionName ?? '';
  const album = normalize(collection);
  const version = versionText(track.trackName);
  const year = releaseYear(track);
  // A single's album is named after the song: "Song (From "Movie") [Epic Version]".
  const single =
    SINGLE_PATTERN.test(collection) ||
    normalize(baseTitle(collection)) === normalize(baseTitle(track.trackName));
  const tieIn =
    single &&
    (year === null ||
      Math.abs(year - seed.year) > 2 ||
      (result.hintMatch !== null && result.hintMatch < 0.5));
  const movies = [seed.movie, ...seed.movieAliases].map(normalize);
  result.movieInAlbum = !tieIn && movies.some((m) => containsPhrase(album, m));
  // Compilations name the film in the track instead: "Baby Mine (From "Dumbo")".
  result.movieInTitle = !tieIn && movies.some((m) => containsPhrase(version, `from ${m}`));

  result.altTake =
    ALT_TAKE_WORDS.find((w) => containsPhrase(version, w) && !containsPhrase(asked, w)) ?? null;
  const albumVersion = versionText(track.collectionName ?? '');
  result.altTake ??=
    ALT_ALBUM_WORDS.find((w) => containsPhrase(albumVersion, w) && !containsPhrase(asked, w)) ??
    null;
  if (
    !result.altTake &&
    containsPhrase(version, 'version') &&
    !NEUTRAL_VERSION.test(version) &&
    !containsPhrase(asked, 'version')
  ) {
    result.altTake = version;
  }

  let score = result.titleScore;
  if (result.movieInAlbum || result.movieInTitle) score += 0.4;
  if (SOUNDTRACK_PATTERN.test(album)) score += 0.1;
  if (result.hintMatch !== null) score += 0.4 * result.hintMatch;
  if (result.altTake) score -= 0.5;
  // The preview may be the other cue, so a standalone track wins even from a later compilation.
  if (result.combined) score -= 0.6;
  if (year !== null) {
    const diff = year - seed.year;
    if (Math.abs(diff) <= 1) score += 0.15;
    else if (diff < 0)
      score -= 0.3; // Released before the film: probably a different song.
    else score -= Math.min(0.25, diff * 0.01); // Later reissue or remake.
  }
  result.score = score;
  return result;
}

/** One recording on two albums: same title and (almost) the same length. */
export function sameRecording(a: ItunesTrack, b: ItunesTrack): boolean {
  if (!a.trackTimeMillis || !b.trackTimeMillis) return false;
  return (
    Math.abs(a.trackTimeMillis - b.trackTimeMillis) <= SAME_RECORDING_MS &&
    normalize(baseTitle(a.trackName)) === normalize(baseTitle(b.trackName))
  );
}

function namesMovie(s: Scored): boolean {
  return s.movieInAlbum || s.movieInTitle;
}

function describe(track: ItunesTrack): string {
  return `"${track.trackName}" by ${track.artistName}`;
}

/** Scores every candidate (deduplicated by trackId) and decides how confident the pick is. */
export function pickTrack(seed: SeedSong, candidates: ItunesTrack[]): Pick {
  const unique = [...new Map(candidates.map((c) => [c.trackId, c])).values()];
  const scored = unique.map((c) => scoreTrack(seed, c));
  const ranked = scored.filter((s) => !s.rejected).sort((a, b) => b.score - a.score);
  const rejected = scored.filter((s) => s.rejected);
  if (ranked.length === 0)
    return { best: null, confidence: 'low', reasons: ['no usable match'], ranked, rejected };
  // Never fall back to a stranger's version: the pick must be on an album named
  // after the movie, or be by the performer the hint names. "(From "Movie")" in
  // the track name isn't enough on its own, since cover albums say it too.
  const best =
    ranked.find((s) => s.movieInAlbum || (s.hintMatch !== null && s.hintMatch >= 0.5)) ?? null;
  if (!best) {
    return {
      best: null,
      confidence: 'low',
      reasons: ['only versions that are neither on a soundtrack album nor by the hinted performer'],
      ranked,
      rejected,
    };
  }

  const reasons: string[] = [];
  if (best.titleScore < 0.95) reasons.push(`title differs: ${describe(best.track)}`);
  if (!namesMovie(best))
    reasons.push(`album doesn't name the movie: "${best.track.collectionName ?? '?'}"`);
  if (best.altTake) reasons.push(`alternate take (${best.altTake})`);
  if (best.combined) reasons.push(`combined track, the preview may be the other half`);
  if (best.hintMatch !== null && best.hintMatch < 0.5) {
    reasons.push(`performer in the search hint not found (got ${best.track.artistName})`);
  }
  const year = releaseYear(best.track);
  if (
    year !== null &&
    year - seed.year > LATE_RELEASE_YEARS &&
    !(best.hintMatch !== null && best.hintMatch >= 0.5)
  ) {
    reasons.push(
      `Apple dates it ${year}, ${year - seed.year} years after the film: a remake or re-recording?`,
    );
  }
  const rival = ranked.find(
    (s) =>
      s !== best &&
      best.score - s.score < AMBIGUITY_MARGIN &&
      (namesMovie(s) || !namesMovie(best)) &&
      !s.altTake &&
      !samePerformer(s.track.artistName, best.track.artistName) &&
      !sameRecording(s.track, best.track),
  );
  if (rival) reasons.push(`close call with ${describe(rival.track)}`);

  return { best, confidence: reasons.length ? 'low' : 'high', reasons, ranked, rejected };
}
