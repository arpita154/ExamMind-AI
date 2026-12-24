'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Link from 'next/link';
import { Mail, Lock, Loader2, ArrowRight, AlertCircle } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { StickyNote } from '@/components/StickyNote';
import { HoneypotField } from '@/components/HoneypotField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/PasswordInput';
import { GoogleAuthButton } from '@/components/GoogleAuthButton';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { isCanaryEmail, reportTrap } from '@/lib/security/client';

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}

function SignInForm() {
  const { signIn, user, loading: authLoading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const banned = params.get('reason');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    banned === 'banned' || banned === 'disabled'
      ? 'This account is disabled. Contact an administrator.'
      : null
  );
  const [loading, setLoading] = useState(false);
  // Honeypot state: bots fill the off-screen "website" field; humans never see it.
  const [website, setWebsite] = useState('');
  const openedAt = useRef(Date.now());

  // Auto-login: a returning learner with a persisted Supabase session skips
  // the sign-in form and lands straight on their dashboard.
  useEffect(() => {
    if (!authLoading && user) router.replace('/dashboard');
  }, [authLoading, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Bot traps: report and stop before touching Supabase Auth. The visitor
    // gets the same generic message as a failed sign-in, with no hint of the trap.
    if (website.trim() || isCanaryEmail(email)) {
      reportTrap({
        form: 'signin',
        kind: website.trim() ? 'honeypot' : 'canary',
        field: website.trim() ? 'website' : 'email',
        elapsedMs: Date.now() - openedAt.current,
      });
      setError('Could not sign in. Check your email and password and try again.');
      return;
    }

    setLoading(true);
    const { error: err } = await signIn(email, password);
    setLoading(false);
    if (err) {
      setError(err);
    } else {
      router.push('/dashboard');
    }
  };

  if (authLoading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="absolute inset-0 -z-10">
        <div className="absolute left-1/4 top-0 h-[400px] w-[400px] rounded-full bg-primary/10 blur-[120px]" />
        <div className="absolute right-1/4 bottom-0 h-[300px] w-[300px] rounded-full bg-chart-2/8 blur-[100px]" />
      </div>

      <div className="relative w-full max-w-md">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-10 z-10 hidden w-36 lg:block">
          <StickyNote tone="yellow" tilt="right-lg" lift={false} pin className="px-3 pb-5 pt-5 text-center">
            <p className="font-hand text-lg leading-tight">one page at a time.</p>
            <p className="sticky-muted mt-1 text-[11px] leading-tight">pick up where you left off</p>
          </StickyNote>
        </div>
        <Link href="/" className="mb-4 flex items-center justify-center">
          <ExamMindLogo size="md" withTagline />
        </Link>
        <ExamStationeryRow className="mb-5" />

        <Card className="paper-card tape-top">
          <CardContent className="p-6">
            <h1 className="font-display text-2xl tracking-tight">Welcome back.</h1>
            <p className="mt-1 font-hand text-lg leading-none text-primary">your notes missed you.</p>
            <p className="mt-2 text-sm text-muted-foreground">Sign in to pick up where you left off.</p>

            {error && (
              <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-6">
              <GoogleAuthButton />
            </div>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                or continue with email
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={handleSubmit} className="relative space-y-4">
              <HoneypotField value={website} onChange={setWebsite} />
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="pl-10"
                    autoComplete="email"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <PasswordInput
                    id="password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="pl-10"
                    autoComplete="current-password"
                  />
                </div>
              </div>
              <Button type="submit" className="w-full gap-2" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <p className="mt-6 text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{' '}
              <Link href="/signup" className="font-semibold text-primary hover:underline">
                Sign up
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
