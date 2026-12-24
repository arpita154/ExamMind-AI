'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { MoonWindowMark, SplitFlapWordmark } from '@/components/ExamMindLogo';
import { PixelSticker, type PixelArtName } from '@/components/PixelSticker';
import { cn } from '@/lib/utils';

const LOGO_MS = 2300;
const WELCOME_MS = 2500;

type Phase = 'logo' | 'welcome' | 'done';

/** sessionStorage key that keeps the splash to once per browser session. */
const SEEN_KEY = 'exammind.brandSplash.seen';

const FLOATING_STICKERS: {
  art: PixelArtName;
  position: string;
  size: number;
  rotation: string;
  delay: number;
}[] = [
  { art: 'moon', position: '-left-7 top-4 sm:-left-24 sm:top-8', size: 40, rotation: '-10deg', delay: 180 },
  { art: 'notebook', position: '-right-6 top-0 sm:-right-24 sm:top-2', size: 42, rotation: '10deg', delay: 260 },
  { art: 'clock', position: '-bottom-3 -left-5 sm:-bottom-8 sm:-left-20', size: 42, rotation: '-7deg', delay: 340 },
  { art: 'pencil', position: '-bottom-4 -right-5 sm:-bottom-10 sm:-right-20', size: 40, rotation: '14deg', delay: 420 },
];

/** Decorative star dots on the night cover. */
const STARS = [
  { top: '12%', left: '10%', size: 4, delay: 0 },
  { top: '22%', left: '24%', size: 3, delay: 400 },
  { top: '9%', left: '38%', size: 3, delay: 900 },
  { top: '17%', left: '62%', size: 4, delay: 200 },
  { top: '8%', left: '82%', size: 3, delay: 1100 },
  { top: '34%', left: '90%', size: 4, delay: 600 },
  { top: '56%', left: '7%', size: 3, delay: 1300 },
  { top: '66%', left: '16%', size: 4, delay: 300 },
  { top: '74%', left: '86%', size: 3, delay: 800 },
  { top: '44%', left: '14%', size: 3, delay: 1500 },
];

function hasSeenSplash(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSplashSeen() {
  try {
    window.sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // A private-mode browser that blocks storage just gets the splash again.
  }
}

/**
 * Branded first-load experience for the public home page.
 *
 * Stage 1 is a moonlit study cover: the moon-window mark floats among
 * stationery stickers while the split-flap wordmark flips into place. The
 * cover then turns like a notebook page to reveal stage 2 — a ruled, punched
 * notebook sheet with a welcome note that greets the visitor by first name
 * when signed in.
 *
 * Shown once per browser session, skippable with Escape/Enter or the buttons.
 * Reduced-motion visitors go straight to the welcome sheet without animation.
 */
export function BrandSplash() {
  const { user, fullName, loading: authLoading } = useAuth();
  const [phase, setPhase] = useState<Phase>('logo');
  const [visible, setVisible] = useState(false);
  const timers = useRef<number[]>([]);
  const dismissed = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const prefersReducedMotion = useCallback(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const dismiss = useCallback(() => {
    if (dismissed.current) return;
    dismissed.current = true;
    setPhase('done');
    markSplashSeen();
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (hasSeenSplash()) {
      dismissed.current = true;
      return;
    }

    setVisible(true);

    const reduced = prefersReducedMotion();
    setPhase(reduced ? 'welcome' : 'logo');

    timers.current.push(
      window.setTimeout(() => setPhase('welcome'), reduced ? 0 : LOGO_MS),
      window.setTimeout(() => dismiss(), reduced ? WELCOME_MS : LOGO_MS + WELCOME_MS)
    );

    return () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current = [];
    };
  }, [authLoading, dismiss, prefersReducedMotion]);

  useEffect(() => {
    if (phase !== 'done') return;
    // Let the fade finish before unmounting so the home page never flashes in.
    const id = window.setTimeout(() => setVisible(false), 400);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    if (!visible) return;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter') {
        event.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, dismiss]);

  if (!visible) return null;

  const firstName = fullName?.trim().split(/\s+/)[0];
  const greeting = firstName ? `Welcome back, ${firstName}` : 'Welcome to ExamMind AI';
  const strapline = firstName
    ? 'Your notes, practice questions, and mock tests are ready when you are.'
    : 'Turn your notes into exam-ready answers, practice questions, and revision cards.';
  const ariaLabel = phase === 'logo' ? 'Opening ExamMind AI' : greeting;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      tabIndex={-1}
      className={cn(
        'fixed inset-0 z-[100] overflow-hidden bg-background outline-none transition-opacity duration-400',
        phase === 'done' ? 'pointer-events-none opacity-0' : 'opacity-100'
      )}
    >
      {/* Stage 2 sits underneath; the night cover turns away to reveal it. */}
      <div
        aria-hidden={phase !== 'welcome'}
        className={cn(
          'absolute inset-0 z-10 flex items-center justify-center overflow-hidden bg-background px-4 [perspective:1800px]',
          phase === 'welcome' ? 'page-turn-in' : 'pointer-events-none invisible opacity-0'
        )}
        style={{ animationDelay: '0.26s' }}
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -left-24 top-10 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute -right-16 bottom-8 h-80 w-80 rounded-full bg-accent/40 blur-3xl" />
          <div
            className="absolute inset-0 opacity-50"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0, transparent 31px, hsl(var(--foreground) / 0.05) 31px, hsl(var(--foreground) / 0.05) 32px)',
            }}
          />
          <span className="absolute left-[8%] top-[16%] hidden rotate-[-10deg] opacity-70 md:block">
            <PixelSticker art="moon" size={46} />
          </span>
          <span className="absolute right-[9%] top-[22%] hidden rotate-[9deg] opacity-70 md:block">
            <PixelSticker art="ruler" size={48} />
          </span>
          <span className="absolute bottom-[12%] left-[10%] hidden rotate-[6deg] opacity-70 lg:block">
            <PixelSticker art="paperclip" size={46} />
          </span>
        </div>

        <div className="tape-top relative w-full max-w-lg">
          <div className="notebook-page binder-holes page-curl relative rounded-2xl border-2 border-foreground/10 px-5 pb-7 pl-12 pt-8 text-center shadow-[4px_5px_0_0_hsl(var(--foreground)/0.1)] sm:px-9 sm:pb-8 sm:pl-16 sm:pt-10">
            <div className="mx-auto mb-4 flex w-fit items-center gap-2 rounded-2xl border-2 border-foreground/10 bg-card/85 px-3 py-2 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]">
              <PixelSticker art="notebook" size={26} />
              <PixelSticker art="student" size={28} />
              <PixelSticker art="clock" size={26} />
            </div>
            <p className="font-hand text-xl leading-none text-primary">
              {firstName ? 'good to see you again' : 'welcome to your study desk'}
            </p>
            <h1 className="mt-1.5 font-display text-3xl tracking-tight sm:text-4xl">{greeting}</h1>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              {strapline}
            </p>

            {user ? (
              <div className="mt-5 flex flex-col items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-full border-2 border-success/30 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success">
                  <Sparkles className="h-3.5 w-3.5" />
                  Signed in
                </div>
                <p className="text-xs text-muted-foreground">Taking you to your dashboard…</p>
              </div>
            ) : (
              <p className="mt-5 text-xs text-muted-foreground">Continue to the home page…</p>
            )}

            <div className="mt-6 flex flex-col items-center gap-3">
              <Button type="button" onClick={dismiss} className="gap-1.5">
                {user ? 'Open my notebook' : 'Step inside'}
                <ArrowRight className="h-4 w-4" />
              </Button>
              <button
                type="button"
                onClick={dismiss}
                className="font-hand text-base text-muted-foreground underline decoration-dashed decoration-foreground/25 underline-offset-4 transition-colors hover:text-foreground"
              >
                skip intro
              </button>
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground/80">Press Esc to skip</p>
          </div>
        </div>
      </div>

      {/* Stage 1 — moonlit cover with the split-flap wordmark */}
      <div
        aria-hidden={phase !== 'logo'}
        className={cn(
          'absolute inset-0 z-20 flex items-center justify-center overflow-hidden bg-[#171c2e] px-4 [perspective:1800px]',
          phase === 'logo' ? 'opacity-100' : 'page-turn-out pointer-events-none'
        )}
      >
        <div aria-hidden="true" className="splash-night absolute inset-0" />
        <div aria-hidden="true" className="splash-desk-glow absolute inset-0" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {STARS.map((star, index) => (
            <span
              key={index}
              className="animate-star-twinkle absolute rounded-full bg-[#f4ecdc]"
              style={{
                top: star.top,
                left: star.left,
                width: star.size,
                height: star.size,
                animationDelay: `${star.delay}ms`,
              }}
            />
          ))}
        </div>

        <div className="relative flex w-full max-w-2xl flex-col items-center text-center">
          <div className="relative mb-9 animate-logo-pop">
            <div className="moon-tile relative flex h-36 w-36 rotate-[-2deg] items-center justify-center rounded-[2.2rem] border-2 border-[#f4ecdc]/25 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.7),0_6px_0_0_rgba(0,0,0,0.35)] sm:h-44 sm:w-44">
              <MoonWindowMark className="h-[84%] w-[84%]" />
            </div>

            {FLOATING_STICKERS.map((sticker) => (
              <span
                key={sticker.art}
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute select-none drop-shadow-[2px_2px_0_rgba(0,0,0,0.35)]',
                  sticker.position
                )}
              >
                <span
                  className="block animate-sticker-pop"
                  style={{
                    animationDelay: `${sticker.delay}ms`,
                    ['--sticker-rot' as string]: sticker.rotation,
                  }}
                >
                  <PixelSticker art={sticker.art} size={sticker.size} />
                </span>
              </span>
            ))}
          </div>

          <div className="sm:hidden">
            <SplitFlapWordmark size="md" animate />
          </div>
          <div className="hidden sm:block">
            <SplitFlapWordmark size="xl" animate />
          </div>
          <p className="mt-4 font-hand text-lg font-semibold leading-none text-[#f4ecdc]/75 sm:text-xl">
            your notes, every page cited.
          </p>

          <div className="mt-9 flex flex-col items-center gap-3" role="status" aria-live="polite">
            <p className="flex items-center gap-1.5 font-hand text-xl leading-none text-[#f4ecdc]/80">
              opening your notebook
              <span className="inline-flex translate-y-[1px] items-center gap-1" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <span
                    key={index}
                    className="h-1.5 w-1.5 animate-dot-hop rounded-full bg-[#f6d77a]"
                    style={{ animationDelay: `${index * 160}ms` }}
                  />
                ))}
              </span>
            </p>
            <div className="relative h-2.5 w-56 overflow-hidden rounded-full border border-[#f4ecdc]/15 bg-white/10">
              <div
                className="h-full animate-splash-progress rounded-full bg-gradient-to-r from-[#f6d77a] via-[#f6d77a] to-primary"
                style={{ animationDuration: '2.1s' }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={dismiss}
            className="mt-7 rounded-full px-3 py-1.5 font-hand text-base text-[#f4ecdc]/65 underline decoration-dashed decoration-[#f4ecdc]/25 underline-offset-4 transition-colors hover:text-[#f4ecdc]"
          >
            skip intro
          </button>
        </div>
      </div>
    </div>
  );
}
