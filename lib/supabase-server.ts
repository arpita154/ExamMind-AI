import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';

export function supabaseFromRequest(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    throw new Error('Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).');
  }
  const auth = req.headers.get('authorization') ?? '';

  return createClient(url, anon, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(req: NextRequest) {
  const client = supabaseFromRequest(req);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    return { client, user: null as null, error: 'Sign in required' };
  }

  const { data: profile } = await client
    .from('profiles')
    .select('status, role')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profile && profile.status !== 'active') {
    return { client, user: null, error: 'This account is disabled.' };
  }

  return { client, user: data.user, error: null, profile };
}
