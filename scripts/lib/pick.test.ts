import { describe, expect, it } from 'vitest';
import type { SeedSong } from '../../src/data/schema.ts';
import { baseTitle, pickTrack, samePerformer, similarity, type ItunesTrack } from './pick.ts';

function seed(overrides: Partial<SeedSong> = {}): SeedSong {
  return {
    id: 'under-the-sea-1989',
    title: 'Under the Sea',
    aliases: [],
    movie: 'The Little Mermaid',
    movieAliases: [],
    year: 1989,
    category: 'animated',
    tier: 1,
    searchHint: 'Under the Sea Samuel E. Wright',
    itunesTrackId: null,
    startOffset: 0,
    ...overrides,
  };
}

let nextId = 1;
function track(overrides: Partial<ItunesTrack>): ItunesTrack {
  return {
    wrapperType: 'track',
    kind: 'song',
    trackId: nextId++,
    trackName: 'Under the Sea',
    artistName: 'Samuel E. Wright',
    collectionName: 'The Little Mermaid (Original Motion Picture Soundtrack)',
    previewUrl: 'https://audio-ssl.itunes.apple.com/x.m4a',
    releaseDate: '1989-10-13T12:00:00Z',
    ...overrides,
  };
}

describe('baseTitle', () => {
  it('drops bracketed versions and " - From" suffixes', () => {
    expect(baseTitle('Let It Go (From "Frozen"/Soundtrack Version)')).toBe('Let It Go');
    expect(baseTitle('Let It Go - From "Frozen"')).toBe('Let It Go');
    expect(baseTitle('Under the Sea [Remastered 2014]')).toBe('Under the Sea');
  });

  it('keeps hyphenated titles whole', () => {
    expect(baseTitle('Hi-Diddle-Dee-Dee')).toBe('Hi-Diddle-Dee-Dee');
  });
});

describe('similarity', () => {
  it('is 1 for identical strings and lower for different ones', () => {
    expect(similarity('let it go', 'let it go')).toBe(1);
    expect(similarity('let it go', 'let it snow')).toBeLessThan(0.8);
  });
});

describe('pickTrack', () => {
  it('confidently picks the soundtrack version by the hinted performer', () => {
    const film = track({ trackName: 'Under the Sea (Soundtrack Version)' });
    const pick = pickTrack(seed(), [film]);
    expect(pick.best?.track).toBe(film);
    expect(pick.confidence).toBe('high');
  });

  it('rejects karaoke, instrumental and cover versions', () => {
    const pick = pickTrack(seed(), [
      track({ trackName: 'Under the Sea (Karaoke Version)' }),
      track({ trackName: 'Under the Sea (Instrumental)' }),
      track({ artistName: 'The Countdown Kids', collectionName: 'Disney Covers' }),
    ]);
    expect(pick.best).toBeNull();
    const reasons = pick.rejected.map((r) => r.rejected);
    expect(reasons[0]).toBe('karaoke version');
    expect(reasons[1]).toBe('instrumental version');
    expect(reasons[2]).toMatch(/^covers? version$/);
  });

  it('allows a rejected word when the seed asks for it', () => {
    const pick = pickTrack(
      seed({
        title: 'A Cover Is Not the Book',
        searchHint: 'A Cover Is Not the Book',
        movie: 'Mary Poppins Returns',
        year: 2018,
      }),
      [
        track({
          trackName: 'A Cover Is Not the Book',
          collectionName: 'Mary Poppins Returns (Original Motion Picture Soundtrack)',
          releaseDate: '2018-12-07',
        }),
      ],
    );
    expect(pick.best).not.toBeNull();
  });

  it('prefers the original over a later remake', () => {
    const remake = track({
      artistName: 'Daveed Diggs',
      collectionName: 'The Little Mermaid (Original Motion Picture Soundtrack) [Deluxe Edition]',
      releaseDate: '2023-05-19T12:00:00Z',
    });
    const original = track({});
    const pick = pickTrack(seed(), [remake, original]);
    expect(pick.best?.track).toBe(original);
  });

  it('uses the performer in the hint to choose between versions on one album', () => {
    const s = seed({
      title: 'Beauty and the Beast',
      movie: 'Beauty and the Beast',
      year: 1991,
      searchHint: 'Beauty and the Beast Angela Lansbury',
    });
    const album = 'Beauty and the Beast (Original Motion Picture Soundtrack)';
    const pop = track({
      trackName: 'Beauty and the Beast',
      artistName: 'Celine Dion & Peabo Bryson',
      collectionName: album,
      releaseDate: '1991-10-29',
    });
    const film = track({
      trackName: 'Beauty and the Beast',
      artistName: 'Angela Lansbury',
      collectionName: album,
      releaseDate: '1991-10-29',
    });
    const pick = pickTrack(s, [pop, film]);
    expect(pick.best?.track).toBe(film);
    expect(pick.confidence).toBe('high');
  });

  it('never trusts a reprise when the seed wants the main song', () => {
    const s = seed({
      title: 'For the First Time in Forever',
      movie: 'Frozen',
      year: 2013,
      searchHint: 'For the First Time in Forever Frozen',
    });
    const reprise = track({
      trackName: 'For the First Time in Forever (Reprise)',
      artistName: 'Kristen Bell',
      collectionName: 'Frozen (Original Motion Picture Soundtrack)',
      releaseDate: '2013-11-25',
    });
    const pick = pickTrack(s, [reprise]);
    expect(pick.confidence).toBe('low');
    expect(pick.reasons.join()).toMatch(/reprise/);
  });

  it('flags a match whose album does not name the movie', () => {
    const pick = pickTrack(seed(), [track({ collectionName: 'Disney Greatest Hits' })]);
    expect(pick.confidence).toBe('low');
    expect(pick.reasons.join()).toMatch(/album/);
  });

  it('flags a close call between two different performers', () => {
    const s = seed({ searchHint: 'Under the Sea The Little Mermaid' });
    const pick = pickTrack(s, [
      track({ artistName: 'Samuel E. Wright' }),
      track({ artistName: 'Original Broadway Cast', releaseDate: '1989-01-01' }),
    ]);
    expect(pick.confidence).toBe('low');
    expect(pick.reasons.join()).toMatch(/close call/);
  });

  it('does not treat the same recording on two albums as a close call', () => {
    const pick = pickTrack(seed(), [
      track({}),
      track({ collectionName: 'The Little Mermaid (Legacy Collection)' }),
    ]);
    expect(pick.confidence).toBe('high');
  });

  it('skips tracks without a preview', () => {
    const pick = pickTrack(seed(), [track({ previewUrl: undefined })]);
    expect(pick.best).toBeNull();
    expect(pick.rejected[0].rejected).toBe('no preview');
  });

  it('matches one half of a combined cue track, but flags it', () => {
    const s = seed({
      title: 'Bibbidi-Bobbidi-Boo',
      aliases: ['The Magic Song'],
      movie: 'Cinderella',
      year: 1950,
      searchHint: 'Bibbidi-Bobbidi-Boo Verna Felton',
    });
    const cue = track({
      trackName: 'Where Did I Put That Thing/Bibbidi-Bobbidi-Boo (The Magic Song)',
      artistName: 'Verna Felton',
      collectionName: 'Cinderella (Original Motion Picture Soundtrack)',
      releaseDate: '1950-02-15',
    });
    const pick = pickTrack(s, [cue]);
    expect(pick.best?.track).toBe(cue);
    expect(pick.reasons.join()).toMatch(/combined/);
  });

  it('prefers a standalone track over a combined cue', () => {
    const s = seed({
      title: 'Once Upon a Dream',
      movie: 'Sleeping Beauty',
      year: 1959,
      searchHint: 'Once Upon a Dream Mary Costa',
    });
    const album = 'Sleeping Beauty (Original Motion Picture Soundtrack)';
    const cue = track({
      trackName: 'An Unusual Prince / Once Upon a Dream',
      artistName: 'Mary Costa',
      collectionName: album,
      releaseDate: '1959-01-29',
    });
    const song = track({
      trackName: 'Once Upon a Dream',
      artistName: 'Mary Costa',
      collectionName: album,
      releaseDate: '1959-01-29',
    });
    expect(pickTrack(s, [cue, song]).best?.track).toBe(song);
  });

  it('does not call the same singer with extra credits a close call', () => {
    const s = seed({
      title: 'So This Is Love',
      movie: 'Cinderella',
      year: 1950,
      searchHint: 'So This Is Love Cinderella',
    });
    const album = 'Cinderella (Original Motion Picture Soundtrack)';
    const pick = pickTrack(s, [
      track({
        trackName: 'So This Is Love',
        artistName: 'Ilene Woods',
        collectionName: album,
        releaseDate: '1950-02-15',
      }),
      track({
        trackName: 'So This Is Love',
        artistName: 'Ilene Woods & Mike Douglas',
        collectionName: album,
        releaseDate: '1950-02-15',
      }),
    ]);
    expect(pick.confidence).toBe('high');
  });
});

describe('samePerformer', () => {
  it('matches credits that share a named performer', () => {
    expect(samePerformer('Ilene Woods', 'Ilene Woods & Mice Chorus')).toBe(true);
    expect(
      samePerformer('Mary Costa, Bill Shirley & Sleeping Beauty Chorus', 'Mary Costa & Bill Lee'),
    ).toBe(true);
  });

  it('ignores generic credits such as a chorus', () => {
    expect(samePerformer('Celine Dion & Chorus', 'Angela Lansbury & Chorus')).toBe(false);
  });

  it('tells different performers apart', () => {
    expect(samePerformer('Angela Lansbury', 'Celine Dion & Peabo Bryson')).toBe(false);
  });
});
