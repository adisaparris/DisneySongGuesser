import type { ReactNode } from 'react';
import { Corner, Sparkle } from '../theme/ornaments';
import './GiltFrame.css';

/**
 * An ornate gilt frame for the album art: gold-leaf moulding with carved
 * corners. Without a picture it frames a plain gold sparkle instead.
 */
export default function GiltFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="gilt-frame">
      <div className="gilt-frame__inner">
        {children ?? <Sparkle className="gilt-frame__placeholder" />}
      </div>
      <Corner className="gilt-frame__corner gilt-frame__corner--tl" />
      <Corner className="gilt-frame__corner gilt-frame__corner--tr" />
      <Corner className="gilt-frame__corner gilt-frame__corner--br" />
      <Corner className="gilt-frame__corner gilt-frame__corner--bl" />
    </div>
  );
}
