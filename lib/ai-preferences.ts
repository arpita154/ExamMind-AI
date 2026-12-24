'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AppLocale } from './i18n';
import { supabase } from './supabase';

export type VoiceGender = 'female' | 'male' | 'system';
export type AvatarGender = 'female' | 'male';
export type SkinToneKey = 'fair' | 'medium' | 'warm' | 'deep';
export type HairColorKey = 'black' | 'brown' | 'auburn' | 'blonde' | 'silver';
export type AiStyle = 'balanced' | 'friendly' | 'exam-coach' | 'strict' | 'chill';
export type AccentKey = 'coral' | 'indigo' | 'sky' | 'violet' | 'emerald' | 'rose' | 'amber';

export interface AiPreferences {
  /** Display name the student gives their AI tutor. */
  tutorName: string;
  avatarGender: AvatarGender;
  skinTone: SkinToneKey;
  hairColor: HairColorKey;
  voiceGender: VoiceGender;
  voiceRate: number; // 0.7 - 1.4
  voicePitch: number; // 0.7 - 1.4
  /** Language the AI should respond in (independent of the UI language). */
  responseLanguage: AppLocale;
  style: AiStyle;
  accent: AccentKey;
  /** Root font-size percentage: 90, 100 or 112.5 behavior via multiplier below. */
  fontScale: number; // 0.9 | 1 | 1.125
}

export const DEFAULT_AI_PREFERENCES: AiPreferences = {
  tutorName: 'ExamMind Tutor',
  avatarGender: 'female',
  skinTone: 'medium',
  hairColor: 'brown',
  voiceGender: 'female',
  voiceRate: 1,
  voicePitch: 1,
  responseLanguage: 'en',
  style: 'balanced',
  accent: 'coral',
  fontScale: 1,
};

/** HSL triplets applied to --primary/--ring/--chart-1. */
export const ACCENT_PRESETS: Record<AccentKey, { label: string; hsl: string; swatch: string }> = {
  coral: { label: 'Coral pen', hsl: '13 80% 57%', swatch: '#e85d3d' },
  indigo: { label: 'Indigo', hsl: '243 75% 59%', swatch: '#4f46e5' },
  sky: { label: 'Sky', hsl: '199 89% 48%', swatch: '#0ea5e9' },
  violet: { label: 'Violet', hsl: '262 83% 58%', swatch: '#8b5cf6' },
  emerald: { label: 'Emerald', hsl: '160 84% 39%', swatch: '#10b981' },
  rose: { label: 'Rose', hsl: '340 82% 52%', swatch: '#f43f5e' },
  amber: { label: 'Amber', hsl: '32 95% 50%', swatch: '#f59e0b' },
};

const PREFS_PREFIX = 'exammind.ai-prefs.v1:';
const APPEARANCE_KEY = 'exammind.appearance.v1';

function storageKey(userId: string | null | undefined): string {
  return `${PREFS_PREFIX}${userId ?? 'guest'}`;
}

export function loadAiPreferences(userId: string | null | undefined): AiPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_AI_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ...DEFAULT_AI_PREFERENCES };
    return { ...DEFAULT_AI_PREFERENCES, ...(JSON.parse(raw) as Partial<AiPreferences>) };
  } catch {
    return { ...DEFAULT_AI_PREFERENCES };
  }
}

export function saveAiPreferences(userId: string | null | undefined, prefs: AiPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(prefs));
    window.localStorage.setItem(`${storageKey(userId)}:ts`, String(Date.now()));
  } catch {
    // Storage blocked/full — preferences still apply for this visit.
  }
  try {
    window.localStorage.setItem(
      APPEARANCE_KEY,
      JSON.stringify({ accent: prefs.accent, fontScale: prefs.fontScale })
    );
  } catch {
    // Ignore.
  }
}

/** Apply accent + font scale to the document root. Safe to call anywhere. */
export function applyAppearance(prefs: Pick<AiPreferences, 'accent' | 'fontScale'>): void {
  if (typeof document === 'undefined') return;
  const preset = ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS.coral;
  const root = document.documentElement;
  root.style.setProperty('--primary', preset.hsl);
  root.style.setProperty('--primary-foreground', '0 0% 100%');
  root.style.setProperty('--ring', preset.hsl);
  root.style.setProperty('--chart-1', preset.hsl);
  // --accent stays the theme's soft tint; overriding it made ghost/dropdown
  // hover states flash the solid primary colour.
  root.style.fontSize = prefs.fontScale === 1 ? '' : `${Math.round(16 * prefs.fontScale)}px`;
}

export function loadAppearance(): Pick<AiPreferences, 'accent' | 'fontScale'> {
  if (typeof window === 'undefined') return { accent: 'coral', fontScale: 1 };
  try {
    const raw = window.localStorage.getItem(APPEARANCE_KEY);
    if (!raw) return { accent: 'coral', fontScale: 1 };
    const parsed = JSON.parse(raw) as Partial<Pick<AiPreferences, 'accent' | 'fontScale'>>;
    return {
      accent: parsed.accent && parsed.accent in ACCENT_PRESETS ? parsed.accent : 'coral',
      fontScale: parsed.fontScale === 0.9 || parsed.fontScale === 1.125 ? parsed.fontScale : 1,
    };
  } catch {
    return { accent: 'coral', fontScale: 1 };
  }
}

/** Best-effort cloud sync: silently does nothing until the table exists. */
export function syncAiPreferencesToCloud(userId: string, prefs: AiPreferences): void {
  void supabase
    .from('user_preferences')
    .upsert(
      { user_id: userId, prefs, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    )
    .then(() => undefined, () => undefined);
}

/** Pull newer cloud preferences (if the table exists and is newer locally). */
async function pullCloudPreferences(userId: string): Promise<AiPreferences | null> {
  try {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('prefs, updated_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return null;
    const cloudTs = new Date(data.updated_at as string).getTime();
    const localTs = Number(window.localStorage.getItem(`${storageKey(userId)}:ts`) ?? 0);
    if (cloudTs <= localTs) return null;
    return { ...DEFAULT_AI_PREFERENCES, ...(data.prefs as Partial<AiPreferences>) };
  } catch {
    return null;
  }
}

/**
 * Loads the signed-in user's preferences (guest key before/without a user)
 * and persists every change immediately. Appearance changes apply live.
 */
export function useAiPreferences(userId: string | null | undefined) {
  const [prefs, setPrefs] = useState<AiPreferences>({ ...DEFAULT_AI_PREFERENCES });

  useEffect(() => {
    const loaded = loadAiPreferences(userId);
    setPrefs(loaded);
    applyAppearance(loaded);
    if (userId) {
      void pullCloudPreferences(userId).then((cloud) => {
        if (cloud) {
          saveAiPreferences(userId, cloud);
          setPrefs(cloud);
          applyAppearance(cloud);
        }
      });
    }
  }, [userId]);

  const update = useCallback(
    (patch: Partial<AiPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        saveAiPreferences(userId, next);
        applyAppearance(next);
        if (userId) syncAiPreferencesToCloud(userId, next);
        return next;
      });
    },
    [userId]
  );

  return { prefs, update };
}
