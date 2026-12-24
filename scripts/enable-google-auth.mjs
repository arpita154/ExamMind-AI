#!/usr/bin/env node
/**
 * Enable Supabase Google sign-in through the Supabase Management API.
 *
 * Required (in process env or .env.local / .env — never commit them):
 *   NEXT_PUBLIC_SUPABASE_URL  (already in the project's .env)
 *   SUPABASE_ACCESS_TOKEN     (https://supabase.com/dashboard/account/tokens)
 *   GOOGLE_CLIENT_ID          (Google Cloud Console → Credentials → OAuth client)
 *   GOOGLE_CLIENT_SECRET      (same OAuth client)
 * Optional:
 *   APP_ORIGIN                (default http://localhost:3000; only used for hints)
 *
 * Usage: node scripts/enable-google-auth.mjs
 *
 * Secrets are never printed. The script only updates the Google provider fields;
 * everything else in the auth config is left untouched.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

function parseEnvFile(path) {
  const values = {};
  if (!existsSync(path)) return values;
  const text = readFileSync(path, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const fileValues = {
  ...parseEnvFile(resolve(root, '.env')),
  ...parseEnvFile(resolve(root, '.env.local')),
};

function get(name) {
  const fromProcess = (process.env[name] || '').trim();
  if (fromProcess) return fromProcess;
  return (fileValues[name] || '').trim();
}

function fail(message) {
  console.error(`ERROR  ${message}`);
  process.exit(1);
}

const projectUrl = get('NEXT_PUBLIC_SUPABASE_URL');
const anonKey = get('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const accessToken = get('SUPABASE_ACCESS_TOKEN');
const clientId = get('GOOGLE_CLIENT_ID');
const clientSecret = get('GOOGLE_CLIENT_SECRET');
const appOrigin = (get('APP_ORIGIN') || 'http://localhost:3000').replace(/\/$/, '');

const missing = [];
if (!projectUrl) missing.push('NEXT_PUBLIC_SUPABASE_URL');
if (!accessToken) missing.push('SUPABASE_ACCESS_TOKEN');
if (!clientId) missing.push('GOOGLE_CLIENT_ID');
if (!clientSecret) missing.push('GOOGLE_CLIENT_SECRET');
if (missing.length > 0) {
  console.error('Missing required values (add them to .env.local or the environment):');
  for (const name of missing) console.error(`  - ${name}`);
  console.error('\nWhere to get them:');
  console.error('  SUPABASE_ACCESS_TOKEN  https://supabase.com/dashboard/account/tokens');
  console.error('  GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET  Google Cloud Console → Credentials → OAuth client (Web application)');
  process.exit(1);
}

let projectOrigin;
let projectRef;
try {
  const parsed = new URL(projectUrl);
  projectOrigin = parsed.origin;
  projectRef = parsed.hostname.split('.')[0];
} catch {
  fail('NEXT_PUBLIC_SUPABASE_URL is not a valid URL.');
}
if (!projectRef) fail('Could not read the Supabase project ref from NEXT_PUBLIC_SUPABASE_URL.');

if (!clientId.endsWith('.apps.googleusercontent.com')) {
  console.warn('WARN  GOOGLE_CLIENT_ID does not end with .apps.googleusercontent.com — continuing, but double-check it.');
}

const supabaseCallback = `${projectOrigin}/auth/v1/callback`;
const appCallback = `${appOrigin}/auth/callback`;
const managementBase = `https://api.supabase.com/v1/projects/${projectRef}/config/auth`;
const headers = {
  Authorization: `Bearer ${accessToken}`,
  'Content-Type': 'application/json',
};

async function readError(res) {
  try {
    const body = await res.json();
    const msg = body && (body.message || body.error || body.error_description);
    return typeof msg === 'string' ? msg.slice(0, 200) : '';
  } catch {
    return '';
  }
}

async function main() {
  console.log(`Project ref: ${projectRef}`);

  // 1. Verify the token and read current state (no secrets printed).
  const before = await fetch(managementBase, { headers: { Authorization: headers.Authorization } });
  if (!before.ok) {
    const detail = await readError(before);
    if (before.status === 401 || before.status === 403) {
      fail(
        `Supabase Management API rejected the access token (${before.status}). Create a new personal access token at https://supabase.com/dashboard/account/tokens and update SUPABASE_ACCESS_TOKEN in .env.local.`
      );
    }
    fail(`Could not read the auth config (${before.status})${detail ? `: ${detail}` : ''}`);
  }
  const beforeJson = await before.json().catch(() => ({}));
  console.log(`Google provider before: ${beforeJson.external_google_enabled ? 'enabled' : 'disabled'}`);

  // 2. Enable Google with the provided OAuth client. Only Google fields are sent.
  const patch = await fetch(managementBase, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      external_google_enabled: true,
      external_google_client_id: clientId,
      external_google_secret: clientSecret,
    }),
  });
  if (!patch.ok) {
    const detail = await readError(patch);
    fail(`Failed to enable Google sign-in (${patch.status})${detail ? `: ${detail}` : ''}`);
  }
  console.log('Google provider updated: enabled');

  // 3. Verify from the public auth settings endpoint the app itself uses.
  if (anonKey) {
    try {
      const settingsRes = await fetch(`${projectOrigin}/auth/v1/settings`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      if (settingsRes.ok) {
        const settings = await settingsRes.json();
        const googleEnabled = Boolean(settings && settings.external && settings.external.google);
        console.log(`Verified via /auth/v1/settings: google=${googleEnabled}`);
        if (!googleEnabled) {
          console.warn('WARN  Settings endpoint still reports google=false — wait a few seconds and reload /signin.');
        }
      } else {
        console.warn(`Could not verify /auth/v1/settings (${settingsRes.status}).`);
      }
    } catch {
      console.warn('Could not reach /auth/v1/settings to verify (network error).');
    }
  }

  console.log('\nNext steps (one-time, in the dashboards):');
  console.log(`  1. Google Cloud Console → Credentials → your OAuth client → Authorised redirect URIs: add`);
  console.log(`       ${supabaseCallback}`);
  console.log(`     and Authorised JavaScript origins: add`);
  console.log(`       ${appOrigin}`);
  console.log(`  2. Supabase → Authentication → URL Configuration → Redirect URLs: add`);
  console.log(`       ${appCallback}`);
  console.log('     (also set Site URL to your production origin when deploying).');
  console.log('  3. Reload /signin. The Google button starts OAuth when /api/auth/providers reports google=true.');
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : 'Unexpected error');
});
