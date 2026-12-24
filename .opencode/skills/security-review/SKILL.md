---
name: security-review
description: Security checklist for ExamMind AI auth flows, API routes, Supabase RLS, file uploads, AI routes, secrets, and honeypot/honeytoken defenses. Use when adding or changing endpoints, auth, logging, or data access.
license: MIT
metadata:
  origin: ECC
  adaptedFor: ExamMind AI
---

# Security Review (ExamMind AI)

Adapted from ECC's `security-review` skill and `rules/common/security.md`.

## Checklist

### Secrets
- No keys/tokens/passwords in source, client components, logs, or fixtures.
- Server-only env values never carry `NEXT_PUBLIC_`.
- Service-role usage is confined to server modules (e.g. security event
  persistence) and degrades safely when the key is absent.
- Inspect env files by key name/length only, never print values.

### Input and output
- Zod-validate bodies, query params, and route params; cap body size.
- Treat PDF text, OCR output, model output, and community posts as untrusted:
  render through the existing safe markdown/escaping paths, never `eval`.
- Error responses are generic: no provider errors, stack traces, or account
  existence hints.

### Auth and data access
- Non-public API routes call `requireUser(req)` from `lib/supabase-server.ts`;
  never accept `userId` from the client as proof of identity.
- Disabled/banned accounts are rejected (`profiles.status`).
- New tables enable RLS and add explicit policies per operation and role.
- `security_events` is service-role write only with no anon/authenticated policy.

### Abuse resistance
- Rate-limit public/auth-adjacent endpoints (in-memory limiter is best effort
  per instance; document that a shared store is needed for multi-instance).
- Honeypot fields: off-screen, `aria-hidden`, `tabIndex={-1}`, `autoComplete="off"`,
  never `type="hidden"`. A trip must not perform the real action.
- Honeytokens: hidden trap links and decoy `/api/internal/*` endpoints log to
  the security event log and always answer 404. Never mention decoy paths in
  learner-facing UI or robots files.
- Trap logging must not store raw IPs (hash them) or submitted field values.

### Files and AI
- File type/size checks happen server-side, not just in the browser.
- AI provider keys stay server-side; prompts do not receive secrets.
- Do not execute user or model code outside the existing sandboxed runner.

## Output

Report findings as CRITICAL / HIGH / MEDIUM / LOW with `file:line` and a concrete
fix. If nothing is found, say what was reviewed and what was out of scope.
