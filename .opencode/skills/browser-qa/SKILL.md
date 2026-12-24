---
name: browser-qa
description: Post-change browser verification for ExamMind AI pages and flows. Use after UI, auth, routing, or design changes to check console errors, failed requests, headings, interactions, and responsive layout with the in-app browser tools.
license: MIT
metadata:
  origin: ECC
  adaptedFor: ExamMind AI
---

# Browser QA (ExamMind AI)

Adapted from ECC's `browser-qa` skill for the OpenCode browser tools.

## Safety first

- Default to a local dev server (`http://localhost:3000`) and a throwaway test
  account created for the run when signed-in flows are needed. Never commit or
  document real credentials; sign the throwaway account out and remove its
  session data when QA ends.
- Never run mutating journeys against production URLs.
- Do not dump credentials, session tokens, or env values into screenshots or
  reports.
- Browser notification permission and camera/mic are denied in automation; say
  so instead of claiming those paths were verified.

## Smoke pass

1. Navigate to each touched route and wait for the first compile (dev can take
   several seconds).
2. Check `console` errors and `performance.getEntriesByType('resource')` for
   responses >= 400. Known noise: Supabase 404s for tables without applied
   migrations (`study_tasks`, `user_preferences`, `notebooks`, etc.) when the
   local fallback renders correctly.
3. Confirm `h1`/heading text, key buttons, and no `[role=alert]` errors unless
   testing an error state.
4. Screenshot the changed UI in light and dark themes; reset
   `localStorage.theme` to `light` afterwards.

## Interaction pass

- Splash/loading: clear `sessionStorage['exammind.brandSplash.seen']`, reload
  `/`, verify logo animation, skip with Escape/Enter, and confirm it does not
  reappear in the same session.
- Auth pages: hidden honeypot field must not be focusable; a filled honeypot
  should fire `/api/security/trap` (204) and not sign in or create an account.
- Links and anchors: verify new anchors land on an element that exists, and
  removed routes (e.g. `/setup-guide`) no longer resolve.
- Forms: exercise one invalid and one valid case with test data only.

End with a short SHIP / DO-NOT-SHIP verdict and the list of unverified items.
