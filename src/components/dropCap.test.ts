import { describe, expect, it } from 'vitest';
import { splitInitial } from './dropCap';

describe('splitInitial', () => {
  it('takes the first letter as the initial', () => {
    expect(splitInitial('Love Is an Open Door')).toEqual({
      initial: 'L',
      rest: 'ove Is an Open Door',
    });
    expect(splitInitial('A Whole New World')).toEqual({ initial: 'A', rest: ' Whole New World' });
  });

  it('keeps an accent with its letter', () => {
    expect(splitInitial('Ébène')).toEqual({ initial: 'É', rest: 'bène' });
    expect(splitInitial('Été')).toEqual({ initial: 'É', rest: 'té' });
  });

  it('accepts a leading digit', () => {
    expect(splitInitial('101 Dalmatians')).toEqual({ initial: '1', rest: '01 Dalmatians' });
  });

  it('leaves titles that start with punctuation or a modifier letter alone', () => {
    expect(splitInitial('“Evermore”')).toBeNull();
    expect(splitInitial('ʻŌlelo')).toBeNull();
    expect(splitInitial('')).toBeNull();
  });

  it('keeps a one-letter title whole', () => {
    expect(splitInitial('I')).toEqual({ initial: 'I', rest: '' });
  });
});
