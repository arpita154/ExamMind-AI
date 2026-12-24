import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };

function unavailable() {
  return NextResponse.json({ error: 'Provider status is unavailable.' }, { status: 503, headers });
}

// Return only the public provider status. API keys are sent in the apikey
// header, including when the project uses a publishable key.
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return unavailable();

  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, {
      headers: { apikey: key },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return unavailable();
    const settings = (await response.json()) as { external?: Record<string, boolean> };
    if (typeof settings.external?.google !== 'boolean') return unavailable();
    return NextResponse.json({ google: settings.external.google }, { headers });
  } catch {
    return unavailable();
  }
}
