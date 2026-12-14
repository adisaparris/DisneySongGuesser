import { useState, type ReactNode } from 'react';

/**
 * Turns the page when `turnKey` changes (a new song, a new day): the new
 * page swings in from the spine, or fades in with reduced motion (see
 * .page-turn in base.css). The first page just appears.
 */
export default function PageTurn({ turnKey, children }: { turnKey: string; children: ReactNode }) {
  const [firstKey] = useState(turnKey);
  const turned = turnKey !== firstKey;
  return (
    <div key={turnKey} className={turned ? 'page-turn page-turn--in' : 'page-turn'}>
      {children}
    </div>
  );
}
