# ExamMind AI — Agent Instructions

This file is the project-local operating guide for coding agents working on
ExamMind AI. It adapts selected practices from the MIT-licensed
[`affaan-m/ECC`](https://github.com/affaan-m/ECC) repository (rules, verification
loop, security review, browser QA) to this codebase. See `docs/ECC_ADOPTION.md`
for exactly what was adopted and what was deliberately left out.

## Product boundaries

- **Real functionality only.** Never add mock APIs, fabricated analytics, fake
  citations, invented exam data, or placeholder "coming soon" panels.
- **Preserve the Doodle Desk design language and exam/test theme**: cream paper
  grain, espresso ink, coral (`--primary`) accent, Fraunces display + Caveat
  hand fonts, pixel stickers/pets, taped paper cards, offset paper shadows, plus
  ruled notebook pages, binder holes, page curls, exam clocks and stationery
  sprites so the app feels like a student's exam desk. Keep shadcn primitives.
- **Branding motifs**: moon-window mark + split-flap wordmark + page-turn motion
  (`components/ExamMindLogo.tsx`, `components/BrandSplash.tsx`). Do not revert to
  the old folder/hand-written logo.
- **Do not re-add the Design Studio or the admin panel.** No "device-only mode"
  messaging anywhere.
- **Keep the product promises**: AI answers stay under ~6 seconds, the tutor face
  stays lifelike, avatar gender drives voice gender (both directions), full
  tutor/app customisation, multilingual UI/AI, in-app video playback, 2 GB PDFs
  with OCR, exam calendar (weekday/date, countdown, month view, reminders,
  Google Calendar / `.ics` export).
- **Google sign-in** must work end-to-end whenever Supabase has the Google
  provider enabled. Without Google Cloud OAuth credentials it cannot be enabled
  remotely — keep the UI honest about that and never fake a session.
- **No destructive production migrations or data changes** without explicit
  approval. Migrations are reviewable SQL files under `supabase/migrations/`.

## Stack and layout

- Next.js 13.5 App Router, React 18, TypeScript, Tailwind CSS, shadcn/ui.
- Supabase Auth + Postgres with RLS. Server routes validate the caller with
  `requireUser()` from `lib/supabase-server.ts`; never trust a client user id.
- AI access goes through `lib/ai-provider.ts` (local Ollama by default, Gemini
  or any OpenAI-compatible endpoint optionally). Never log or return API keys.
- Client-side stores live in `lib/*-store.ts`; most have local fallbacks when a
  remote table has not been migrated yet.
- Security helpers live under `lib/security/`; security API routes under
  `app/api/security/` and the decoy catch-all `app/api/internal/[...slug]/`.
- Project agent assets: `.opencode/skills/`, `.opencode/commands/`,
  `.opencode/instructions/`.

## Commands (Windows, PowerShell 5.1)

`npx` is unavailable on this machine — use the installed local binaries:

```powershell
.\node_modules\.bin\tsc.cmd --noEmit
.\node_modules\.bin\next.cmd lint
.\node_modules\.bin\next.cmd build      # stop `next dev` before building
.\node_modules\.bin\next.cmd dev -p 3000
node scripts\security-selfcheck.mjs     # honeypot/honeytoken smoke check
```

- PowerShell is legacy 5.x: do not use `?.`, `??`, or `&&`/`||` chains.
- Never print secrets from `.env` / `.env.local`; list key names or lengths only.
- Fonts are vendored in `app/fonts/` through `next/font/local` (no Google Fonts
  network fetch at build time).
- Do not re-add a tesseract alias in `next.config.js` (it broke the ESM bundle).

## Security rules (adapted from ECC)

- No hardcoded secrets, tokens, or passwords in source, client bundles, logs, or
  test fixtures. Server-only values never use the `NEXT_PUBLIC_` prefix.
- Validate every request body and query with Zod before use. Cap body sizes.
- Authenticate and authorise server-side; RLS is the second line of defence, not
  a replacement for route checks. The service-role key is only for server-side
  security logging and must never reach the browser.
- Rate-limit public and expensive endpoints. Error messages must not reveal
  whether an account, table, or resource exists.
- Treat model output, retrieved PDF text, and tool output as untrusted input.
  Escape/sanitise before rendering; never execute generated code on the server.
- Honeypot / honeytoken infrastructure is a detection layer, not a substitute
  for auth: hidden form fields feed `/api/security/trap`, hidden trap links and
  decoy `/api/internal/*` endpoints feed the same event log. Do not weaken
  these controls or advertise the decoy paths in UI, docs shown to users, or
  robots files.
- If a real secret is exposed: stop, remove it, rotate it, and check the codebase
  for similar leaks. Never copy secret values into issues, logs, or chat.

## Verification loop (adapted from ECC)

Before calling work done:

1. `.\node_modules\.bin\tsc.cmd --noEmit` — must pass.
2. `.\node_modules\.bin\next.cmd lint` — no new errors/warnings (two pre-existing
   warnings in `app/meet/page.tsx` and `app/videos/page.tsx` are known).
3. `node scripts\security-selfcheck.mjs` while the dev server is running — checks
   the honeytoken decoy 404, the trap sink, validation, and rate limiting.
4. `.\node_modules\.bin\next.cmd build` with the dev server stopped — must pass.
5. Restart the app and smoke-test the touched routes in a browser. Check console
   errors; a Supabase 404 for a table without an applied migration (with working
   local fallback) is known schema drift, not a UI bug — report it honestly.
6. Report what was verified and what could not be verified (e.g. missing OAuth
   credentials, denied browser permissions).

## Conventions

- Prefer small focused edits consistent with surrounding code and design tokens.
- Keep client components free of server-only imports (`node:crypto`,
  `process.env` secrets, service-role clients).
- UI copy is plain, honest, and learner-facing; no internal jargon or fake
  success states.
- Accessibility: interactive controls need labels, the splash must be skippable
  with Escape/Enter, respect `prefers-reduced-motion`, never trap keyboard focus.
- Document behaviour changes in `README.md` / `SETUP.md` when they affect setup.
