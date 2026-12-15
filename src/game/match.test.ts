import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import { baseMovieTitle, isCorrect, isMovieCorrect, matchesAnswer, normalize } from './match';

const allSongs = JSON.parse(
  readFileSync(new URL('../../public/data/songs.json', import.meta.url), 'utf8'),
) as Song[];

describe('normalize', () => {
  it('lowercases and trims', () => {
    expect(normalize('  Let It Go  ')).toBe('let it go');
  });

  it('strips punctuation', () => {
    expect(normalize('Do You Want to Build a Snowman?')).toBe('do you want to build a snowman');
    expect(normalize('Mine, Mine, Mine')).toBe('mine mine mine');
  });

  it('drops apostrophes inside words instead of splitting them', () => {
    expect(normalize("I Wan'na Be Like You")).toBe('i wanna be like you');
    expect(normalize('Get’cha Head in the Game')).toBe('getcha head in the game');
  });

  it('turns hyphens into spaces', () => {
    expect(normalize('Bibbidi-Bobbidi-Boo')).toBe('bibbidi bobbidi boo');
  });

  it('strips accents', () => {
    expect(normalize('Proud Corazón')).toBe('proud corazon');
    expect(normalize('Le Festin')).toBe('le festin');
  });

  it('turns & into and', () => {
    expect(normalize('Lilo & Stitch')).toBe('lilo and stitch');
    expect(normalize('Lilo and Stitch')).toBe('lilo and stitch');
  });

  it('drops a leading "the" only', () => {
    expect(normalize('The Bare Necessities')).toBe('bare necessities');
    expect(normalize('Under the Sea')).toBe('under the sea');
    expect(normalize('Theme')).toBe('theme');
  });

  it('makes remake titles compare equal', () => {
    expect(normalize('Beauty and the Beast')).toBe(normalize('beauty & the beast'));
  });

  it('treats curly and straight apostrophes alike, and collapses runs of spaces', () => {
    expect(normalize('He’s a Pirate')).toBe(normalize("He's a Pirate"));
    expect(normalize('‘Twas  a   Night')).toBe('twas a night');
    expect(normalize('a\t b\n c')).toBe('a b c');
  });
});

describe('isCorrect', () => {
  const song = { title: 'Hakuna Matata', aliases: ['Hakuna Mata'] };

  it('accepts the title however it is typed', () => {
    expect(isCorrect('hakuna matata', song)).toBe(true);
    expect(isCorrect('  HAKUNA-MATATA! ', song)).toBe(true);
  });

  it('accepts an alias', () => {
    expect(isCorrect('Hakuna Mata', song)).toBe(true);
  });

  it('rejects other titles, partial titles and empty guesses', () => {
    expect(isCorrect('Hakuna', song)).toBe(false);
    expect(isCorrect('Circle of Life', song)).toBe(false);
    expect(isCorrect('   ', song)).toBe(false);
  });

  it('ignores a leading "the", accents and "&"', () => {
    expect(isCorrect('Bare Necessities', { title: 'The Bare Necessities', aliases: [] })).toBe(
      true,
    );
    expect(isCorrect('Proud Corazon', { title: 'Proud Corazón', aliases: [] })).toBe(true);
    expect(isCorrect('Rock and Roll', { title: 'Rock & Roll', aliases: [] })).toBe(true);
  });

  it('accepts every song’s own title and aliases', () => {
    for (const s of allSongs) {
      for (const name of [s.title, ...s.aliases]) expect(isCorrect(name, s), s.id).toBe(true);
    }
  });

  it('never accepts a song’s ID as its answer', () => {
    for (const s of allSongs) {
      expect(isCorrect(s.id, s), s.id).toBe(false);
      expect(isMovieCorrect(s.id, s), s.id).toBe(false);
    }
  });

  it('never accepts another song’s title, unless the two titles read the same', () => {
    const names = allSongs.map((s) => new Set([s.title, ...s.aliases].map(normalize)));
    allSongs.forEach((answer, i) => {
      for (const other of allSongs) {
        if (names[i].has(normalize(other.title))) continue;
        expect(isCorrect(other.title, answer), `${other.title} for ${answer.id}`).toBe(false);
      }
    });
  });
});

describe('matchesAnswer', () => {
  const answer = {
    title: 'Circle of Life',
    aliases: [],
    movie: 'The Lion King (1994)',
    movieAliases: ['Lion King'],
  };

  it('checks the song title in song mode and the movie in movie mode', () => {
    expect(matchesAnswer('song', 'circle of life', answer)).toBe(true);
    expect(matchesAnswer('song', 'The Lion King', answer)).toBe(false);
    expect(matchesAnswer('movie', 'the lion king', answer)).toBe(true);
    expect(matchesAnswer('movie', 'Circle of Life', answer)).toBe(false);
  });
});

describe('isMovieCorrect', () => {
  const songs = allSongs;
  const song = (id: string) => {
    const s = songs.find((x) => x.id === id);
    if (!s) throw new Error(`No song ${id}`);
    return s;
  };

  it('drops a trailing qualifier from a title', () => {
    expect(baseMovieTitle('Aladdin (Broadway)')).toBe('Aladdin');
    expect(baseMovieTitle('Frozen II')).toBe('Frozen II');
    expect(baseMovieTitle('(Untitled)')).toBe('(Untitled)');
  });

  it('accepts the title however it is typed, and its aliases', () => {
    const tiggers = song('the-wonderful-thing-about-tiggers-1977');
    expect(isMovieCorrect('the many adventures of winnie the pooh', tiggers)).toBe(true);
    expect(isMovieCorrect('Winnie the Pooh', tiggers)).toBe(true);
    expect(isMovieCorrect('HSM 2', song('bet-on-it-2007'))).toBe(true);
    expect(isMovieCorrect('101 Dalmatians', song('cruella-de-vil-1961'))).toBe(true);
    expect(isMovieCorrect('Wall-E', song('down-to-earth-2008'))).toBe(true);
  });

  it('treats remakes and stage versions as the same answer', () => {
    for (const id of ['belle-1991', 'evermore-2017', 'if-i-cant-love-her-1994']) {
      expect(isMovieCorrect('Beauty and the Beast', song(id)), id).toBe(true);
      expect(isMovieCorrect('beauty & the beast', song(id)), id).toBe(true);
      expect(isMovieCorrect('Beauty and the Beast (Broadway)', song(id)), id).toBe(true);
    }
    expect(isMovieCorrect('Aladdin', song('speechless-2019'))).toBe(true);
    expect(isMovieCorrect('The Lion King', song('shadowland-1997'))).toBe(true);
    expect(isMovieCorrect('Lion King', song('circle-of-life-1994'))).toBe(true);
    expect(isMovieCorrect('Frozen (Broadway)', song('let-it-go-2013'))).toBe(true);
  });

  it('keeps sequels and spin-offs apart', () => {
    expect(isMovieCorrect('The Lion King', song('he-lives-in-you-1998'))).toBe(false);
    expect(isMovieCorrect('The Lion King 2', song('he-lives-in-you-1998'))).toBe(true);
    expect(isMovieCorrect('Frozen', song('into-the-unknown-2019'))).toBe(false);
    expect(isMovieCorrect('Frozen 2', song('into-the-unknown-2019'))).toBe(true);
    expect(isMovieCorrect('High School Musical', song('bet-on-it-2007'))).toBe(false);
  });

  it('rejects other movies, partial titles and empty guesses', () => {
    expect(isMovieCorrect('Beauty', song('belle-1991'))).toBe(false);
    expect(isMovieCorrect('Sleeping Beauty', song('belle-1991'))).toBe(false);
    expect(isMovieCorrect('  ', song('belle-1991'))).toBe(false);
    expect(isMovieCorrect('()', song('belle-1991'))).toBe(false);
  });

  it('accepts every song’s own movie title', () => {
    for (const s of songs) expect(isMovieCorrect(s.movie, s), s.id).toBe(true);
  });
});
