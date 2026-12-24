'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Mic, Square, Sparkles, Radio } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { TutorFace, type TutorMood } from '@/components/TutorFace';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/components/AuthProvider';
import { SUPPORTED_LOCALES, useLocale, type AppLocale } from '@/lib/i18n';
import { useAiPreferences } from '@/lib/ai-preferences';
import { speakWithPrefs } from '@/lib/voice';
import { useWhisperVoice } from '@/lib/use-whisper-voice';
import { getDocuments } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { PdfDocument } from '@/lib/types';

interface VivaQ {
  question: string;
  keyPoints: string[];
}

export default function TutorPage() {
  const { user, loading } = useAuth();
  const { t, locale, setLocale } = useLocale();
  const { prefs } = useAiPreferences(user?.id);
  const [mood, setMood] = useState<TutorMood>('idle');
  const [docs, setDocs] = useState<PdfDocument[]>([]);
  const [docId, setDocId] = useState<string>('');
  const [viva, setViva] = useState<VivaQ | null>(null);
  const [transcript, setTranscript] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getDocuments().then((list) => {
      const done = list.filter((d) => d.status === 'COMPLETED');
      setDocs(done);
      if (done[0]) setDocId(done[0].id);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = useCallback(
    (text: string) => {
      speakWithPrefs(text, {
        language: prefs.responseLanguage,
        voiceGender: prefs.voiceGender,
        rate: prefs.voiceRate,
        pitch: prefs.voicePitch,
        onStart: () => setMood('talk'),
        onEnd: () => setMood('smile'),
      });
    },
    [prefs]
  );

  const askViva = async () => {
    if (!docId) return;
    setBusy(true);
    setMood('think');
    setFeedback('');
    setTranscript('');
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session?.access_token}`,
        },
        body: JSON.stringify({ kind: 'viva', documentIds: [docId], language: prefs.responseLanguage }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error);
      setViva(payload);
      setMood('talk');
      speak(payload.question);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not start viva');
      setMood('idle');
    } finally {
      setBusy(false);
    }
  };

  const submitAnswer = useCallback(
    async (answer: string) => {
      if (!viva || !answer.trim()) return;
      setBusy(true);
      setMood('think');
      try {
        const { data } = await supabase.auth.getSession();
        const res = await fetch('/api/viva', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.session?.access_token}`,
          },
          body: JSON.stringify({
            question: viva.question,
            keyPoints: viva.keyPoints,
            transcript: answer,
          }),
        });
        const payload = await res.json();
        if (!res.ok) throw new Error(payload.error);
        setFeedback(`Score ${payload.score}/10\n\n${payload.feedback}`);
        setMood(payload.smile ? 'smile' : 'idle');
        speak(payload.feedback);
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Could not score answer');
        setMood('idle');
      } finally {
        setBusy(false);
      }
    },
    [viva, speak]
  );

  const {
    listening,
    transcribing,
    start: startRecording,
    stop: stopRecording,
  } = useWhisperVoice({
    locale: prefs.responseLanguage,
    onTranscript: (text) => {
      setTranscript(text);
      void submitAnswer(text);
    },
    onError: (message) => {
      setFeedback(message);
      setMood('idle');
    },
    onStart: () => setMood('listen'),
    onStop: () => setMood('think'),
  });

  const startListen = useCallback(() => {
    setFeedback('');
    setTranscript('');
    setMood('think');
    void startRecording();
  }, [startRecording]);

  const stopListen = useCallback(() => {
    stopRecording();
  }, [stopRecording]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">{t.tutor}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t.viva}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/tutor/broadcast">
              <Button variant="outline" size="sm" className="gap-1.5">
                <Radio className="h-4 w-4" />
                Broadcast
              </Button>
            </Link>
            <select
              aria-label="App language"
              value={locale}
              onChange={(e) => void setLocale(e.target.value as AppLocale)}
              className="rounded-md border bg-background px-2 py-1.5 text-sm"
            >
              {SUPPORTED_LOCALES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Card>
          <CardContent className="p-8">
            <TutorFace
              mood={mood}
              gender={prefs.avatarGender}
              skinTone={prefs.skinTone}
              hairColor={prefs.hairColor}
            />
            <p className="mt-1 text-center text-sm font-medium text-muted-foreground">
              {prefs.tutorName}
            </p>
            <div className="mt-6 space-y-3">
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
              >
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.filename}
                  </option>
                ))}
              </select>
              <Button className="w-full gap-2" onClick={askViva} disabled={busy || !docId}>
                <Sparkles className="h-4 w-4" />
                Ask a viva question
              </Button>
              {viva && <p className="text-lg font-semibold">{viva.question}</p>}
              <div className="flex gap-2">
                <Button
                  variant={listening ? 'default' : 'outline'}
                  className="flex-1 gap-2"
                  onClick={startListen}
                  disabled={busy || listening || transcribing || !viva}
                >
                  {transcribing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                  {transcribing ? 'Transcribing…' : listening ? 'Listening…' : t.speak}
                </Button>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={stopListen}
                  disabled={!listening}
                >
                  <Square className="h-4 w-4" />
                  Stop
                </Button>
              </div>
              {transcript && <p className="text-sm text-muted-foreground">{transcript}</p>}
              {feedback && <p className="whitespace-pre-wrap text-sm">{feedback}</p>}
            </div>
          </CardContent>
        </Card>
      </div>
      <Footer />
    </div>
  );
}

