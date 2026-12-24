---
name: verification-loop
description: Verify ExamMind AI changes with the project's local typecheck, lint, security smoke test, production build, and browser QA. Use after finishing a feature, bug fix, or refactor, or before reporting work as done.
license: MIT
metadata:
  origin: ECC
  adaptedFor: ExamMind AI
---

# Verification Loop (ExamMind AI)

Adapted from ECC's `verification-loop` skill. Run the checks this repository
actually has; never claim a check passed without running it.

## Phases

1. **Types** — `.\node_modules\.bin\tsc.cmd --noEmit` (no `npx` here).
2. **Lint** — `.\node_modules\.bin\next.cmd lint`. Only known pre-existing
   warnings are acceptable (`app/meet/page.tsx`, `app/videos/page.tsx`).
3. **Security smoke** — while `next dev` is running:
   `node scripts\security-selfcheck.mjs` (honeytoken decoy 404, trap sink,
   schema rejection, rate limit).
4. **Build** — stop the dev server first (Windows file locks), then
   `.\node_modules\.bin\next.cmd build`. Known non-fatal warnings: Supabase
   realtime dependency expression and missing `metadataBase`.
5. **Browser QA** — restart `.\node_modules\.bin\next.cmd dev -p 3000`, then use
   the browser tools to load every touched route on a fresh reload. Check
   console errors, failed network requests, visible headings, and the specific
   interaction you changed.
6. **Honest report** — list what passed, what failed, and what could not be
   verified (missing Google OAuth credentials, denied notification/camera
   permissions, unapplied remote migrations).

## Guardrails

- Do not install floating tools or run unreviewed scripts from other repos.
- Only exercise mutating flows with test accounts/data, never production data.
- Remote Supabase 404s for tables whose migration is not applied are known
  schema drift when the local fallback works; list the table names rather than
  hiding them.
- Before building, make sure no background `next dev` process still holds
  `.next`.
