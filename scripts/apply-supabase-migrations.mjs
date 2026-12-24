#!/usr/bin/env node
/**
 * Apply every SQL migration in supabase/migrations/ to the project's Supabase
 * database, in filename order, through the Supabase Management API.
 *
 * Required (in process env or .env.local / .env — never commit them):
 *   NEXT_PUBLIC_SUPABASE_URL  (already in .env)
 *   SUPABASE_ACCESS_TOKEN     (https://supabase.com/dashboard/account/tokens)
 *
 * Usage:
 *   node scripts/apply-supabase-migrations.mjs
 *   node scripts/apply-supabase-migrations.mjs --from=20261215160000_notebooks.sql
 *   node scripts/apply-supabase-migrations.mjs --only=20261215190000_study_tasks.sql
 *   node scripts/apply-supabase-migrations.mjs --dry-run
 *
 * Secrets are never printed. Each file is sent as-is to the Management API's
 * database query endpoint; the script stops at the first failure so later
 * migrations never run against an unexpected schema.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = process.cwd();
const migrationsDir = resolve(root, 'supabase', 'migrations');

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

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : '';
}

const dryRun = process.argv.includes('--dry-run');
const fromArg = argValue('from');
const onlyArg = argValue('only');

const projectUrl = get('NEXT_PUBLIC_SUPABASE_URL');
const accessToken = get('SUPABASE_ACCESS_TOKEN');

if (!projectUrl) fail('NEXT_PUBLIC_SUPABASE_URL is missing from .env / .env.local.');
if (!existsSync(migrationsDir)) fail(`Migrations folder not found: ${migrationsDir}`);

let projectRef;
try {
  projectRef = new URL(projectUrl).hostname.split('.')[0];
} catch {
  fail('NEXT_PUBLIC_SUPABASE_URL is not a valid URL.');
}
if (!projectRef) fail('Could not read the Supabase project ref from NEXT_PUBLIC_SUPABASE_URL.');

const allFiles = readdirSync(migrationsDir)
  .filter((name) => name.toLowerCase().endsWith('.sql'))
  .sort((a, b) => a.localeCompare(b));

let files = allFiles;
if (onlyArg) {
  files = allFiles.filter((name) => name === onlyArg);
  if (files.length === 0) fail(`No migration matches --only=${onlyArg}`);
} else if (fromArg) {
  const start = allFiles.findIndex((name) => name === fromArg);
  if (start === -1) fail(`No migration matches --from=${fromArg}`);
  files = allFiles.slice(start);
}

console.log(`Project ref: ${projectRef}`);
console.log(`Migrations:  ${files.length} of ${allFiles.length} file(s)`);
for (const name of files) console.log(`  - ${name}`);

if (dryRun) {
  console.log('\nDry run only — nothing was sent to Supabase.');
  process.exit(0);
}

if (!accessToken) {
  console.error('\nMissing SUPABASE_ACCESS_TOKEN.');
  console.error('1. Create a personal access token: https://supabase.com/dashboard/account/tokens');
  console.error('2. Paste it after SUPABASE_ACCESS_TOKEN= in .env.local');
  console.error('3. Re-run: node scripts/apply-supabase-migrations.mjs');
  process.exit(1);
}

const endpoint = `https://api.supabase.com/v1/projects/${projectRef}/database/query`;
const headers = {
  Authorization: `Bearer ${accessToken}`,
  'Content-Type': 'application/json',
};

async function readError(res) {
  try {
    const body = await res.json();
    const raw = body && (body.message || body.error || body.error_description);
    if (typeof raw === 'string') return raw.slice(0, 300);
    if (raw && typeof raw === 'object') {
      const parts = [raw.message, raw.detail, raw.hint, raw.code].filter(Boolean);
      return parts.join(' | ').slice(0, 300);
    }
    return '';
  } catch {
    return '';
  }
}

async function runQuery(query, label) {
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
    });
  } catch (err) {
    fail(`${label}: network error while calling the Supabase Management API (${err instanceof Error ? err.message : 'unknown'}).`);
  }
  if (!res.ok) {
    const detail = await readError(res);
    if (res.status === 401 || res.status === 403) {
      fail(
        `${label}: the Management API rejected SUPABASE_ACCESS_TOKEN (${res.status}). Create a new token at https://supabase.com/dashboard/account/tokens and update .env.local.`
      );
    }
    fail(`${label}: ${res.status}${detail ? ` — ${detail}` : ''}`);
  }
  return res;
}

async function main() {
  for (let i = 0; i < files.length; i += 1) {
    const name = files[i];
    const sql = readFileSync(join(migrationsDir, name), 'utf8');
    process.stdout.write(`[${i + 1}/${files.length}] ${name} ... `);
    await runQuery(sql, name);
    console.log('applied');
  }

  // Quick sanity check: count public tables and the newest tables from this set.
  const checkQuery = `
    select table_name
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name;
  `;
  const checkRes = await runQuery(checkQuery, 'post-apply check');
  let tables = [];
  try {
    const body = await checkRes.json();
    if (Array.isArray(body)) {
      tables = body.map((row) => row && row.table_name).filter(Boolean);
    }
  } catch {
    // The check is informational only.
  }

  const expected = [
    'exam_profiles',
    'documents',
    'document_pages',
    'document_chunks',
    'study_tasks',
    'user_preferences',
    'notebooks',
    'library_resources',
    'classes',
    'study_communities',
    'security_events',
  ];
  if (tables.length > 0) {
    console.log(`\nPublic tables now visible: ${tables.length}`);
    const missing = expected.filter((name) => !tables.includes(name));
    if (missing.length === 0) {
      console.log('All core ExamMind tables are present.');
    } else {
      console.log(`Core tables not found yet: ${missing.join(', ')}`);
      console.log('If one of these belongs to an earlier migration, check that migration\'s review notes in SETUP.md.');
    }
  }

  console.log('\nDone. Reload the app; pages that used local fallbacks will now sync with Supabase.');
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : 'Unexpected error');
});
