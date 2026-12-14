import type { CSSProperties } from 'react';
import { CHAPTER_NUMERALS, LADDER } from '../config';
import { currentStreak, winPercent, type DailyStats as Stats } from '../game/daily';
import { formatSeconds } from '../game/ladder';
import type { RoundState } from '../game/round';
import './DailyStats.css';

type Props = {
  stats: Stats;
  /** Today's puzzle number, for the streak. */
  today: number;
  /** Today's finished round, whose row is highlighted. */
  round: RoundState | null;
};

/**
 * Daily stats: four figures, then how many games were won on each chapter,
 * plus misses. The distribution is a real table, so it reads the same without
 * the bars. Today's row is gold and bold, so it isn't marked by color alone.
 */
export default function DailyStats({ stats, today, round }: Props) {
  const rows = [
    ...LADDER.map((seconds, chapter) => ({
      key: `chapter-${chapter}`,
      label: `${CHAPTER_NUMERALS[chapter]} · ${formatSeconds(seconds)}`,
      name: `Chapter ${CHAPTER_NUMERALS[chapter]}, ${formatSeconds(seconds)}`,
      count: stats.wins[chapter],
      today: round?.status === 'won' && round.chapter === chapter,
    })),
    {
      key: 'missed',
      label: 'Missed',
      name: 'Missed',
      count: stats.played - stats.won,
      today: round?.status === 'lost',
    },
  ];
  const max = Math.max(1, ...rows.map((r) => r.count));

  const figures = [
    { label: 'Played', value: stats.played },
    { label: 'Won', value: `${winPercent(stats)}%` },
    { label: 'Streak', value: currentStreak(stats, today) },
    { label: 'Best streak', value: stats.best },
  ];

  return (
    <section className="daily-stats" aria-labelledby="daily-stats-title">
      <h2 id="daily-stats-title" className="daily-stats__title gilt page-heading">
        Your Daily Songs
      </h2>
      <dl className="daily-stats__figures">
        {figures.map((f) => (
          <div key={f.label} className="daily-stats__figure">
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      <table className="distribution">
        <caption className="distribution__caption">How soon you named it</caption>
        <thead className="visually-hidden">
          <tr>
            <th scope="col">Chapter</th>
            <th scope="col">Games</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.today ? 'distribution__row--today' : undefined}>
              <th scope="row" className="distribution__label">
                <span aria-hidden="true">{r.label}</span>
                <span className="visually-hidden">
                  {r.name}
                  {r.today && ', today'}
                </span>
              </th>
              <td>
                <div className="distribution__cell">
                  <span
                    className="distribution__bar"
                    style={{ '--share': r.count / max } as CSSProperties}
                    aria-hidden="true"
                  />
                  <span className="distribution__count">{r.count}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
