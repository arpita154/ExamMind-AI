import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StickyTone = 'yellow' | 'pink' | 'mint' | 'blue' | 'lavender' | 'cream';

export type StickyTilt = 'none' | 'left' | 'right' | 'left-lg' | 'right-lg';

export const STICKY_TONES: StickyTone[] = ['yellow', 'pink', 'mint', 'blue', 'lavender', 'cream'];

const TONE_CLASS: Record<StickyTone, string> = {
  yellow: 'sticky-yellow',
  pink: 'sticky-pink',
  mint: 'sticky-mint',
  blue: 'sticky-blue',
  lavender: 'sticky-lavender',
  cream: 'sticky-cream',
};

const TILT_CLASS: Record<StickyTilt, string> = {
  none: '',
  left: 'note-rot-l',
  right: 'note-rot-r',
  'left-lg': 'note-rot-l-lg',
  'right-lg': 'note-rot-r-lg',
};

/**
 * Class names for a sticky note. Exported so non-div elements (for example a
 * suggestion button) can wear the same sticky-note paper look.
 */
export function stickyNoteClass(options?: {
  tone?: StickyTone;
  tilt?: StickyTilt;
  lift?: boolean;
  pin?: boolean;
  className?: string;
}) {
  const { tone = 'yellow', tilt = 'none', lift = true, pin = false, className } = options || {};
  return cn(
    'sticky-note',
    TONE_CLASS[tone],
    TILT_CLASS[tilt],
    lift && 'note-lift',
    pin && 'sticky-pin',
    className
  );
}

/**
 * A paper sticky note pinned to the exam desk. Text inside inherits the fixed
 * paper ink colour (`--note-ink`), so use `sticky-muted` for secondary copy
 * instead of `text-muted-foreground`.
 */
export function StickyNote({
  tone = 'yellow',
  tilt = 'none',
  lift = true,
  pin = false,
  className,
  children,
}: {
  tone?: StickyTone;
  tilt?: StickyTilt;
  lift?: boolean;
  pin?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={stickyNoteClass({ tone, tilt, lift, pin, className })}>
      {children}
    </div>
  );
}
