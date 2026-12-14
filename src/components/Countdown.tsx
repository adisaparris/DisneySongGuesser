import { useEffect, useState } from 'react';

function format(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Time left until `until`, ticking every second, as H:MM:SS. Calls `onDone`
 * once the time is up. The timer role keeps screen readers from announcing
 * every tick.
 */
export default function Countdown({ until, onDone }: { until: Date; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const left = until.getTime() - now;

  useEffect(() => {
    if (left <= 0) {
      onDone();
      return;
    }
    // Tick on the second boundary so the display never skips a number.
    const timer = setTimeout(() => setNow(Date.now()), (left % 1000) + 20);
    return () => clearTimeout(timer);
  }, [left, onDone]);

  return (
    <time role="timer" dateTime={until.toISOString()}>
      {format(left)}
    </time>
  );
}
