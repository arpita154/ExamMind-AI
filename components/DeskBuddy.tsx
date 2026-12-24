'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PixelSticker } from '@/components/PixelSticker';
import { cn } from '@/lib/utils';

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  baseX: number;
  baseY: number;
  lastX: number;
  lastY: number;
  lastT: number;
  vx: number;
  vy: number;
}

/**
 * A pixel pet you can pick up, drag and throw across the desk. It settles where
 * it lands, then wanders back home. Decorative only: it never traps focus or
 * blocks the page, and motion is disabled for reduced-motion visitors.
 */
export function DeskBuddy({ className }: { className?: string }) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<DragState | null>(null);
  const resetTimer = useRef<number | null>(null);

  const clearReset = useCallback(() => {
    if (resetTimer.current !== null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
  }, []);

  useEffect(() => clearReset, [clearReset]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    clearReset();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: pos.x,
      baseY: pos.y,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: performance.now(),
      vx: 0,
      vy: 0,
    };
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const now = performance.now();
    const dt = Math.max(16, now - state.lastT);
    state.vx = (event.clientX - state.lastX) / dt;
    state.vy = (event.clientY - state.lastY) / dt;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastT = now;

    const x = Math.max(-180, Math.min(180, state.baseX + event.clientX - state.startX));
    const y = Math.max(-120, Math.min(160, state.baseY + event.clientY - state.startY));
    setPos({ x, y });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);

    // Throw with the last flick velocity, clamped to the desk area.
    const throwX = Math.max(-170, Math.min(170, pos.x + state.vx * 260));
    const throwY = Math.max(-110, Math.min(150, pos.y + state.vy * 260));
    setPos({ x: throwX, y: throwY });

    resetTimer.current = window.setTimeout(() => setPos({ x: 0, y: 0 }), 1700);
  };

  return (
    <div
      role="img"
      aria-label="Pixel study cat sticker — draggable"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      className={cn(
        'touch-none select-none',
        dragging
          ? 'cursor-grabbing transition-none'
          : 'cursor-grab transition-transform duration-700 ease-out motion-reduce:transition-none',
        className
      )}
    >
      <span className={cn('inline-block', dragging ? 'rotate-6' : 'animate-float-note')}>
        <PixelSticker art="cat" size={44} />
      </span>
    </div>
  );
}
