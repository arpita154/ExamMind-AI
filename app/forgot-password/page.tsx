'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Mail,
  Loader2,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  MailCheck,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { HoneypotField } from '@/components/HoneypotField';
import { isCanaryEmail, reportTrap } from '@/lib/security/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';

/** Seconds to wait before a second email can be requested. */
const RESEND_SECONDS = 60;

export default function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  // Honeypot state: bots fill the off-screen "website" field; humans never see it.
  const [website, setWebsite] = useState('');
  const openedAt = useRef(Date.now());

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0) return;

    setError(null);

    // Bot traps: report and pretend the generic "check your email" state — no
    // reset email is ever sent for a trapped submission.
    if (website.trim() || isCanaryEmail(email)) {
      reportTrap({
        form: 'forgot-password',
        kind: website.trim() ? 'honeypot' : 'canary',
        field: website.trim() ? 'website' : 'email',
        elapsedMs: Date.now() - openedAt.current,
      });
      setSent(true);
      setCooldown(RESEND_SECONDS);
      return;
    }

    setLoading(true);
    const result = await requestPasswordReset(email.trim());
    setLoading(false);

    if (result.error) {
      setError(
        /rate|too many|limit/i.test(result.error)
          ? 'Too many reset emails were requested. Wait a few minutes and try again.'
          : result.error
      );
      return;
    }

    // The message is deliberately generic: it must not reveal whether an
    // account exists for the address.
    setSent(true);
    setCooldown(RESEND_SECONDS);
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
            {sent ? (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-success/30 bg-success/15">
                  <MailCheck className="h-5 w-5 text-success" />
                </div>
                <h1 className="mt-4 font-display text-2xl tracking-tight">Check your email</h1>
                <p className="mt-1 font-hand text-lg leading-none text-primary">the link is on its way.</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  If an account exists for <span className="font-medium text-foreground">{email.trim()}</span>,
                  we sent a link to reset your password. The link expires after one hour.
                </p>
                <p className="mt-3 text-xs text-muted-foreground">
                  Nothing arrived? Check spam, or resend{cooldown > 0 ? ` in ${cooldown}s` : ' now'}.
                </p>

                <div className="mt-5 space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={cooldown > 0 || loading}
                    onClick={() => {
                      if (cooldown > 0) return;
                      setSent(false);
                    }}
                  >
                    {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Use a different email'}
                  </Button>
                  <Link
                    href="/signin"
                    className="flex items-center justify-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to sign in
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h1 className="font-display text-2xl tracking-tight">Reset your password</h1>
                <p className="mt-1 font-hand text-lg leading-none text-primary">forgot the key to your desk?</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  Enter your account email and we&apos;ll send a reset link.
                </p>

                {error && (
                  <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="relative mt-6 space-y-4">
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

                  <Button type="submit" className="w-full gap-2" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sending link...
                      </>
                    ) : (
                      <>
                        Send reset link
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </form>
              </>
            )}

            <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Every reset request is rate limited by Supabase Auth.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
