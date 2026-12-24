---
description: Review auth, API routes, RLS, input validation, rate limits, and honeypot/honeytoken wiring
---

# Security Check

Review the scope: `$ARGUMENTS` (default: `app/api`, `lib/security`,
`components/HoneypotField.tsx`, public auth pages).

Checklist:

- Every non-public route calls `requireUser` or verifies the caller server-side.
- Request bodies/queries are Zod-validated and size-capped before parsing work.
- Responses and logs never leak secrets, raw IPs, SQL/provider details, or
  whether an email/account exists.
- Public/auth endpoints have rate limits; 429 responses include `Retry-After`.
- New tables have RLS enabled with explicit policies; `security_events` has no
  anon/authenticated policies and is written only through the service role.
- Honeypot fields are `aria-hidden`, `tabIndex={-1}`, and off-screen — not
  `type="hidden"` (bots skip those) and not focusable.
- Decoy `/api/internal/*` endpoints log events and always return the same 404.
- No secrets are printed while testing; use key names/lengths only.

Output findings by severity with file:line references and concrete fixes. Do
not invent findings that are not in the code.
