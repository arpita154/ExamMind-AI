'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { cn } from '@/lib/utils';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.58-5.17 3.58-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28a7.2 7.2 0 0 1 0-4.56V6.63H1.26a12 12 0 0 0 0 10.74l4.01-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.63l4.01 3.09C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}

/**
 * "Continue with Google" button.
 *
 * If the Supabase project has Google enabled, this starts the real OAuth flow.
 * If it does not, the button stays an honest option that explains Google is not
 * connected yet instead of throwing the learner at a raw provider error. Email
 * sign-in always remains available alongside it.
 */
export function GoogleAuthButton({
  next,
  label = 'Continue with Google',
  className,
}: {
  next?: string;
  label?: string;
  className?: string;
}) {
  const { signInWithGoogle } = useAuth();
  const [availability, setAvailability] = useState<'loading' | 'enabled' | 'disabled' | 'unavailable'>('loading');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/providers', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Provider status unavailable');
        const data = (await res.json()) as { google?: boolean };
        if (typeof data.google !== 'boolean') throw new Error('Invalid provider status');
        if (active) setAvailability(data.google ? 'enabled' : 'disabled');
      })
      .catch(() => {
        if (active) setAvailability('unavailable');
      });
    return () => { active = false; };
  }, []);

  const handleClick = async () => {
    if (busy || availability === 'loading') return;
    setNotice(null);
    setBusy(true);
    try {
      // Recheck on click so an administrator can enable Google while the page is open.
      const response = await fetch('/api/auth/providers', { cache: 'no-store' });
      if (!response.ok) throw new Error('Provider status unavailable');
      const data = (await response.json()) as { google?: boolean };
      if (typeof data.google !== 'boolean') throw new Error('Invalid provider status');
      setAvailability(data.google ? 'enabled' : 'disabled');
      if (!data.google) {
        setNotice('Google sign-in is not enabled yet. Please use email and password for now.');
        setBusy(false);
        return;
      }
      const { error } = await signInWithGoogle(next);
      if (error) {
        setNotice(error);
        setBusy(false);
      }
    } catch {
      setAvailability('unavailable');
      setNotice('Could not check Google sign-in right now. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleClick}
        disabled={busy || availability === 'loading'}
        aria-busy={busy}
        className={cn(
          'inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border-2 border-foreground/20 bg-card px-4 text-sm font-semibold text-foreground shadow-[2px_2px_0_0_hsl(var(--foreground)/0.1)] transition-all duration-150 hover:-translate-y-0.5 hover:border-foreground/45 hover:shadow-[3px_3px_0_0_hsl(var(--foreground)/0.14)] active:translate-y-0 active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60'
        )}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : availability === 'loading' ? (
          <Loader2 className="h-4 w-4 animate-spin opacity-60" />
        ) : (
          <GoogleIcon />
        )}
        {busy ? 'Opening Google…' : label}
      </button>

      {notice && (
        <div
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-left text-xs text-foreground"
        >
          <span className="mt-0.5 shrink-0 text-warning">!</span>
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
