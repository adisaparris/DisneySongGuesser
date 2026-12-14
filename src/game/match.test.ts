import { describe, expect, it } from 'vitest';
import { normalize } from './match';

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
