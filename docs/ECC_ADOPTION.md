# ECC adoption notes

ExamMind AI adapts the MIT-licensed
[`affaan-m/ECC`](https://github.com/affaan-m/ECC) repository (agent harness
performance system: rules, skills, agents, commands, hooks, AgentShield) as a
**reviewed source of engineering practices** for this project. We cloned the
repository into a temporary folder, read the relevant files, and adapted a small
set by hand. We did **not** run ECC's installer, npm packages, plugin hooks, or
AgentShield CLI, and we did not copy its large catalog of language-specific
skills or prompts.

## What was adopted

| ExamMind file | ECC source | What changed |
| --- | --- | --- |
| `AGENTS.md` | `rules/common/*`, `.opencode/instructions/INSTRUCTIONS.md` | Rewritten for ExamMind's stack, product boundaries, Doodle Desk + exam/test design rules, branding motifs (moon window, split flap, page turn), local binaries (no `npx`), PowerShell 5 notes, and honest verification reporting. |
| `.opencode/opencode.json` | `.opencode/opencode.json` | Trimmed to the schema plus a project instruction file; no plugins, no hook packages, no external skills path. |
| `.opencode/instructions/security-and-verification.md` | `rules/common/security.md`, `skills/verification-loop/SKILL.md` | Condensed into the project's actual security and verification workflow (typecheck, lint, security self-check, build, browser QA). |
| `.opencode/skills/verification-loop/SKILL.md` | `skills/verification-loop/SKILL.md` | Uses the installed local binaries and documents known warnings/schema drift instead of assuming npm/npx. |
| `.opencode/skills/security-review/SKILL.md` | `skills/security-review/SKILL.md`, `rules/common/security.md` | Tailored to Supabase RLS, `requireUser()`, Zod, service-role boundaries, PDFs/AI, and the new honeypot layer. |
| `.opencode/skills/browser-qa/SKILL.md` | `skills/browser-qa/SKILL.md`, `skills/canary-watch/SKILL.md` | Adapted to the OpenCode browser tools, throwaway test accounts (no committed credentials), splash/honeypot checks, and known automation limits. |
| `.opencode/skills/honeypot-defense/SKILL.md` | `skills/security-review/SKILL.md`, `skills/agent-security-hardening/SKILL.md` (principles only) | New project-specific guide for the honeypot/honeytoken implementation. |
| `.opencode/commands/verify.md`, `.opencode/commands/security-check.md` | `.opencode/commands/verify.md`, `.opencode/commands/security.md` | Rewritten without `npx`, without ECC custom agents, and without ECC's fixed 80% coverage gate (this repo has no coverage tooling). |

The full MIT license and copyright notice for ECC are kept in
`docs/third-party/ECC-LICENSE.txt`.

## What was intentionally not adopted

- **Install scripts, hooks, and plugins** (`install.sh`, `install.ps1`,
  `.opencode/plugins/*`, AgentShield packages). Reviewing and running code from
  another repository's installer is outside this project's trust boundary.
- **The full skill/agent/command catalog** (hundreds of language and framework
  entries). Only the four skills and two commands relevant to this codebase were
  adapted.
- **Instinct/continuous-learning storage** under `~/.local/share` — no hooks are
  installed, so nothing would observe sessions.
- **ECC's TypeScript/Python-heavy conventions** that conflict with this repo's
  Next.js 13.5 + PowerShell 5 environment.

## Product-level ideas inspired by ECC

- **Detection-first security** (from ECC's security/agent-hardening material):
  the app now has hidden form honeypots, hidden honeytoken links, decoy
  `/api/internal/*` endpoints, a trap sink with rate limiting, a service-role
  `security_events` table migration, and `scripts/security-selfcheck.mjs`.
- **Verification-first workflow**: every change is checked with types, lint, the
  security self-check, production build, and a browser pass, with unverified
  paths reported explicitly.

See `.opencode/skills/honeypot-defense/SKILL.md` for the honeypot architecture.
