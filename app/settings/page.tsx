'use client';

import { useRouter } from 'next/navigation';
import {
  Bot,
  Check,
  Download,
  Languages,
  Loader2,
  Palette,
  Play,
  SlidersHorizontal,
  Type,
  Upload,
  Volume2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { TutorFace, type TutorMood } from '@/components/TutorFace';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { SUPPORTED_LOCALES, useLocale, type AppLocale } from '@/lib/i18n';
import {
  ACCENT_PRESETS,
  useAiPreferences,
  type AccentKey,
  type AiStyle,
  type AvatarGender,
  type HairColorKey,
  type SkinToneKey,
  type VoiceGender,
} from '@/lib/ai-preferences';
import { speakWithPrefs } from '@/lib/voice';

const STYLE_OPTIONS: { value: AiStyle; label: string; hint: string }[] = [
  { value: 'balanced', label: 'Balanced', hint: 'Clear, neutral, exam-ready' },
  { value: 'friendly', label: 'Friendly', hint: 'Warm and encouraging' },
  { value: 'exam-coach', label: 'Exam Coach', hint: 'Concise, marks-focused, tip-driven' },
  { value: 'strict', label: 'Strict Teacher', hint: 'Formal and precise, no fluff' },
  { value: 'chill', label: 'Chill Friend', hint: 'Relaxed, simple words' },
];

const SKIN_OPTIONS: { value: SkinToneKey; label: string; swatch: string }[] = [
  { value: 'fair', label: 'Fair', swatch: '#f7dcbc' },
  { value: 'medium', label: 'Medium', swatch: '#f2c894' },
  { value: 'warm', label: 'Warm', swatch: '#dda96d' },
  { value: 'deep', label: 'Deep', swatch: '#a96f42' },
];

const HAIR_OPTIONS: { value: HairColorKey; label: string; swatch: string }[] = [
  { value: 'black', label: 'Black', swatch: '#241a12' },
  { value: 'brown', label: 'Brown', swatch: '#4a3220' },
  { value: 'auburn', label: 'Auburn', swatch: '#8a4526' },
  { value: 'blonde', label: 'Blonde', swatch: '#c9a24b' },
  { value: 'silver', label: 'Silver', swatch: '#9aa0a6' },
];

const SAMPLE_PHRASES: Record<AppLocale, string> = {
  en: 'Hello! I am your ExamMind tutor. Ask me anything from your notes.',
  hi: 'नमस्ते! मैं आपका ExamMind ट्यूटर हूँ। अपने नोट्स से कुछ भी पूछिए।',
  bn: 'হ্যালো! আমি আপনার ExamMind টিউটর। আপনার নোট থেকে যেকোনো কিছু জিজ্ঞেস করুন।',
  ta: 'வணக்கம்! நான் உங்கள் ExamMind பயிற்றுனர். உங்கள் குறிப்புகளிலிருந்து எதையும் கேளுங்கள்.',
  te: 'హలో! నేను మీ ExamMind బోధకుడిని. మీ నోట్స్ నుండి ఏదైనా అడగండి.',
  es: '¡Hola! Soy tu tutor de ExamMind. Pregúntame lo que quieras de tus apuntes.',
  fr: 'Bonjour ! Je suis votre tuteur ExamMind. Posez-moi vos questions depuis vos notes.',
  mr: 'नमस्कार! मी तुमचा ExamMind शिक्षक आहे. तुमच्या नोट्समधून काहीही विचारा.',
  ml: 'ഹലോ! ഞാൻ നിങ്ങളുടെ ExamMind അധ്യാപകനാണ്. നിങ്ങളുടെ കുറിപ്പുകളിൽ നിന്ന് എന്തും ചോദിക്കൂ.',
  gu: 'નમસ્તે! હું તમારો ExamMind શિક્ષક છું. તમારી નોટ્સમાંથી કંઈ પણ પૂછો.',
  pa: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ ਤੁਹਾਡਾ ExamMind ਅਧਿਆਪਕ ਹਾਂ। ਆਪਣੇ ਨੋਟਸ ਵਿੱਚੋਂ ਕੁਝ ਵੀ ਪੁੱਛੋ।',
};

export default function SettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { locale, setLocale } = useLocale();
  const { prefs, update } = useAiPreferences(user?.id);

  if (!authLoading && !user) {
    queueMicrotask(() => router.push('/signin'));
  }

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const previewMood: TutorMood = 'smile';

  const exportSettings = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(prefs, null, 2)], { type: 'application/json' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'exammind-customisation.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const importSettings = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<typeof prefs>;
        const next = { ...prefs };
        if (typeof parsed.tutorName === 'string') next.tutorName = parsed.tutorName.slice(0, 32);
        if (parsed.avatarGender === 'female' || parsed.avatarGender === 'male') next.avatarGender = parsed.avatarGender;
        if (parsed.voiceGender === 'female' || parsed.voiceGender === 'male' || parsed.voiceGender === 'system') next.voiceGender = parsed.voiceGender;
        if (typeof parsed.voiceRate === 'number') next.voiceRate = Math.min(1.4, Math.max(0.7, parsed.voiceRate));
        if (typeof parsed.voicePitch === 'number') next.voicePitch = Math.min(1.4, Math.max(0.7, parsed.voicePitch));
        if (parsed.accent && parsed.accent in ACCENT_PRESETS) next.accent = parsed.accent;
        if (parsed.fontScale === 0.9 || parsed.fontScale === 1 || parsed.fontScale === 1.125) next.fontScale = parsed.fontScale;
        update(next);
      } catch {
        // Invalid file: ignore without changing current settings.
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center gap-2">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <SlidersHorizontal className="h-8 w-8 text-primary" />
            Customise ExamMind
          </h1>
          <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
            Saved for your account on this device
          </Badge>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            {/* AI tutor identity */}
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Bot className="h-5 w-5 text-primary" /> Your AI tutor
                </h2>
                <div className="space-y-1.5">
                  <Label htmlFor="tutor-name">Tutor name</Label>
                  <Input
                    id="tutor-name"
                    value={prefs.tutorName}
                    maxLength={32}
                    onChange={(e) => update({ tutorName: e.target.value })}
                    placeholder="ExamMind Tutor"
                  />
                  <p className="text-xs text-muted-foreground">
                    The AI introduces itself with this name and answer style in Ask AI and Learn.
                  </p>
                </div>

                <div>
                  <p className="mb-2 text-sm font-medium">Avatar</p>
                  <div className="flex gap-2">
                    {(['female', 'male'] as AvatarGender[]).map((g) => (
                      <Button
                        key={g}
                        type="button"
                        variant={prefs.avatarGender === g ? 'default' : 'outline'}
                        className="gap-1.5 capitalize"
                        onClick={() => update({ avatarGender: g, voiceGender: g })}
                      >
                        {prefs.avatarGender === g && <Check className="h-3.5 w-3.5" />}
                        {g}
                      </Button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    The AI voice follows the avatar — pick a different voice below if you want to.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 text-sm font-medium">Skin tone</p>
                    <div className="flex gap-2">
                      {SKIN_OPTIONS.map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          title={s.label}
                          aria-label={`Skin tone ${s.label}`}
                          onClick={() => update({ skinTone: s.value })}
                          className={cn(
                            'flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform hover:scale-110',
                            prefs.skinTone === s.value ? 'border-primary' : 'border-transparent'
                          )}
                          style={{ background: s.swatch }}
                        >
                          {prefs.skinTone === s.value && <Check className="h-4 w-4 text-neutral-800" />}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium">Hair colour</p>
                    <div className="flex gap-2">
                      {HAIR_OPTIONS.map((h) => (
                        <button
                          key={h.value}
                          type="button"
                          title={h.label}
                          aria-label={`Hair colour ${h.label}`}
                          onClick={() => update({ hairColor: h.value })}
                          className={cn(
                            'flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform hover:scale-110',
                            prefs.hairColor === h.value ? 'border-primary' : 'border-transparent'
                          )}
                          style={{ background: h.swatch }}
                        >
                          {prefs.hairColor === h.value && <Check className="h-4 w-4 text-white" />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-medium">Personality</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {STYLE_OPTIONS.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => update({ style: s.value })}
                        className={cn(
                          'rounded-lg border p-3 text-left transition-colors',
                          prefs.style === s.value
                            ? 'border-primary bg-primary/5'
                            : 'border-border hover:border-primary/40'
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          {prefs.style === s.value && <Check className="h-3.5 w-3.5 text-primary" />}
                          {s.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{s.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Voice */}
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Volume2 className="h-5 w-5 text-primary" /> AI voice
                </h2>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="voice-gender">Voice</Label>
                    <select
                      id="voice-gender"
                      value={prefs.voiceGender}
                      onChange={(e) => update({ voiceGender: e.target.value as VoiceGender })}
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    >
                      <option value="female">Female voice</option>
                      <option value="male">Male voice</option>
                      <option value="system">System default</option>
                    </select>
                    <p className="text-[11px] text-muted-foreground">
                      Picks the closest male/female voice your device offers for the language, and adjusts pitch when none matches.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="voice-rate">Speed: {prefs.voiceRate.toFixed(1)}×</Label>
                    <input
                      id="voice-rate"
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.1}
                      value={prefs.voiceRate}
                      onChange={(e) => update({ voiceRate: Number(e.target.value) })}
                      className="w-full accent-primary"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="voice-pitch">Pitch: {prefs.voicePitch.toFixed(1)}</Label>
                    <input
                      id="voice-pitch"
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.1}
                      value={prefs.voicePitch}
                      onChange={(e) => update({ voicePitch: Number(e.target.value) })}
                      className="w-full accent-primary"
                    />
                  </div>
                </div>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() =>
                    speakWithPrefs(SAMPLE_PHRASES[prefs.responseLanguage], {
                      language: prefs.responseLanguage,
                      voiceGender: prefs.voiceGender,
                      rate: prefs.voiceRate,
                      pitch: prefs.voicePitch,
                    })
                  }
                >
                  <Play className="h-4 w-4" /> Hear the voice
                </Button>
              </CardContent>
            </Card>

            {/* Languages */}
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Languages className="h-5 w-5 text-primary" /> Languages
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ui-lang">App language (interface)</Label>
                    <select
                      id="ui-lang"
                      value={locale}
                      onChange={(e) => void setLocale(e.target.value as AppLocale)}
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    >
                      {SUPPORTED_LOCALES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.nativeLabel} — {l.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ai-lang">AI response language</Label>
                    <select
                      id="ai-lang"
                      value={prefs.responseLanguage}
                      onChange={(e) => update({ responseLanguage: e.target.value as AppLocale })}
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    >
                      {SUPPORTED_LOCALES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.nativeLabel} — {l.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-muted-foreground">
                      Ask AI, Learn answers and the tutor speak in this language, whatever the PDF language is.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Appearance */}
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Palette className="h-5 w-5 text-primary" /> App appearance
                </h2>
                <div>
                  <p className="mb-2 text-sm font-medium">Accent colour</p>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(ACCENT_PRESETS) as AccentKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => update({ accent: key })}
                        className={cn(
                          'flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors',
                          prefs.accent === key ? 'border-primary bg-primary/10 font-medium' : 'border-border hover:bg-muted'
                        )}
                      >
                        <span
                          className="h-4 w-4 rounded-full"
                          style={{ background: ACCENT_PRESETS[key].swatch }}
                        />
                        {ACCENT_PRESETS[key].label}
                        {prefs.accent === key && <Check className="h-3.5 w-3.5" />}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="font-scale" className="flex items-center gap-1.5">
                    <Type className="h-4 w-4" /> Text size
                  </Label>
                  <select
                    id="font-scale"
                    value={String(prefs.fontScale)}
                    onChange={(e) => update({ fontScale: Number(e.target.value) })}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm sm:w-64"
                  >
                    <option value="0.9">Compact (90%)</option>
                    <option value="1">Normal (100%)</option>
                    <option value="1.125">Large (112%)</option>
                  </select>
                </div>
                <p className="text-xs text-muted-foreground">
                  Tip: use the moon/sun button in the navbar for dark mode — it combines with any accent.
                </p>
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={exportSettings}>
                    <Download className="h-3.5 w-3.5" /> Export settings
                  </Button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted">
                    <Upload className="h-3.5 w-3.5" /> Import settings
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => importSettings(e.target.files?.[0])}
                    />
                  </label>
                  <p className="w-full text-[11px] text-muted-foreground">
                    Move your customisation to another browser/device by exporting here and importing there.
                    Signed-in settings also sync to your account once the preferences table is applied.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Live preview */}
          <div className="h-fit lg:sticky lg:top-24">
            <Card>
              <CardContent className="p-5">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Preview — {prefs.tutorName || 'ExamMind Tutor'}
                </p>
                <TutorFace
                  mood={previewMood}
                  gender={prefs.avatarGender}
                  skinTone={prefs.skinTone}
                  hairColor={prefs.hairColor}
                />
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  {prefs.avatarGender === 'female' ? 'Female' : 'Male'} avatar ·{' '}
                  {prefs.voiceGender === 'system' ? 'system' : prefs.voiceGender} voice ·{' '}
                  {STYLE_OPTIONS.find((s) => s.value === prefs.style)?.label} style ·{' '}
                  {SUPPORTED_LOCALES.find((l) => l.code === prefs.responseLanguage)?.label} replies
                </p>
                <Button
                  variant="outline"
                  className="mt-4 w-full gap-2"
                  onClick={() =>
                    speakWithPrefs(SAMPLE_PHRASES[prefs.responseLanguage], {
                      language: prefs.responseLanguage,
                      voiceGender: prefs.voiceGender,
                      rate: prefs.voiceRate,
                      pitch: prefs.voicePitch,
                    })
                  }
                >
                  <Play className="h-4 w-4" /> Test voice
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
