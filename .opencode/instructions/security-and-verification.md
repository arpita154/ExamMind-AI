# ExamMind AI — Security & Verification Rules

Adapted from the MIT-licensed `affaan-m/ECC` rules
(`rules/common/security.md`, `rules/common/testing.md`,
`skills/verification-loop/SKILL.md`). See `docs/ECC_ADOPTION.md`.

## Before any commit

- [ ] No hardcoded secrets, API keys, tokens, or passwords
- [ ] All request input validated with Zod; body size capped
- [ ] Server-side authentication + authorisation on every non-public route
- [ ] RLS intact for any new table; service-role access only server-side
- [ ] Rate limits on public, auth-adjacent, and expensive endpoints
- [ ] Errors and logs contain no secrets, raw IPs, or account-existence hints
- [ ] Honeypot fields stay hidden from keyboard/assistive tech; trap links stay
      invisible to learners; decoy endpoints always answer as not-found
- [ ] No fake data, fabricated citations, or invented analytics

## Security response protocol

1. Stop and identify the exact exposure before changing anything else.
2. Fix critical issues first; rotate any exposed credential outside this repo.
3. Search for similar patterns across `app/`, `lib/`, and `components/`.
4. Record follow-ups honestly instead of claiming a fix you did not verify.

## Verification phases

1. **Types** — `.\node_modules\.bin\tsc.cmd --noEmit`
2. **Lint** — `.\node_modules\.bin\next.cmd lint`
3. **Security smoke** — `node scripts\security-selfcheck.mjs` against the running
   dev server
4. **Build** — stop `next dev`, then `.\node_modules\.bin\next.cmd build`
5. **Browser QA** — open touched routes, check console/network, exercise the
   changed flow with test credentials only

Do not run package installers, hooks, or scripts downloaded from other
repositories. ECC is referenced as source material only; none of its install
scripts or plugin hooks are executed here.
