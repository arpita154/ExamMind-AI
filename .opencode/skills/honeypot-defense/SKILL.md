---
name: honeypot-defense
description: Maintain ExamMind AI's bot-trap layer — hidden form honeypots, hidden honeytoken links, decoy internal API routes, canary email detection, event logging, and rate limiting. Use when changing auth forms, security logging, or abuse-prevention behavior.
license: MIT
metadata:
  origin: ECC
  adaptedFor: ExamMind AI
---

# Honeypot & Honeytoken Defense

This project adapts ECC's security-first mindset into a small, honest detection
layer for a public study app. It detects bots; it does not claim to stop
credential stuffing by itself (Supabase Auth rate limits and CAPTCHA settings
remain the primary control).

## Components

| Piece | Location | Behaviour |
| --- | --- | --- |
| Hidden form fields | `components/HoneypotField.tsx` | Off-screen input (`website`), `aria-hidden`, `tabIndex={-1}`, `autoComplete="off"`. Bots fill it; humans and screen readers never see it. |
| Client trap helper | `lib/security/client.ts` | `reportTrap()` posts to `/api/security/trap`; `isCanaryEmail()` matches the decoy prefix. |
| Trap sink | `app/api/security/trap/route.ts` | Zod-validated, size-capped, rate-limited `POST`; returns `204` with no body. Never echoes what was sent. |
| Honeytoken links | `components/HoneytokenLinks.tsx` in root layout | Invisible links to `/api/internal/backup` and `/api/internal/keys` with signed tokens. |
| Decoy endpoints | `app/api/internal/[...slug]/route.ts` + `app/api/internal/route.ts` | Log the hit (raw IP hashed), always answer `404 { error: 'Not found' }`. |
| Tokens | `lib/security/honeytoken.ts` | HMAC-signed deterministic tokens; `HONEYTOKEN_SECRET` env recommended, public-URL-derived fallback keeps dev/build consistent. |
| Event log | `lib/security/events.ts` | In-memory ring buffer + `console.warn`; persists to `security_events` through the service role only when `SUPABASE_SERVICE_ROLE_KEY` is set. |
| Rate limit | `lib/security/rate-limit.ts` | Fixed-window in-memory limiter keyed by scope + hashed IP; best effort per instance. |
| Migration | `supabase/migrations/20261222090000_security_events.sql` | RLS enabled, no anon/authenticated policies. |
| Self-check | `scripts/security-selfcheck.mjs` | Verifies 404 decoy, trap sink, validation, and 429 behavior against a running server. |

## Rules for changes

1. A tripped honeypot must **never** perform the real auth/mail action. Show a
   generic outcome (or stay silent) and return early.
2. Never store or log the submitted honeypot value or raw IP address; log the
   field name, form name, and a salted SHA-256 prefix of the IP.
3. Keep decoy routes invisible to users: no nav links, no docs aimed at
   learners, no `Disallow` entry naming `/api/internal`.
4. Every decoy response must be indistinguishable from a normal 404, with
   `Cache-Control: no-store` and `X-Robots-Tag: noindex`.
5. `HONEYTOKEN_SECRET` must be set at both build and runtime when used (static
   pages embed the token in HTML). The fallback is deterministic so dev works.
6. Persistence is optional: without a service-role key or the migration, events
   stay in process memory and console logs. Report that honestly.
