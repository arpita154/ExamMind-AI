import type { AiPreferences } from './ai-preferences';

const FEMALE_HINTS =
  /female|zira|samantha|aria|jenny|emma|priya|heera|kalpana|swara|veena|lekha|kajal|isha|aditi|shruti|hazel|eva|katja|amelie|paulina|karen|moira|tessa|fiona|susan|allison|ava|serena|linda|mary|salli|joanna|amy|emily|olivia|sophie|chloe|nicky/i;
const MALE_HINTS =
  /male|david|daniel|ravi|arjun|hemant|madhur|george|guy|christopher|roger|eric|ryan|prabhat|mohnish|william|thomas|alex|fred|james|mark|matthew|brian|rishi|oliver|arthur|nathan|liam|noah|ethan|tom/i;

export function speechTagForLocale(locale: string): string {
  switch (locale) {
    case 'hi':
      return 'hi-IN';
    case 'bn':
      return 'bn-IN';
    case 'ta':
      return 'ta-IN';
    case 'te':
      return 'te-IN';
    case 'es':
      return 'es-ES';
    case 'fr':
      return 'fr-FR';
    case 'mr':
      return 'mr-IN';
    case 'ml':
      return 'ml-IN';
    case 'gu':
      return 'gu-IN';
    case 'pa':
      return 'pa-IN';
    default:
      return 'en-IN';
  }
}

/** True when a system voice name reads as the requested gender. */
export function voiceMatchesGender(name: string, gender: AiPreferences['voiceGender']): boolean {
  if (gender === 'system') return true;
  return (gender === 'female' ? FEMALE_HINTS : MALE_HINTS).test(name);
}

/**
 * Choose the closest voice for a language + gender. Language always wins over
 * gender so Hindi text is never read by an English voice; if that language has
 * no gendered voice, the caller can nudge pitch to keep the tutor's gender
 * audible.
 */
export function pickVoice(langTag: string, gender: AiPreferences['voiceGender']): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  const lang = langTag.slice(0, 2).toLowerCase();
  const byLang = voices.filter((v) => v.lang?.toLowerCase().startsWith(lang));
  const pool = byLang.length > 0 ? byLang : voices;
  if (gender === 'system') return pool[0] ?? null;
  const hints = gender === 'female' ? FEMALE_HINTS : MALE_HINTS;
  return pool.find((v) => hints.test(v.name)) ?? pool[0] ?? null;
}

export interface SpeakOptions {
  language: string;
  voiceGender: AiPreferences['voiceGender'];
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

function clampPitch(value: number): number {
  return Math.min(2, Math.max(0.5, value));
}

/**
 * Speak text with the user's chosen AI voice (gender, rate, pitch, language).
 *
 * The tutor avatar and the voice are one identity: when the device has no
 * gendered voice for the chosen language, the pitch is biased toward the
 * selected gender so switching the avatar male→female (and back) is audible.
 */
export function speakWithPrefs(text: string, options: SpeakOptions): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.();
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = speechTagForLocale(options.language);
  utterance.rate = options.rate ?? 1;

  const voice = pickVoice(utterance.lang, options.voiceGender);
  if (voice) utterance.voice = voice;

  let pitch = options.pitch ?? 1;
  if (options.voiceGender !== 'system' && (!voice || !voiceMatchesGender(voice.name, options.voiceGender))) {
    pitch *= options.voiceGender === 'female' ? 1.22 : 0.78;
  }
  utterance.pitch = clampPitch(pitch);

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = () => options.onError?.();
  synth.speak(utterance);
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
