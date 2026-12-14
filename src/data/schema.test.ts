import { describe, expect, it } from 'vitest';
import { eraForYear, songId, validateSeed, type SeedSong } from './schema';

const valid: SeedSong = {
  id: 'under-the-sea-1989',
  title: 'Under the Sea',
  aliases: [],
  movie: 'The Little Mermaid',
  movieAliases: [],
  year: 1989,
  category: 'animated',
  tier: 1,
  searchHint: 'Under the Sea The Little Mermaid',
  itunesTrackId: null,
  startOffset: 0,
};

describe('eraForYear', () => {
  it('maps years to the plan’s eras', () => {
    expect(eraForYear(1937)).toBe('classic');
    expect(eraForYear(1988)).toBe('classic');
    expect(eraForYear(1989)).toBe('renaissance');
    expect(eraForYear(1999)).toBe('renaissance');
    expect(eraForYear(2000)).toBe('2000s');
    expect(eraForYear(2013)).toBe('2010s');
    expect(eraForYear(2024)).toBe('2020s');
  });
});

describe('songId', () => {
  it('slugs the title and appends the year', () => {
    expect(songId('Under the Sea', 1989)).toBe('under-the-sea-1989');
    expect(songId("I Wan'na Be Like You", 1967)).toBe('i-wanna-be-like-you-1967');
    expect(songId('Proud Corazón', 2017)).toBe('proud-corazon-2017');
    expect(songId('Do You Want to Build a Snowman?', 2013)).toBe(
      'do-you-want-to-build-a-snowman-2013',
    );
  });
});

describe('validateSeed', () => {
  it('accepts a valid entry', () => {
    expect(validateSeed([valid])).toEqual([]);
  });

  it('rejects a non-array', () => {
    expect(validateSeed({})).toHaveLength(1);
  });

  it('catches duplicate ids and duplicate songs', () => {
    const problems = validateSeed([valid, valid]);
    expect(problems.some((p) => p.includes('duplicate id'))).toBe(true);
    expect(problems.some((p) => p.includes('appears twice'))).toBe(true);
  });

  it('checks enums, year and offsets', () => {
    const problems = validateSeed([
      { ...valid, category: 'muppets', tier: 4, year: 1900, startOffset: 30 },
    ]);
    expect(problems.join('\n')).toMatch(/category/);
    expect(problems.join('\n')).toMatch(/tier/);
    expect(problems.join('\n')).toMatch(/year/);
    expect(problems.join('\n')).toMatch(/startOffset/);
  });

  it('requires the id to end with the year', () => {
    expect(validateSeed([{ ...valid, id: 'under-the-sea-2023' }]).join()).toMatch(
      /end with the year/,
    );
  });

  it('rejects aliases that are long enough to be lyric lines', () => {
    const problems = validateSeed([
      { ...valid, aliases: ['one two three four five six seven eight nine'] },
    ]);
    expect(problems.join()).toMatch(/too long/);
  });
});
