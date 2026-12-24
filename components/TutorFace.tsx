'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { AvatarGender, HairColorKey, SkinToneKey } from '@/lib/ai-preferences';

export type TutorMood = 'idle' | 'blink' | 'listen' | 'think' | 'talk' | 'smile';

const SKIN_TONES: Record<SkinToneKey, [string, string, string]> = {
  fair: ['#ffedd5', '#f9dcbc', '#f0cda6'],
  medium: ['#ffe3c2', '#f7cfa3', '#eebd8f'],
  warm: ['#eec38d', '#dda96d', '#c98f4e'],
  deep: ['#c98a5a', '#a96f42', '#8a5730'],
};

const HAIR_COLORS: Record<HairColorKey, [string, string]> = {
  black: ['#3a2c22', '#17100b'],
  brown: ['#5a3d24', '#2b1d12'],
  auburn: ['#9a5638', '#5f2d18'],
  blonde: ['#dcbc7a', '#a97e35'],
  silver: ['#c7ccd1', '#8f979e'],
};

const STATUS_LABEL: Record<TutorMood, string> = {
  idle: 'Ready when you are',
  blink: 'Ready when you are',
  listen: 'Listening…',
  think: 'Thinking…',
  talk: 'Speaking…',
  smile: 'Great answer!',
};

/**
 * The AI tutor's face: a friendly illustrated person that reacts like one —
 * pupils follow your cursor, it blinks and breathes, tilts its head to listen
 * (with pulsing ear rings), looks up-left while thinking, animates its mouth
 * while speaking, and smiles after a good answer.
 */
export function TutorFace({
  mood = 'idle',
  className,
  gender = 'female',
  skinTone = 'medium',
  hairColor = 'brown',
}: {
  mood?: TutorMood;
  className?: string;
  gender?: AvatarGender;
  skinTone?: SkinToneKey;
  hairColor?: HairColorKey;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });

  const talking = mood === 'talk';
  const listening = mood === 'listen';
  const thinking = mood === 'think';
  const smiling = mood === 'smile';

  // Pupils follow the cursor while the tutor is idle/listening/smiling.
  useEffect(() => {
    if (thinking || talking) return;
    const onMove = (event: MouseEvent) => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = event.clientX - cx;
      const dy = event.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, dist / 320);
      setGaze({
        x: (dx / dist) * reach * 3.4,
        y: (dy / dist) * reach * 2.2,
      });
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, [thinking, talking]);

  const pupil =
    thinking
      ? { x: -2.6, y: -2.0 }
      : listening
        ? { x: gaze.x * 0.4, y: 1.6 }
        : gaze;

  const lipColor = gender === 'female' ? '#be5a6b' : '#b45309';
  const headTilt = listening
    ? 'rotate(-3deg) translateY(2px)'
    : thinking
      ? 'rotate(2deg)'
      : 'rotate(0deg)';

  return (
    <div ref={wrapRef} className={cn('relative mx-auto w-44 select-none', className)} aria-hidden>
      <svg viewBox="0 0 200 200" className="h-auto w-full drop-shadow-xl">
        <defs>
          <radialGradient id="tutor-skin" cx="50%" cy="38%" r="75%">
            <stop offset="0%" stopColor={SKIN_TONES[skinTone][0]} />
            <stop offset="65%" stopColor={SKIN_TONES[skinTone][1]} />
            <stop offset="100%" stopColor={SKIN_TONES[skinTone][2]} />
          </radialGradient>
          <linearGradient id="tutor-hair" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={HAIR_COLORS[hairColor][0]} />
            <stop offset="100%" stopColor={HAIR_COLORS[hairColor][1]} />
          </linearGradient>
        </defs>

        {/* Shoulders / shirt */}
        <path d="M38 200 Q44 158 100 156 Q156 158 162 200 Z" fill="#2563eb" />
        <path d="M84 156 L100 176 L116 156 L116 200 L84 200 Z" fill="#1d4ed8" opacity="0.55" />
        {/* Neck */}
        <rect x="88" y="132" width="24" height="30" rx="9" fill="#eebd8f" />

        <g style={{ transform: headTilt, transition: 'transform 450ms ease' }}>
          <g className={cn(talking ? 'tutor-bob' : 'tutor-breathe')}>
            {/* Ears */}
            <circle cx="45" cy="104" r="12" fill="url(#tutor-skin)" stroke="#dcab7a" strokeWidth="1.5" />
            <circle cx="155" cy="104" r="12" fill="url(#tutor-skin)" stroke="#dcab7a" strokeWidth="1.5" />
            {listening && (
              <>
                <circle cx="45" cy="104" r="16" fill="none" stroke="#6366f1" strokeWidth="2.5">
                  <animate attributeName="r" values="14;24;14" dur="1.3s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.75;0.05;0.75" dur="1.3s" repeatCount="indefinite" />
                </circle>
                <circle cx="155" cy="104" r="16" fill="none" stroke="#6366f1" strokeWidth="2.5">
                  <animate attributeName="r" values="14;24;14" dur="1.3s" begin="0.35s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.75;0.05;0.75" dur="1.3s" begin="0.35s" repeatCount="indefinite" />
                </circle>
              </>
            )}

            {/* Head */}
            <ellipse cx="100" cy="98" rx="57" ry="63" fill="url(#tutor-skin)" stroke="#dcab7a" strokeWidth="1.5" />

            {/* Hair */}
            {gender === 'female' ? (
              <>
                <path
                  d="M38 118 Q32 22 100 20 Q168 22 162 118 L160 156 Q148 164 144 130 Q142 72 122 52 Q100 38 78 52 Q58 72 56 130 Q52 164 40 156 Z"
                  fill="url(#tutor-hair)"
                />
                <ellipse cx="100" cy="52" rx="44" ry="20" fill="url(#tutor-hair)" />
              </>
            ) : (
              <>
                <path
                  d="M43 96 Q38 26 100 24 Q162 26 157 96 Q150 54 126 46 Q100 36 74 46 Q50 54 43 96 Z"
                  fill="url(#tutor-hair)"
                />
                <path d="M44 84 Q42 118 50 130 L58 126 Q52 104 54 84 Z" fill="url(#tutor-hair)" opacity="0.92" />
                <path d="M156 84 Q158 118 150 130 L142 126 Q148 104 146 84 Z" fill="url(#tutor-hair)" opacity="0.92" />
              </>
            )}

            {/* Cheeks */}
            <ellipse cx="64" cy="122" rx="10" ry="6" fill="#fb7185" opacity={smiling || talking ? 0.45 : 0.22} />
            <ellipse cx="136" cy="122" rx="10" ry="6" fill="#fb7185" opacity={smiling || talking ? 0.45 : 0.22} />

            {/* Eyebrows */}
            <g
              style={{
                transform: listening ? 'translateY(-3px)' : thinking ? 'translateY(-1px)' : 'translateY(0)',
                transition: 'transform 350ms ease',
              }}
            >
              <path d="M60 84 Q72 77 86 82" fill="none" stroke="#4a3220" strokeWidth="4" strokeLinecap="round" />
              <path d="M114 82 Q128 77 140 84" fill="none" stroke="#4a3220" strokeWidth="4" strokeLinecap="round" />
            </g>

            {/* Eyes (pupils follow gaze, eyelids blink) */}
            {[72, 128].map((cx) => (
              <g key={cx} style={{ transform: `translate(${pupil.x}px, ${pupil.y}px)`, transition: 'transform 120ms ease-out' }}>
                <g className="tutor-eye">
                  <ellipse cx={cx} cy="100" rx="11" ry="12" fill="#ffffff" stroke="#e5c9a5" strokeWidth="1" />
                  <circle cx={cx} cy="100" r="6.4" fill="#6b4423" />
                  <circle cx={cx} cy="100" r="3.1" fill="#1f2937" />
                  <circle cx={cx - 2.2} cy="97.6" r="1.9" fill="#ffffff" opacity="0.95" />
                </g>
              </g>
            ))}

            {/* Eyelashes (female avatar) */}
            {gender === 'female' && (
              <g stroke="#2b1d12" strokeWidth="2.4" strokeLinecap="round">
                <path d="M61 95 L55 90" />
                <path d="M64 92 L59 86" />
                <path d="M139 95 L145 90" />
                <path d="M136 92 L141 86" />
              </g>
            )}

            {/* Nose */}
            <path d="M100 108 Q105 119 100 124" fill="none" stroke="#d89a63" strokeWidth="2.5" strokeLinecap="round" />

            {/* Mouth */}
            {talking ? (
              <g>
                <ellipse cx="100" cy="141" rx="11" ry="6" fill="#7f3b2d">
                  <animate attributeName="ry" values="3;8;4;9;3" dur="0.32s" repeatCount="indefinite" />
                  <animate attributeName="rx" values="9;11;10;12;9" dur="0.32s" repeatCount="indefinite" />
                </ellipse>
                <ellipse cx="100" cy="145" rx="6" ry="2.6" fill="#e58aa0">
                  <animate attributeName="ry" values="1.2;3;1.6;3.4;1.2" dur="0.32s" repeatCount="indefinite" />
                </ellipse>
              </g>
            ) : smiling ? (
              <path d="M76 138 Q100 160 124 138" fill="none" stroke={lipColor} strokeWidth="4.5" strokeLinecap="round" />
            ) : listening ? (
              <circle cx="100" cy="143" r="5" fill="#7f3b2d" />
            ) : thinking ? (
              <path d="M86 145 Q94 140 102 145 Q110 150 118 144" fill="none" stroke={lipColor} strokeWidth="3.5" strokeLinecap="round" />
            ) : (
              <path d="M82 140 Q100 152 118 140" fill="none" stroke={lipColor} strokeWidth="4" strokeLinecap="round" />
            )}

            {/* Thinking bubbles */}
            {thinking && (
              <g fill="#64748b">
                <circle cx="152" cy="42" r="4.5">
                  <animate attributeName="cy" values="42;33;42" dur="1s" repeatCount="indefinite" />
                </circle>
                <circle cx="163" cy="30" r="3.4">
                  <animate attributeName="cy" values="30;22;30" dur="1s" begin="0.15s" repeatCount="indefinite" />
                </circle>
                <circle cx="172" cy="19" r="2.6">
                  <animate attributeName="cy" values="19;12;19" dur="1s" begin="0.3s" repeatCount="indefinite" />
                </circle>
              </g>
            )}
          </g>
        </g>
      </svg>

      <div className="mt-1 flex items-center justify-center gap-2">
        {(talking || listening) && (
          <span className="flex items-end gap-0.5" aria-hidden>
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="tutor-eq w-1 rounded-full bg-primary"
                style={{ animationDelay: `${i * 0.13}s` }}
              />
            ))}
          </span>
        )}
        <p className="text-center text-xs font-medium text-muted-foreground">{STATUS_LABEL[mood]}</p>
      </div>
    </div>
  );
}
