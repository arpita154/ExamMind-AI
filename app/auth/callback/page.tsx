'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { PixelSticker } from '@/components/PixelSticker';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const OAUTH_NEXT_KEY = 'exammind.oauth.next';

function safeNextPath(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  if (/[\u0000-\u001f]/.test(value)) return null;
  return value;
}

function readStoredNext(): string | null {
  try {
    return safeNextPath(window.sessionStorage.getItem(OAUTH_NEXT_KEY));
  } catch {
    return null;
  }
}

function clearStoredNext() {
  try {
    window.sessionStorage.removeItem(OAUTH_NEXT_KEY);
  } catch {
    // Storage can be unavailable in private mode.
  }
}

function readHashError(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  return params.get('error_description') || params.get('error_code') || params.get('error');
}

function CallbackShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="absolute inset-0 -z-10">
        <div className="absolute left-1/4 top-0 h-[400px] w-[400px] rounded-full bg-primary/10 blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 h-[300px] w-[300px] rounded-full bg-accent/40 blur-[100px]" />
      </div>
      <div className="w-full max-w-md">
        <Link href="/" className="mb-4 flex items-center justify-center gap-2.5">
          <ExamMindLogo size="md" withTagline />
        </Link>
        <ExamStationeryRow className="mb-5" />
        <Card className="paper-card tape-top">
          <CardContent className="p-6">{children}</CardContent>
        </Card>
      </div>
    </div>
  );
}

function GoogleCallbackInner() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const urlError = params.get('error_description') || params.get('error_code') || params.get('error');
  const queryNext = safeNextPath(params.get('next'));
  const [hashError, setHashError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const failureReason = urlError || hashError;

  useEffect(() => {
    setHashError(readHashError());
  }, []);

  useEffect(() => {
    if (failureReason) {
      setFailure(failureReason);
      return;
    }
    if (loading) return;

    if (!user) {
      // The Supabase client may still be exchanging the OAuth code for a
      // session; give it a moment before declaring the sign-in failed.
      const timer = setTimeout(() => {
        setFailure("We couldn't complete sign-in with Google. Please try again.");
      }, 3500);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    (async () => {
      let target = queryNext ?? readStoredNext();
      if (!target) {
        const { data, error } = await supabase
          .from('user_exam_selection')
          .select('exam_profile_id')
          .maybeSingle();

        if (!error && data?.exam_profile_id) {
          target = '/dashboard';
        } else if (error) {
          // Older deployments may not have user_exam_selection yet; fall back
          // to checking whether the learner already has an exam profile.
          const { data: profile } = await supabase
            .from('exam_profiles')
            .select('id')
            .limit(1)
            .maybeSingle();
          target = profile ? '/dashboard' : '/exam-profile';
        } else {
          // Brand-new Google users have no exam profile yet — take them straight
          // to pick one instead of dropping them on an empty dashboard.
          target = '/exam-profile';
        }
      }
      clearStoredNext();
      if (!cancelled) router.replace(target);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, loading, failureReason, queryNext, router]);

  if (failure) {
    return (
      <CallbackShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-destructive/30 bg-destructive/10">
            <AlertCircle className="h-6 w-6 text-destructive" />
          </div>
          <h1 className="mt-4 font-display text-2xl tracking-tight">Google sign-in didn&apos;t finish</h1>
          <p className="mt-1.5 font-hand text-lg leading-none text-primary">let&apos;s try that again.</p>
          <p className="mt-3 text-sm text-muted-foreground">{failure}</p>
          <Link href="/signin" className="mt-6 inline-block">
            <Button className="gap-1.5">Back to sign in</Button>
          </Link>
        </div>
      </CallbackShell>
    );
  }

  return (
    <CallbackShell>
      <div className="flex flex-col items-center py-4 text-center">
        <div className="flex h-14 w-14 rotate-[-3deg] items-center justify-center rounded-2xl border-2 border-foreground/70 bg-accent/60 shadow-[3px_3px_0_0_hsl(var(--foreground)/0.75)]">
          <PixelSticker art="folder" size={34} />
        </div>
        <Loader2 className="mt-5 h-6 w-6 animate-spin text-primary" />
        <h1 className="mt-3 font-display text-2xl tracking-tight">Finishing Google sign-in…</h1>
        <p className="mt-1.5 font-hand text-lg leading-none text-primary">almost at your desk.</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Setting up your ExamMind session. You&apos;ll be taken to your dashboard in a moment.
        </p>
      </div>
    </CallbackShell>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <CallbackShell>
          <div className="flex flex-col items-center py-4 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
            <h1 className="mt-4 font-display text-xl tracking-tight">Finishing Google sign-in…</h1>
          </div>
        </CallbackShell>
      }
    >
      <GoogleCallbackInner />
    </Suspense>
  );
}
