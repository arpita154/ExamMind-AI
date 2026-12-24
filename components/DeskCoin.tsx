'use client';

import { useState } from 'react';
import { PixelSticker } from '@/components/PixelSticker';

/**
 * A little hidden coin on the desk. Clicking it flips up a hand-written note.
 * No points, streaks or fake rewards — just a nudge to take a real break.
 */
export function DeskCoin({ className }: { className?: string }) {
  const [found, setFound] = useState(false);

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setFound((value) => !value)}
        aria-expanded={found}
        aria-label={found ? 'Put the study coin back' : 'Pick up the study coin'}
        className="group relative block rounded-full p-1 transition-transform hover:-translate-y-1 hover:rotate-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <PixelSticker art="coin" size={30} className="drop-shadow-[1px_2px_0_rgba(0,0,0,0.12)]" />
        <span className="absolute inset-0 -z-10 rounded-full bg-warning/20 blur-md transition-opacity group-hover:opacity-100 opacity-60" />
      </button>

      {found && (
        <div className="absolute right-0 top-full z-20 mt-2 w-44 rotate-2 rounded-xl border-2 border-foreground/20 bg-card p-2.5 text-left shadow-[2px_3px_0_0_hsl(var(--foreground)/0.12)]">
          <p className="font-hand text-[15px] leading-tight text-foreground">
            You found a study coin!
          </p>
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            Spend it on a real 10-minute break. Your notes will still be here.
          </p>
        </div>
      )}
    </div>
  );
}
