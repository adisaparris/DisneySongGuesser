import { describe, expect, it } from 'vitest';
import { drawFromBag, isBag } from './pool';

/** A deterministic "random" that walks through the given values. */
function sequence(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('drawFromBag', () => {
  const pool = ['a', 'b', 'c', 'd'];

  it('never repeats a song until the whole pool has been played', () => {
    let bag: string[] = [];
    const seen: string[] = [];
    const random = sequence(0.9, 0.1, 0.5, 0.3, 0.7);
    for (let i = 0; i < pool.length; i++) {
      const draw = drawFromBag(pool, bag, random);
      seen.push(draw.id);
      bag = draw.bag;
    }
    expect([...seen].sort()).toEqual(pool);
  });

  it('starts a new pass without repeating the last song straight away', () => {
    for (const r of [0, 0.5, 0.99]) {
      const draw = drawFromBag(pool, ['a', 'b', 'c', 'd'], () => r);
      expect(draw.id).not.toBe('d');
      expect(draw.bag).toEqual([draw.id]);
    }
  });

  it('copes with the pool changing under it', () => {
    const draw = drawFromBag(['b', 'e'], ['a', 'b', 'c'], () => 0);
    expect(draw.id).toBe('e');
    expect(draw.bag).toEqual(['b', 'e']);
  });

  it('works with a one-song pool and refuses an empty one', () => {
    expect(drawFromBag(['a'], ['a'], () => 0).id).toBe('a');
    expect(() => drawFromBag([], [], () => 0)).toThrow(/empty/);
  });
});

describe('isBag', () => {
  it('accepts arrays of IDs only', () => {
    expect(isBag(['a', 'b'])).toBe(true);
    expect(isBag([1])).toBe(false);
    expect(isBag('a')).toBe(false);
  });
});
