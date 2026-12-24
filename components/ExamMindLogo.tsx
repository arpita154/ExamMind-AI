import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/**
 * The ExamMind AI mark: a moonlit arched window sitting on an open notebook,
 * with a coral page turning up from the spine. Drawn for the night-study
 * palette: a deep ink-blue tile, cream window bars, warm moon, paper pages.
 *
 * Decorative by default — the wordmark (or surrounding control) carries the
 * accessible name.
 */
export function MoonWindowMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('shrink-0', className)}
      aria-hidden="true"
      fill="none"
    >
      {/* arched window frame, sitting behind the notebook */}
      <path
        d="M15.5 49V27.5C15.5 17.8 22.9 10 32 10s16.5 7.8 16.5 17.5V49"
        stroke="#f4ecdc"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      {/* crescent moon: full moon disc with an offset disc in the tile colour */}
      <circle cx="36.4" cy="21.4" r="8.4" fill="#f6d77a" />
      <circle cx="40.1" cy="18.9" r="7.1" fill="#27304d" />
      {/* scattered stars */}
      <circle cx="22.6" cy="20.2" r="1.1" fill="#f4ecdc" />
      <circle cx="23.4" cy="37" r="0.95" fill="#f4ecdc" opacity="0.9" />
      <circle cx="44.8" cy="35.8" r="1" fill="#f4ecdc" opacity="0.85" />
      {/* window mullions */}
      <path
        d="M32 11.4V49M16.8 29.6h30.4"
        stroke="#f4ecdc"
        strokeOpacity="0.5"
        strokeWidth="2"
      />
      {/* open notebook base */}
      <path
        d="M7.5 50.8C15.2 47 24.2 46.8 32 51v8.2c-7.8-4-16.8-3.8-24.5.2V50.8Z"
        fill="#f4ecdc"
      />
      <path
        d="M56.5 50.8C48.8 47 39.8 46.8 32 51v8.2c7.8-4 16.8-3.8 24.5.2V50.8Z"
        fill="#f4ecdc"
      />
      {/* ruled lines on the open pages */}
      <path
        d="M12 53.5c4.6-1.8 9.3-1.8 14-.1M12.4 56.3c4.4-1.6 8.8-1.7 13.2-.3"
        stroke="#b8a88d"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path
        d="M38 53.4c4.7-1.7 9.4-1.7 14 .1M38.4 56.2c4.4-1.5 8.8-1.4 13.2.3"
        stroke="#b8a88d"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path d="M32 51v8.2" stroke="#c9b79a" strokeWidth="1.4" strokeLinecap="round" />
      {/* the page mid-turn */}
      <path
        d="M32 51.2c4.6-8.4 14.2-11.4 24-8l-2.4 6.4c-7.6-2.5-14.6-1.2-21.6 3.4v-1.8Z"
        fill="#e4573d"
        stroke="#27304d"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type LogoSize = 'sm' | 'md' | 'lg' | 'xl';

const FLAP_SIZES: Record<
  LogoSize,
  { h: number; w: number; font: number; gap: number; wordGap: number; radius: number }
> = {
  sm: { h: 21, w: 14.5, font: 12, gap: 1.5, wordGap: 5, radius: 3 },
  md: { h: 26, w: 18, font: 14.5, gap: 2, wordGap: 6, radius: 4 },
  lg: { h: 38, w: 26, font: 21, gap: 2.5, wordGap: 8, radius: 5 },
  xl: { h: 50, w: 34.5, font: 28, gap: 3, wordGap: 11, radius: 7 },
};

/** Narrow letters keep the split-flap board tidy; M/W get a wider tile. */
const LETTER_SCALE: Record<string, number> = { I: 0.68, M: 1.26, W: 1.26 };

/**
 * Split-flap departure-board wordmark. Each letter sits on its own flap tile
 * with a horizontal split line; the "AI" flaps are coral. In light mode the
 * tiles are espresso with cream letters; dark mode inverts them automatically.
 * Pass `animate` to flip the tiles into place one after another.
 */
export function SplitFlapWordmark({
  size = 'md',
  animate = false,
  className,
}: {
  size?: LogoSize;
  animate?: boolean;
  className?: string;
}) {
  const dims = FLAP_SIZES[size];
  const style = {
    '--flap-h': `${dims.h}px`,
    '--flap-w': `${dims.w}px`,
    '--flap-font': `${dims.font}px`,
    '--flap-gap': `${dims.gap}px`,
    '--flap-word-gap': `${dims.wordGap}px`,
    '--flap-radius': `${dims.radius}px`,
  } as CSSProperties;

  let order = 0;
  const groups = ['EXAMMIND', 'AI'].map((word, groupIndex) => (
    <span
      key={word}
      className={cn('flap-group', groupIndex === 1 && 'flap-group--accent')}
    >
      {word.split('').map((letter, letterIndex) => {
        const delay = order * 48;
        order += 1;
        return (
          <span
            key={`${letter}-${letterIndex}`}
            aria-hidden="true"
            className={cn('flap-tile', groupIndex === 1 && 'flap-tile--accent')}
            style={{
              width: `calc(var(--flap-w) * ${LETTER_SCALE[letter] ?? 1})`,
              ['--flap-delay' as string]: `${delay}ms`,
            }}
          >
            {letter}
          </span>
        );
      })}
    </span>
  ));

  return (
    <span
      role="img"
      aria-label="ExamMind AI"
      className={cn('split-flap', animate && 'split-flap--animate', className)}
      style={style}
    >
      {groups}
    </span>
  );
}

/**
 * ExamMind AI lockup: the moon-window tile beside the split-flap wordmark,
 * with an optional handwritten tagline. Used in the splash, auth pages, the
 * home hero, and anywhere the brand signs its name.
 */
export function ExamMindLogo({
  size = 'md',
  className,
  labelClassName,
  withTagline = false,
  iconClassName,
}: {
  size?: LogoSize;
  className?: string;
  labelClassName?: string;
  withTagline?: boolean;
  iconClassName?: string;
}) {
  const dims = {
    sm: {
      tile: 'h-9 w-9 rounded-[10px]',
      gap: 'gap-2.5',
      tag: 'text-[10px]',
    },
    md: {
      tile: 'h-11 w-11 rounded-xl',
      gap: 'gap-3',
      tag: 'text-[11px]',
    },
    lg: {
      tile: 'h-14 w-14 rounded-2xl',
      gap: 'gap-3.5',
      tag: 'text-xs',
    },
    xl: {
      tile: 'h-16 w-16 rounded-[1.35rem] sm:h-[4.5rem] sm:w-[4.5rem]',
      gap: 'gap-3.5 sm:gap-4',
      tag: 'text-xs sm:text-sm',
    },
  }[size];

  return (
    <span className={cn('inline-flex items-center', dims.gap, className)}>
      <span
        aria-hidden="true"
        className={cn(
          'moon-tile relative flex shrink-0 -rotate-2 items-center justify-center border-2 border-foreground/20 shadow-[3px_3px_0_0_hsl(var(--foreground)/0.55)]',
          dims.tile,
          iconClassName
        )}
      >
        <MoonWindowMark className="h-[82%] w-[82%]" />
      </span>
      <span className="flex flex-col items-start leading-none">
        {size === 'xl' ? (
          <>
            <span className={cn('sm:hidden', labelClassName)}>
              <SplitFlapWordmark size="md" />
            </span>
            <span className={cn('hidden sm:inline-flex', labelClassName)}>
              <SplitFlapWordmark size="xl" />
            </span>
          </>
        ) : (
          <SplitFlapWordmark size={size} className={labelClassName} />
        )}
        {withTagline && (
          <span
            className={cn(
              'mt-1.5 font-hand font-semibold leading-none text-muted-foreground',
              dims.tag
            )}
          >
            your notes, every page cited.
          </span>
        )}
      </span>
    </span>
  );
}
