'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Lock,
  Loader2,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/PasswordInput';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';

const MIN_PASSWORD_LENGTH = 8;

type PageState = 'checking' | 'ready' | 'invalid' | 'done';

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { updatePassword, user } = useAuth();
  const [state, setState] = useState<PageState>('checking');
  const [reason, setReason] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && active) {
        setState('ready');
      }
    });

    const hash = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hash);
    const hashError = hashParams.get('error_description');
    const code = params.get('code');

    (async () => {
      // Supabase reports an invalid/expired link in the hash itself.
      if (hashError) {
        if (!active) return;
        setReason(hashError.replace(/\+/g, ' '));
        setState('invalid');
        return;
      }

      // PKCE links carry a code instead of a hash token.
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError && active) {
          setReason(exchangeError.message);
          setState('invalid');
          return;
        }
      }

      const { data } = await supabase.auth.getSession();
      if (!active) return;
      // A signed-in user may also open this page to change their password.
      setState(data.session ? 'ready' : 'invalid');
    })();

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [params]);

  // Drop recovery tokens from the address bar once they have been consumed.
  useEffect(() => {
    if (state !== 'ready' && state !== 'done') return;
    if (!window.location.hash && !window.location.search) return;
    window.history.replaceState(null, '', '/reset-password');
  }, [state]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }

    setLoading(true);
    const result = await updatePassword(password);
    setLoading(false);

    if (result.error) {
      setError(
        /rate|too many|limit/i.test(result.error)
          ? 'Too many attempts. Wait a few minutes and try again.'
          : result.error
      );
      return;
    }

    setPassword('');
    setConfirm('');
    setState('done');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="absolute inset-0 -z-10">
        <div className="absolute left-1/4 top-0 h-[400px] w-[400px] rounded-full bg-primary/10 blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 h-[300px] w-[300px] rounded-full bg-accent/40 blur-[100px]" />
      </div>

      <div className="w-full max-w-md">
        <Link href="/" className="mb-4 flex items-center justify-center">
          <ExamMindLogo size="md" withTagline />
        </Link>
        <ExamStationeryRow className="mb-5" />

        <Card className="paper-card tape-top">
          <CardContent className="p-6">
            {state === 'checking' && (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="mt-3 text-sm text-muted-foreground">Checking your reset link...</p>
              </div>
            )}

            {state === 'invalid' && (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-warning/30 bg-warning/15">
                  <AlertCircle className="h-5 w-5 text-warning" />
                </div>
                <h1 className="mt-4 font-display text-2xl tracking-tight">This link can&apos;t be used</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  The reset link is invalid, already used, or has expired. Reset links are valid for
                  one hour.
                </p>
                {reason && (
                  <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    {reason}
                  </p>
                )}
                <div className="mt-5 space-y-2">
                  <Link href="/forgot-password">
                    <Button className="w-full gap-2">
                      Request a new link
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link
                    href="/signin"
                    className="flex items-center justify-center text-sm font-medium text-primary hover:underline"
                  >
                    Back to sign in
                  </Link>
                </div>
              </>
            )}

            {state === 'ready' && (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-primary/25 bg-primary/10">
                  <KeyRound className="h-5 w-5 text-primary" />
                </div>
                <h1 className="mt-4 font-display text-2xl tracking-tight">Set a new password</h1>
                <p className="mt-1 font-hand text-lg leading-none text-primary">a fresh key for your desk.</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  {user?.email ? (
                    <>
                      Choose a new password for{' '}
                      <span className="font-medium text-foreground">{user.email}</span>.
                    </>
                  ) : (
                    'Choose a new password for your account.'
                  )}
                </p>

                {error && (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="password">New password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <PasswordInput
                        id="password"
                        placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={MIN_PASSWORD_LENGTH}
                        className="pl-10"
                        autoComplete="new-password"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword">Confirm new password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <PasswordInput
                        id="confirmPassword"
                        placeholder="Re-enter your new password"
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                        required
                        minLength={MIN_PASSWORD_LENGTH}
                        className="pl-10"
                        autoComplete="new-password"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="w-full gap-2" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving password...
                      </>
                    ) : (
                      <>
                        Save new password
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </form>
              </>
            )}

            {state === 'done' && (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-success/30 bg-success/15">
                  <CheckCircle2 className="h-5 w-5 text-success" />
                </div>
                <h1 className="mt-4 font-display text-2xl tracking-tight">Password updated</h1>
                <p className="mt-1 font-hand text-lg leading-none text-success">all set — come on in.</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  You can now use your new password to sign in on any device.
                </p>
                <Button className="mt-5 w-full gap-2" onClick={() => router.push('/dashboard')}>
                  Go to dashboard
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Link
                  href="/signin"
                  className="mt-3 flex items-center justify-center text-sm font-medium text-primary hover:underline"
                >
                  Back to sign in
                </Link>
              </>
            )}
          </CardContent>
        </Card>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          Reset links are single use and expire after one hour.
        </p>
      </div>
    </div>
  );
}
