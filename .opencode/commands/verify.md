---
description: Run the ExamMind verification loop (types, lint, security smoke, build, browser QA notes)
---

# Verify ExamMind AI

Run the project-local verification loop for: `$ARGUMENTS` (default: changed
routes and modules).

Use the installed local binaries (no `npx` on this machine):

1. `.\node_modules\.bin\tsc.cmd --noEmit`
2. `.\node_modules\.bin\next.cmd lint`
3. If the dev server is running: `node scripts\security-selfcheck.mjs`
4. Stop the dev server and run `.\node_modules\.bin\next.cmd build`
5. Restart the app if needed and smoke-test the changed routes.

Report a table with each check, PASS/FAIL, and exact notes. Known acceptable
warnings: `app/meet/page.tsx` (2), `app/videos/page.tsx` (1), missing
`metadataBase` in the build, and Supabase 404s for remote tables that have a
working local fallback (say which tables). Never mark something PASS that you
did not actually run.
