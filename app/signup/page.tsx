'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Mail, Lock, User, Loader2, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { StickyNote } from '@/components/StickyNote';
import { HoneypotField } from '@/components/HoneypotField';
import { isCanaryEmail, reportTrap } from '@/lib/security/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/PasswordInput';
import { GoogleAuthButton } from '@/components/GoogleAuthButton';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';

export default function SignUpPage() {
  const { signUp } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  // Honeypot state: bots fill the off-screen "website" field; humans never see it.
  const [website, setWebsite] = useState('');
  const openedAt = useRef(Date.now());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Bot traps: report and stop before creating anything.
    if (website.trim() || isCanaryEmail(email)) {
      reportTrap({
        form: 'signup',
        kind: website.trim() ? 'honeypot' : 'canary',
        field: website.trim() ? 'website' : 'email',
        elapsedMs: Date.now() - openedAt.current,
      });
      setError('Could not create your account right now. Please try again.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    if (!fullName.trim()) {
      setError('Please enter your name');
      return;
    }

    setLoading(true);
    try {
      const { error: err } = await signUp(email, password, fullName.trim());
      if (err) {
        if (/email rate limit exceeded|rate limit/i.test(err)) {
          setError('The email service is temporarily at its sending limit. Please try again later.');
        } else if (/email address not authorized/i.test(err)) {
          setError('This email cannot receive confirmation messages yet. Contact the app administrator.');
        } else {
          setError(err);
        }
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (data.session) router.push('/exam-profile');
      else setCheckEmail(true);
    } catch {
      setError('Could not create your account right now. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="absolute inset-0 -z-10">
        <div className="absolute left-1/4 top-0 h-[400px] w-[400px] rounded-full bg-primary/10 blur-[120px]" />
        <div className="absolute right-1/4 bottom-0 h-[300px] w-[300px] rounded-full bg-chart-2/8 blur-[100px]" />
      </div>

      <div className="relative w-full max-w-md">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-10 z-10 hidden w-36 lg:block">
          <StickyNote tone="blue" tilt="right-lg" lift={false} pin className="px-3 pb-5 pt-5 text-center">
            <p className="font-hand text-[17px] leading-tight">upload → ask → cite the page.</p>
          </StickyNote>
        </div>
        <Link href="/" className="mb-4 flex items-center justify-center">
          <ExamMindLogo size="md" withTagline />
        </Link>
        <ExamStationeryRow className="mb-5" />

        <Card className="paper-card tape-top">
          <CardContent className="p-6">
            <h1 className="font-display text-2xl tracking-tight">Make yourself a desk.</h1>
            <p className="mt-1 font-hand text-lg leading-none text-primary">bring your own notes.</p>
            <p className="mt-2 text-sm text-muted-foreground">Create an account, then upload your first chapter.</p>

            {error && (
              <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-6">
              <GoogleAuthButton label="Sign up with Google" />
            </div>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                or sign up with email
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            {checkEmail ? (
              <div role="status" className="rounded-lg bg-muted/50 p-4 text-sm">
                Check your inbox for a confirmation link. After confirming, return here to sign in. Check your spam folder if it does not arrive.
              </div>
            ) : (
            <form onSubmit={handleSubmit} className="relative space-y-4">
              <HoneypotField value={website} onChange={setWebsite} />
              <div className="space-y-2">
                <Label htmlFor="fullName">Full Name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="fullName"
                    type="text"
                    placeholder="e.g., Danish"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="pl-10"
                    autoComplete="name"
                  />
                </div>
              </div>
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
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <PasswordInput
                    id="password"
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="pl-10"
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <PasswordInput
                    id="confirmPassword"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    className="pl-10"
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <Button type="submit" className="w-full gap-2" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  <>
                    Create Account
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
            )}

            <div className="mt-4 flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Email verification may be required before you can sign in.</span>
            </div>

            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account?{' '}
              <Link href="/signin" className="font-semibold text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
