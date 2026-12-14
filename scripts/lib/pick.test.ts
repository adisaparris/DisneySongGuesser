import { describe, expect, it } from 'vitest';
import type { SeedSong } from '../../src/data/schema.ts';
import {
  baseTitle,
  pickTrack,
  sameRecording,
  samePerformer,
  similarity,
  type ItunesTrack,
} from './pick.ts';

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

describe('pickTrack: versions and covers', () => {
  const hsm = seed({
    title: 'Breaking Free',
    movie: 'High School Musical',
    year: 2006,
    searchHint: 'Breaking Free High School Musical',
  });
  const album = 'High School Musical (Original Soundtrack)';

  it('treats one recording credited two ways as the same, not a close call', () => {
    const pick = pickTrack(hsm, [
      track({
        trackName: 'Breaking Free',
        artistName: 'Troy & Gabriella',
        collectionName: album,
        releaseDate: '2006-01-10',
        trackTimeMillis: 207000,
      }),
      track({
        trackName: 'Breaking Free',
        artistName: 'Drew Seeley & Vanessa Hudgens',
        collectionName: album,
        releaseDate: '2006-01-10',
        trackTimeMillis: 207400,
      }),
    ]);
    expect(pick.confidence).toBe('high');
  });

  it('counts a named version such as "(Sharpay Version)" as an alternate take', () => {
    const pick = pickTrack(hsm, [
      track({
        trackName: 'Breaking Free (Sharpay Version)',
        artistName: 'Sharpay',
        collectionName: album,
        releaseDate: '2006-01-10',
      }),
    ]);
    expect(pick.reasons.join()).toMatch(/sharpay version/);
  });

  it('keeps "(Soundtrack Version)" as the film recording', () => {
    const pick = pickTrack(hsm, [
      track({
        trackName: 'Breaking Free (Soundtrack Version)',
        artistName: 'Troy & Gabriella',
        collectionName: album,
        releaseDate: '2006-01-10',
      }),
    ]);
    expect(pick.confidence).toBe('high');
  });

  it('rejects foreign-language soundtrack editions', () => {
    const pick = pickTrack(hsm, [
      track({
        trackName: 'Breaking Free',
        artistName: 'Someone',
        collectionName: 'High School Musical (Hebrew Original Soundtrack)',
        releaseDate: '2006-01-10',
      }),
    ]);
    expect(pick.best).toBeNull();
    expect(pick.rejected[0].rejected).toBe('hebrew version');
  });

  it('does not count a much later "From the movie" single as a soundtrack', () => {
    const pick = pickTrack(hsm, [
      track({
        trackName: 'Breaking Free (From "High School Musical")',
        artistName: 'Some Band',
        collectionName: 'Breaking Free (From "High School Musical") - Single',
        releaseDate: '2022-05-01',
      }),
    ]);
    expect(pick.best).toBeNull();
  });

  it('leaves a song out rather than pick a stranger’s version', () => {
    const pick = pickTrack(seed({ searchHint: 'Under the Sea The Little Mermaid' }), [
      track({ artistName: 'Some Band', collectionName: 'Ocean Songs', releaseDate: '1995-01-01' }),
    ]);
    expect(pick.best).toBeNull();
    expect(pick.ranked).toHaveLength(1);
  });

  it('keeps a version by the hinted performer even off a soundtrack album', () => {
    const pick = pickTrack(
      seed({
        title: 'Why Should I Worry?',
        movie: 'Oliver & Company',
        year: 1988,
        searchHint: 'Why Should I Worry? Billy Joel',
      }),
      [
        track({
          trackName: 'Why Should I Worry',
          artistName: 'Billy Joel',
          collectionName: 'My Lives',
          releaseDate: '2005-01-01',
        }),
      ],
    );
    expect(pick.best).not.toBeNull();
    expect(pick.confidence).toBe('low');
  });
});

describe('sameRecording', () => {
  it('needs the same title and nearly the same length', () => {
    const a = track({ trackName: 'Let It Go', trackTimeMillis: 224000 });
    expect(
      sameRecording(a, track({ trackName: 'Let It Go (From "Frozen")', trackTimeMillis: 224900 })),
    ).toBe(true);
    expect(sameRecording(a, track({ trackName: 'Let It Go', trackTimeMillis: 240000 }))).toBe(
      false,
    );
    expect(sameRecording(a, track({ trackName: 'Let It Go', trackTimeMillis: undefined }))).toBe(
      false,
    );
  });
});

describe('pickTrack: cue labels and live albums', () => {
  it('treats "Song I / Main Titles" as one song, not a combined track', () => {
    const s = seed({
      title: 'The Gospel Truth',
      aliases: ['The Gospel Truth I'],
      movie: 'Hercules',
      year: 1997,
      searchHint: 'The Gospel Truth Hercules',
    });
    const album = 'Hercules (Original Motion Picture Soundtrack)';
    const first = track({
      trackName: 'The Gospel Truth I / Main Titles - Hercules',
      artistName: 'The Muses',
      collectionName: album,
      releaseDate: '1997-05-27',
    });
    const second = track({
      trackName: 'The Gospel Truth II',
      artistName: 'Roz Ryan',
      collectionName: album,
      releaseDate: '1997-05-27',
    });
    const pick = pickTrack(s, [second, first]);
    expect(pick.best?.track).toBe(first);
    expect(pick.reasons.join()).not.toMatch(/combined/);
  });

  it('counts a live concert album as an alternate take', () => {
    const s = seed({
      title: 'Breaking Free',
      movie: 'High School Musical',
      year: 2006,
      searchHint: 'Breaking Free High School Musical',
    });
    const live = track({
      trackName: 'Breaking Free',
      artistName: 'Drew Seeley & Vanessa Hudgens',
      collectionName: 'High School Musical - The Concert (Live)',
      releaseDate: '2007-01-01',
    });
    expect(pickTrack(s, [live]).best?.altTake).toBe('live');
  });
});

describe('pickTrack: compilations and remakes', () => {
  const dumbo = seed({
    id: 'baby-mine-1941',
    title: 'Baby Mine',
    movie: 'Dumbo',
    year: 1941,
    searchHint: 'Baby Mine Betty Noyes',
  });

  it('counts (From "Movie") in the track name as naming the movie', () => {
    const original = track({
      trackName: 'Baby Mine (From "Dumbo")',
      artistName: 'Betty Noyes',
      collectionName: 'Favorite Songs Collection',
      releaseDate: '2005-01-01',
    });
    const remake = track({
      trackName: 'Baby Mine',
      artistName: 'Someone Else',
      collectionName: 'Dumbo (Original Motion Picture Soundtrack)',
      releaseDate: '2019-03-29',
    });
    const pick = pickTrack(dumbo, [remake, original]);
    expect(pick.best?.track).toBe(original);
    expect(pick.best?.movieInTitle).toBe(true);
    expect(pick.confidence).toBe('high');
  });

  it('flags a pick dated long after the film when the hinted performer is missing', () => {
    const remake = track({
      trackName: 'Baby Mine',
      artistName: 'Someone Else',
      collectionName: 'Dumbo (Original Motion Picture Soundtrack)',
      releaseDate: '2019-03-29',
    });
    const pick = pickTrack(dumbo, [remake]);
    expect(pick.best?.track).toBe(remake);
    expect(pick.confidence).toBe('low');
    expect(pick.reasons.join()).toMatch(/78 years after the film/);
  });

  it('does not take a cover just because its title names the movie', () => {
    const cover = track({
      trackName: 'Baby Mine (From "Dumbo")',
      artistName: 'Soundalike Singers',
      collectionName: 'Movie Hits Vol. 3',
      releaseDate: '2012-01-01',
    });
    expect(pickTrack(dumbo, [cover]).best).toBeNull();
  });

  it('prefers a standalone track on a later compilation over a combined cue', () => {
    const cue = track({
      trackName: "Dumbo's Sadness / Baby Mine",
      artistName: 'Betty Noyes',
      collectionName: 'Dumbo (Original Motion Picture Soundtrack)',
      releaseDate: '1941-10-23',
    });
    const standalone = track({
      trackName: 'Baby Mine (From "Dumbo")',
      artistName: 'Betty Noyes',
      collectionName: 'Favorite Songs Collection',
      releaseDate: '2005-01-01',
    });
    expect(pickTrack(dumbo, [cue, standalone]).best?.track).toBe(standalone);
  });

  it('does not count a same-year single by someone other than the hinted performer', () => {
    const s = seed({
      title: 'Steal the Show',
      movie: 'Elemental',
      year: 2023,
      category: 'pixar',
      searchHint: 'Steal the Show Lauv',
    });
    const tieIn = track({
      trackName: 'Steal the Show (From "Elemental") [Epic Version]',
      artistName: 'Someone Else',
      collectionName: 'Steal the Show (From "Elemental") [Epic Version]',
      releaseDate: '2023-07-01',
    });
    expect(pickTrack(s, [tieIn]).best).toBeNull();
  });

  it('counts a re-recording as an alternate take', () => {
    const s = seed({
      title: 'Bella Notte',
      movie: 'Lady and the Tramp',
      year: 1955,
      searchHint: 'Bella Notte Lady and the Tramp',
    });
    const rerecord = track({
      trackName: 'Bella Notte (1962 Re-Recording)',
      artistName: 'A Singer',
      collectionName: 'Lady and the Tramp (All the Songs from the Film)',
      releaseDate: '1955-06-16',
    });
    expect(pickTrack(s, [rerecord]).best?.altTake).toBe('re recording');
  });
});
