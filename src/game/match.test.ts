import { describe, expect, it } from 'vitest';
import { isCorrect, normalize } from './match';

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
});
