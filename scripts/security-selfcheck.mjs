#!/usr/bin/env node
/**
 * Security self-check for the honeypot / honeytoken layer.
 *
 * Usage: node scripts/security-selfcheck.mjs [baseUrl]
 * Default baseUrl: http://localhost:3000 (dev server must be running).
 *
 * Note: the rate-limit check intentionally exhausts the trap-sink bucket for
 * the current IP (20 requests / minute), so run this against a dev/test server.
 */

const baseUrl = (process.argv[2] || process.env.SECURITY_SELFCHECK_URL || 'http://localhost:3000').replace(/\/$/, '');

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function run() {
  // 1. Decoy internal endpoint: hidden honeytoken route always looks like a 404.
  try {
    const res = await fetch(`${baseUrl}/api/internal/backup?token=emht1.backup.invalid`);
    const body = await res.json().catch(() => ({}));
    check('decoy endpoint returns 404', res.status === 404, `status=${res.status}`);
    check('decoy body is generic not-found', body && body.error === 'Not found', JSON.stringify(body));
    check(
      'decoy response is no-store + noindex',
      /no-store/i.test(res.headers.get('cache-control') || '') &&
        /noindex/i.test(res.headers.get('x-robots-tag') || ''),
      `cache-control=${res.headers.get('cache-control')} x-robots-tag=${res.headers.get('x-robots-tag')}`
    );
  } catch (err) {
    check('decoy endpoint reachable', false, err instanceof Error ? err.message : String(err));
    console.log('\nCannot reach the app. Start it first: .\\node_modules\\.bin\\next.cmd dev -p 3000');
    process.exit(1);
  }

  // 2. Trap sink GET is not advertised.
  {
    const res = await fetch(`${baseUrl}/api/security/trap`);
    check('trap sink GET returns 404', res.status === 404, `status=${res.status}`);
  }

  // 3. Valid trap report is accepted with an empty 204.
  {
    const res = await fetch(`${baseUrl}/api/security/trap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
      body: JSON.stringify({ form: 'signin', kind: 'honeypot', field: 'website', elapsedMs: 1200 }),
    });
    const text = await res.text();
    check('valid trap report returns 204', res.status === 204, `status=${res.status}`);
    check('trap response body is empty', text.length === 0, `len=${text.length}`);
  }

  // 4. Invalid payloads are rejected.
  {
    const res = await fetch(`${baseUrl}/api/security/trap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
      body: JSON.stringify({ form: 'signin', kind: 'not-a-trap' }),
    });
    check('invalid trap payload returns 400', res.status === 400, `status=${res.status}`);
  }
  {
    const res = await fetch(`${baseUrl}/api/security/trap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
      body: 'not json',
    });
    check('malformed JSON returns 400', res.status === 400, `status=${res.status}`);
  }
  {
    const res = await fetch(`${baseUrl}/api/security/trap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
      body: JSON.stringify({ form: 'signup', kind: 'honeypot', field: 'a'.repeat(3000) }),
    });
    check('oversized trap payload returns 400', res.status === 400, `status=${res.status}`);
  }

  // 5. Rate limiting kicks in and sends Retry-After.
  {
    let limited = null;
    for (let i = 0; i < 30; i += 1) {
      const res = await fetch(`${baseUrl}/api/security/trap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
        body: JSON.stringify({ form: 'signin', kind: 'honeypot', field: 'website' }),
      });
      if (res.status === 429) {
        limited = res;
        break;
      }
    }
    check('trap sink rate limits repeated posts', Boolean(limited), 'never saw 429 within 30 requests');
    if (limited) {
      check(
        '429 includes Retry-After',
        Number(limited.headers.get('retry-after')) > 0,
        `retry-after=${limited.headers.get('retry-after')}`
      );
    }
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  console.log('Server-side events are logged as [security] lines in the dev server output.');
  process.exit(failures === 0 ? 0 : 1);
}

run();
