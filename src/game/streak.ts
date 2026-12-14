/** Consecutive wins. It carries over between visits until a loss, as on SongSpot. */
export type Streak = { current: number; best: number };

export const NO_STREAK: Streak = { current: 0, best: 0 };

export function recordResult(streak: Streak, won: boolean): Streak {
  if (!won) return { current: 0, best: streak.best };
  const current = streak.current + 1;
  return { current, best: Math.max(streak.best, current) };
}

export function isStreak(value: unknown): value is Streak {
  if (typeof value !== 'object' || value === null) return false;
  const { current, best } = value as Record<string, unknown>;
  return (
    Number.isInteger(current) &&
    Number.isInteger(best) &&
    (current as number) >= 0 &&
    (best as number) >= (current as number)
  );
}
