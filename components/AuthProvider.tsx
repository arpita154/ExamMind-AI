'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'USER';
type AccountStatus = 'active' | 'disabled' | 'banned';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  role: UserRole | null;
  fullName: string | null;
  status: AccountStatus | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (next?: string) => Promise<{ error: string | null }>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const PUBLIC_PATHS = new Set([
  '/',
  '/signin',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/auth/callback',
]);

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<UserRole | null>(null);
  const [fullName, setFullName] = useState<string | null>(null);
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  const fetchProfile = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('role, full_name, status')
      .eq('id', userId)
      .maybeSingle();

    const accountStatus = (data?.status as AccountStatus) ?? 'active';
    if (accountStatus !== 'active') {
      await supabase.auth.signOut();
      setUser(null);
      setSession(null);
      setRole(null);
      setFullName(null);
      setStatus(accountStatus);
      setLoading(false);
      router.replace(`/signin?reason=${accountStatus}`);
      return;
    }

    setStatus('active');
    setRole((data?.role as UserRole) ?? 'USER');
    setFullName(data?.full_name ?? null);
  }, [router]);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        if (data.session?.user) {
          fetchProfile(data.session.user.id);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        // A broken stored session must not block the app forever.
        if (active) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, sess) => {
      setSession(sess);
      setUser(sess?.user ?? null);
      // Supabase sends password-reset links back to whichever page is the
      // configured Site URL. Land the user on the reset form regardless.
      if (event === 'PASSWORD_RECOVERY') {
        router.replace('/reset-password');
      }
      if (sess?.user) {
        fetchProfile(sess.user.id);
      } else {
        setRole(null);
        setFullName(null);
        setStatus(null);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [fetchProfile, router]);

  // `loading` must stay true until the stored session has actually been read,
  // otherwise the route guard sees `user === null` on first paint and bounces a
  // signed-in user to /signin.
  useEffect(() => {
    if (user && role !== null) setLoading(false);
  }, [user, role]);

  useEffect(() => {
    if (loading) return;
    if (!pathname) return;
    if (!user && !isPublicPath(pathname)) {
      router.replace('/signin');
    }
  }, [loading, user, pathname, router]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name } },
    });
    if (error) return { error: error.message };
    return { error: null };
  }, []);

  const signInWithGoogle = useCallback(async (next?: string) => {
    if (typeof window === 'undefined') return { error: 'Google sign-in is only available in the browser.' };
    const origin = window.location.origin;
    const safeNext =
      next &&
      next.startsWith('/') &&
      !next.startsWith('//') &&
      !next.includes('\\') &&
      !/[\u0000-\u001f]/.test(next)
        ? next
        : null;

    // Keep the post-login destination in sessionStorage instead of a query
    // string on redirectTo: Supabase's Redirect URL allow-list matches the
    // configured callback URL exactly, and `/auth/callback?next=...` would be
    // rejected unless a wildcard was configured. `/auth/callback` always works.
    try {
      if (safeNext) window.sessionStorage.setItem('exammind.oauth.next', safeNext);
      else window.sessionStorage.removeItem('exammind.oauth.next');
    } catch {
      // Private mode / blocked storage: just land on the default post-login route.
    }

    const redirectTo = `${origin}/auth/callback`;
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (!error) return { error: null };
      const notEnabled = /provider is not enabled|unsupported provider/i.test(error.message);
      return {
        error: notEnabled
          ? 'Google sign-in is not enabled on the server yet. Enable Google under Supabase → Authentication → Providers, then try again.'
          : error.message,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Could not start Google sign-in.' };
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const redirectTo =
      typeof window === 'undefined' ? undefined : `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    return { error: error?.message ?? null };
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    return { error: error?.message ?? null };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setRole(null);
    setFullName(null);
    setStatus(null);
    router.replace('/signin');
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        role,
        fullName,
        status,
        signIn,
        signUp,
        signInWithGoogle,
        requestPasswordReset,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
