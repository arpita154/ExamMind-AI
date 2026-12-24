'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, SkipForward, Timer, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { PixelSticker } from '@/components/PixelSticker';
import { cn } from '@/lib/utils';

type Mode = 'focus' | 'break';

const MINUTES = 60;
const SECONDS = 60;

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / MINUTES);
  const seconds = totalSeconds % SECONDS;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Rounds up so the label never reads "24 min focus" after a second of work. */
function formatMinutes(totalSeconds: number): string {
  const minutes = totalSeconds / MINUTES;
  if (minutes < 1) return '<1 min';
  return `${Math.ceil(minutes)} min`;
}

interface FocusTimerProps {
  /** Minutes for a focus block (default 25, the Pomodoro classic). */
  focusMinutes?: number;
  /** Minutes for the break that follows a focus block (default 5). */
  breakMinutes?: number;
  className?: string;
}

/**
 * A local, offline focus timer for study sessions.
 *
 * It is deliberately client-only: no data is sent anywhere, sessions are counted
 * in memory for the current page visit so a student can see how long they have
 * been focusing today, and the count resets on reload. There is no fake
 * persistence or analytics here — the number shown is only ever seconds the
 * student actually spent on this page with the timer running.
 */
export function FocusTimer({
  focusMinutes = 25,
  breakMinutes = 5,
  className,
}: FocusTimerProps) {
  const focusSeconds = Math.max(1, Math.round(focusMinutes * MINUTES));
  const breakSeconds = Math.max(1, Math.round(breakMinutes * MINUTES));

  const [mode, setMode] = useState<Mode>('focus');
  const [remaining, setRemaining] = useState(focusSeconds);
  const [running, setRunning] = useState(false);
  const [completedFocus, setCompletedFocus] = useState(0);
  const [focusedSeconds, setFocusedSeconds] = useState(0);

  // Wall-clock anchoring keeps the countdown honest even if the browser
  // throttles timers in a background tab.
  const deadline = useRef<number | null>(null);
  const ticker = useRef<number | null>(null);

  const total = mode === 'focus' ? focusSeconds : breakSeconds;
  const progress = total > 0 ? Math.round(((total - remaining) / total) * 100) : 0;

  const stop = useCallback(() => {
    if (ticker.current !== null) {
      window.clearInterval(ticker.current);
      ticker.current = null;
    }
    deadline.current = null;
  }, []);

  const complete = useCallback(
    (finishedMode: Mode) => {
      if (finishedMode === 'focus') {
        setCompletedFocus((count) => count + 1);
        setFocusedSeconds((seconds) => seconds + focusSeconds);
        setMode('break');
        setRemaining(breakSeconds);
      } else {
        setMode('focus');
        setRemaining(focusSeconds);
      }
    },
    [breakSeconds, focusSeconds]
  );

  useEffect(() => {
    if (!running) {
      stop();
      return;
    }

    if (deadline.current === null) {
      deadline.current = Date.now() + remaining * 1000;
    }

    ticker.current = window.setInterval(() => {
      if (deadline.current === null) return;
      const left = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setRemaining(left);

      if (left <= 0) {
        stop();
        setRunning(false);
        complete(mode);
      }
    }, 250);

    return stop;
  }, [running, remaining, mode, stop, complete]);

  useEffect(() => {
    document.title = running
      ? `${formatClock(remaining)} · ${mode === 'focus' ? 'Focus' : 'Break'} — ExamMind AI`
      : 'ExamMind AI — Your AI Study & Exam Prep Assistant';
    return () => {
      document.title = 'ExamMind AI — Your AI Study & Exam Prep Assistant';
    };
  }, [running, remaining, mode]);

  const toggle = () => {
    if (running) {
      // Pause: freeze the remaining time so nothing is lost.
      stop();
      setRunning(false);
      return;
    }
    setRunning(true);
  };

  const reset = () => {
    stop();
    setRunning(false);
    setRemaining(mode === 'focus' ? focusSeconds : breakSeconds);
  };

  const skip = () => {
    stop();
    setRunning(false);
    complete(mode);
  };

  const switchMode = (next: Mode) => {
    stop();
    setMode(next);
    setRemaining(next === 'focus' ? focusSeconds : breakSeconds);
  };

  const styles = useMemo(
    () => ({
      accent: mode === 'focus' ? 'text-primary' : 'text-success',
      ring: mode === 'focus' ? 'from-primary/20' : 'from-success/20',
    }),
    [mode]
  );

  return (
    <Card className={cn('overflow-hidden border-2 border-foreground/10 shadow-[3px_3px_0_0_hsl(var(--foreground)/0.08)]', className)}>
      <CardContent className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-foreground/10 bg-card shadow-[1px_1px_0_0_hsl(var(--foreground)/0.08)]">
            <PixelSticker art="clock" size={20} />
          </span>
          <h3 className="text-sm font-bold">Focus timer</h3>
          <span className="ml-auto text-[10px] text-muted-foreground">Stays on this device</span>
        </div>

        <div
          className={cn(
            'relative mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-br to-transparent',
            styles.ring
          )}
        >
          <div
            className="absolute inset-1 rounded-full border-[6px] border-muted"
            style={{ borderTopColor: 'currentColor' }}
            aria-hidden="true"
          />
          <div className="relative text-center">
            <p className="font-mono text-2xl font-bold tabular-nums" aria-live="off">
              {formatClock(remaining)}
            </p>
            <p className={cn('text-[10px] font-semibold uppercase tracking-wider', styles.accent)}>
              {mode === 'focus' ? 'Focus' : 'Break'}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <Progress value={progress} className="h-1.5" />
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>{progress}% of this block</span>
            <span>{formatMinutes(total)}</span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2">
          <Button size="sm" onClick={toggle} className="gap-1.5">
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Pause' : remaining === total ? 'Start' : 'Resume'}
          </Button>
          <Button size="sm" variant="outline" onClick={reset} className="gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
          <Button size="sm" variant="ghost" onClick={skip} className="gap-1.5" title="Finish this block early">
            <SkipForward className="h-3.5 w-3.5" />
            Skip
          </Button>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <Button
            size="sm"
            variant={mode === 'focus' ? 'secondary' : 'ghost'}
            onClick={() => switchMode('focus')}
            className="h-7 flex-1 text-[11px]"
          >
            <Timer className="mr-1 h-3 w-3" />
            Focus {focusMinutes}m
          </Button>
          <Button
            size="sm"
            variant={mode === 'break' ? 'secondary' : 'ghost'}
            onClick={() => switchMode('break')}
            className="h-7 flex-1 text-[11px]"
          >
            <Coffee className="mr-1 h-3 w-3" />
            Break {breakMinutes}m
          </Button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5" />
            Focused this visit
          </span>
          <span className="text-xs font-bold">
            {completedFocus} block{completedFocus === 1 ? '' : 's'} · {formatMinutes(focusedSeconds)}
          </span>
        </div>

        <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
          The timer counts time you actually spend on this page. Nothing is uploaded, and the
          count is not saved after you reload.
        </p>
      </CardContent>
    </Card>
  );
}