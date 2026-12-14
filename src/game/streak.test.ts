import { describe, expect, it } from 'vitest';
import { isStreak, NO_STREAK, recordResult } from './streak';

describe('streak', () => {
  it('counts consecutive wins and remembers the best run', () => {
    let s = NO_STREAK;
    s = recordResult(s, true);
    s = recordResult(s, true);
    expect(s).toEqual({ current: 2, best: 2 });
    s = recordResult(s, false);
    expect(s).toEqual({ current: 0, best: 2 });
    s = recordResult(s, true);
    expect(s).toEqual({ current: 1, best: 2 });
  });

  it('validates stored streaks', () => {
    expect(isStreak({ current: 1, best: 3 })).toBe(true);
    expect(isStreak({ current: 4, best: 3 })).toBe(false);
    expect(isStreak({ current: -1, best: 0 })).toBe(false);
    expect(isStreak({ current: 1.5, best: 3 })).toBe(false);
    expect(isStreak(null)).toBe(false);
  });
});
