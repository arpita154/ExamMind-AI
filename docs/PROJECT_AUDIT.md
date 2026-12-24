# ExamMind AI — Project Audit (Phase 0)

Audit date: 2026-12-15
Scope: entire repository at `C:\Users\Danish\Documents\Default Project` (Next.js 13.5, React 18, TypeScript, Tailwind, Supabase, Google Gemini).

> Secrets policy: this report never prints API keys, passwords, tokens or hashes. Env var **names** are listed only. If you have previously committed `.env`, treat the values as compromised and rotate them — see `docs/SECURITY_REVIEW.md`.

## 1. Executive summary

ExamMind AI is a Next.js 13 App Router application with Supabase (Postgres + Auth + RLS) and Google Gemini (`gemini-2.0-flash`) as the AI provider. The architecture is fundamentally sound: **real auth, real server-side API routes, RLS-protected tables, a real PDF text-extraction pipeline, and a grounded (page-based) retrieval flow are all in place**. The biggest problem is that a large part of the **frontend surface presents hardcoded sample data as if it were real**, and half of `lib/api.ts` silently falls back to a canned physics/chemistry answer bank when the real API fails. That is the single most important thing to fix before anything else.

Net assessment: the app is **a promising skeleton with honest infrastructure underneath a dishonest surface**.

## 2. Feature-by-feature classification

### Real (works, but with caveats)
| Feature | Where | Notes |
|---|---|---|
| Signup / signin | `app/signup/page.tsx`, `app/signin/page.tsx` | Supabase Auth; profile created by DB trigger `handle_new_user`. No email verification. |
| Auth guard | `components/AuthProvider.tsx` | Client-side only redirect. Data is protected by RLS, but page-level protection has no server middleware. |
| Document upload & extraction | `lib/document-store.ts`, `lib/extract-pdf.ts`, `components/PdfUploader.tsx` | Inserts `documents` row, extracts text client-side with `pdfjs-dist`, writes `document_pages` in batches of 40, marks COMPLETED, fails closed on scanned/empty PDFs. **Does not execute server-side, does not use Supabase Storage, does not create chunks or embeddings, does not use the server-side Gemini pipeline for extraction.** Worker is fetched from unpkg CDN (fragile offline). No file size/type validation. |
| Grounded AI tutor (chat) | `app/chat/page.tsx`, `app/api/ask/route.ts`, `lib/search-pages.ts` | Real Gemini call, real `rankPages` retrieval, real citations, real conversation persistence (`lib/chat-store.ts`). Strict mode returns a canned "not found" message (no hallucinated answer) — this is the one deliberate hardcoded string. |
| AI generation (MCQ/Flashcards/Mock/Written/Formulas/PYQ/Viva) | `app/api/generate/route.ts` | Real Gemini calls through a single route. Per-kind prompts, answer validation is weak (no schema validation of the JSON, no verification that MCQs have exactly one correct option, etc.). |
| Written-answer grading | `app/api/grade/route.ts` + `components/written-exam` flow | Real Gemini call, clamped 0..marks. No rubric-based criterion scoring. |
| Admin panel (auth + data) | `app/admin/*`, `app/api/*` RPCs | `get_platform_stats` / `set_profile_status` are SECURITY DEFINER RPCs gated by `is_admin()` / `is_super_admin()`. Real. But the **admin pages also display static fake cards** (0 requests, $0.00, "healthy", all "Enabled" flags). |
| Dashboard | `app/dashboard/page.tsx` | Real Supabase reads (exam profile, doc count). Static quick-action links are fine. |
| Documents list | `app/documents/page.tsx` | Real (`listDocuments`), real delete (`removeDocument`). |
| Exam profiles | `app/exam-profile/page.tsx` | Real CRUD. |
| PYQ analysis | `app/pyq-analysis/page.tsx` | Real documents + `POST /api/generate {kind:'pyq'}`. |
| Tutor (viva) | `app/tutor/page.tsx` | Real question generation + `/api/viva` scoring. |

### Mock / simulated / broken (must be replaced)
| Feature | Where | What it does |
|---|---|---|
| `getDocument(id)` | `lib/api.ts:246` | Only searches the 4 hardcoded `mockDocuments`; never the DB. Returns null for real document ids. **Dead path.** |
| `getConversations()` | `lib/api.ts:251` | Returns 2 hardcoded conversations; ignores Supabase. **Dead path** (chat uses `chat-store.ts`). |
| `getConversationMessages(id)` | `lib/api.ts:288` | **Always returns `[]`** regardless of id. **Broken stub.** |
| `getTopicMap(docId)` | `lib/api.ts:600` | Hardcoded physics topic map (4 chapters, 28 subtopics, fake counts) — **ignores its `docId` argument**. `/topic-map` page renders as if it were real. |
| `getQuestionVariations(topicId)` | `lib/api.ts:678` | 8 hardcoded canned variations; ignores `topicId`. |
| `getPerformanceData()` | `lib/api.ts:995` | **100% hardcoded** (426 questions, 80% acc, topic table, recent activity). `/performance` page presents this as the user's real performance. **Critical.** |
| `getSmartNotes(docId)` | `lib/api.ts:1024` | 10 hardcoded notes (Newton, escape velocity…); ignores `docId`. |
| `getVideoRecommendations(topic)` | `lib/api.ts:1137` | 3 hardcoded YouTube embeds with fabricated "relevanceScore". |
| `getTopicIntelligence(topicId)` | `lib/api.ts:1185` | One hardcoded Newton's Laws object. |
| `getProcessingSteps()` | `lib/api.ts` (UI helper) | Static 6-step pending list (UI helper — acceptable as skeleton but implies processing that never happens). |
| Generator fallbacks in `lib/api.ts` | e.g. `generateMCQs`, `generateFlashcards`, `generateMockTest`, `generateWrittenQuestions`, `getFormulaBank` | try real API, **then silently swallow the error (`catch { await delay(400) }`) and return a hardcoded physics/chemistry answer bank** — the user sees plausible content and cannot tell it did not come from their document. **Silent fake data in production.** |
| `/admin` static cards | `app/admin/page.tsx` | "AI Usage" 0 requests / $0.00, "System Health" all healthy, "Feature Flags" all enabled — all hardcoded. Only `get_platform_stats()` stats are real. |

### Partially functional
| Feature | Where | Notes |
|---|---|---|
| Chat persistence | `lib/chat-store.ts` ↔ `app/api/ask` | Real. `saveConversation` only links documents whose ids match a UUID regex (mock ids are silently dropped). Conversations from the **real** path work end to end. |
| Performance analytics | `/performance` | Mock (see above). `performance_stats` table exists in the DB but is never written. |
| Study plan | `app/study-plan/page.tsx` | Real reads but falls back to fabricated 21-day plan when `performance_stats` is empty → looks real. |
| Flashcards | `/flashcards` | Real path + silent mock fallback. `flashcard_progress` SM-2 columns exist but are never written. |
| Mock test | `/mock-test` | Real path + silent mock fallback. Results are not persisted (`test_results` table unused). |
| Document viewer/upload UI | `PdfUploader`, `PdfViewer` | Upload is real; viewer is client-side (no server-side page count source except `document_pages`). |

## 3. Critical findings — ranked by severity

These are the top items that block "real AI product" status.

1. **Silent mock fallbacks in the frontend** (`lib/api.ts`). Any failure of `/api/generate` (missing key, daily limit, 429, network, malformed JSON) is swallowed and replaced with hardcoded physics/chemistry content. This is the single most serious integrity bug in the repo.
2. **`/performance` and `/topic-map` and `/smart-notes` and `/topic-intelligence` and `/videos` display hardcoded data as the user's data.**
3. **Seeded super admin account** — migration `20260918180532_add_profiles_and_superadmin.sql` contains a DO block that seeds a SUPER_ADMIN account with a hardcoded password. The password material is intentionally not printed here; it is visible in the repo and must be treated as compromised. **Rotation is required.**
4. **`audit_logs` open INSERT policy** — in `20260918180532_add_profiles_and_superadmin.sql` the INSERT policy is `WITH CHECK (true)` for any authenticated user (forgeable audit rows). It is fixed by `20261214163000_security_pdf_and_admin.sql`, but only if that migration is actually applied.
5. **No server-side auth gate for pages** — protection is client-side (`AuthProvider` effect) plus RLS. Middleware/edge gate is absent. API routes use `requireUser` (good) but page-level protection relies on client redirects.
6. **`.env` present in repo working tree** — `.env` is not git-ignored incorrectly (see SECURITY_REVIEW), but `.env` carries real public Supabase keys; that is expected for `NEXT_PUBLIC_*`, but `GEMINI_API_KEY` must never live there. `.env.example` exists and is correct.
7. **No `GEMINI_API_KEY` in environment** — AI routes will fail with "GEMINI_API_KEY is not set". Graceful unavailable-provider state required (already partly implemented through throws) but the frontend silently swallows it.
8. **`eslint.ignoreDuringBuilds: true`** in `next.config.js` — all lint errors hidden.
9. **No embedding / chunking / vector storage** — `document_pages` stores raw text only; retrieval is keyword/substring matching (`rankPages`). The spec's first milestone (PDF → extraction → chunking → embedding → vector storage → retrieval → AI response → citations → saved conversation) is not achievable with the current pipeline.
10. **No real PDF storage** — documents live only as DB rows of extracted text; original files are never uploaded to Supabase Storage.
11. **No test suite** — zero test files in the repo.
12. **`pdfjs-dist` worker loaded from unpkg CDN** (`lib/extract-pdf.ts`) — breaks offline or on locked-down networks; `pdfjs-dist` 3.11.174 is old.
13. **`next.config.js` has no security headers** — ad-hoc webpack canvas alias, `images.unoptimized`.
14. **`pdfjs-dist` / Next 13.5.6 EOL** — 13.5.x line is overdue for upgrades (security patches); dependency hygiene needed.
15. **`.bolt/prompt`, `.bolt/config.json`** — Bolt.new leftovers (harmless but should be cleaned up).
16. **README.md / SETUP.md** — minimal, no real setup instructions; README says "collge-project".

## 4. Backend / API surface

| Route | Method | Real? | Notes |
|---|---|---|---|
| `/api/ask` | POST | Real (Gemini + `rankPages` + citations) | Strict-mode canned "not found" message is the only hardcoded string. |
| `/api/generate` | POST | Real (Gemini) | Kinds: `mcq`, `flashcards`, `mock`, `written`, `formulas`, `pyq`, `viva`. No schema validation. |
| `/api/grade` | POST | Real (Gemini) | Clamped score; no rubric. |
| `/api/viva` | POST | Real (Gemini) | Score 0–10, smile flag. |
| No other API routes. | — | — | Upload/ingest/delete happen via browser client (`document-store.ts`) → DB directly, not via an API route. |

## 5. Database posture (see `docs/DATABASE_DESIGN.md` for full detail)

- 20+ tables, all RLS-enabled, owner-scoped policies (good).
- 5 migrations, all incremental. The newest (`20261214163000`) closes the audit-log gap and adds `document_pages`, `ai_daily_usage`, `consume_ai_credit`, `get_platform_stats`, `set_profile_status`, `handle_new_user`, `flashcard_progress` SM-2 columns, `exam_profiles.exam_date`.
- **Missing**: no `document_chunks`, no `document_embeddings` / pgvector, no `pdf_storage` references, no `pyq_questions`, no `learning_attempts`, no `topic_mastery`, no `study_plans`, no `performance_stats` writers, no `ai_usage_logs`, no community/library/DSA/welcome tables (see §6).

## 6. Feature coverage vs the master spec (§27–37)

| Spec area | Present? | Notes |
|---|---|---|
| E-Library | No | Nothing exists in the repo. |
| Community levels / reputation | No | — |
| Community weekly leaderboard | No | — |
| Community chat | No | Only global `/chat`; no community spaces. |
| DSA learning centre | No | — |
| Community DSA challenges | No | — |
| Personalized welcome | No | Dashboard uses `fullName` only in a generic header. |
| Updated dashboard | Partial | Real data, but static layout only. |
| Database extensions (E-Library, community, DSA) | No | No migrations exist. |

## 7. Environment variables present (names only — values not printed)

- `NEXT_PUBLIC_SUPABASE_URL` — present in `.env` (public, by design).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — present in `.env` (public, by design).
- `GEMINI_API_KEY` — **absent** (required for all AI).
- `GEMINI_MODEL` — absent (defaults to `gemini-2.0-flash`).

## 8. Conclusion

The repository is real, working software hidden under a mock-heavy surface. The audit identifies ~12 mock-only exports in `lib/api.ts`, one hardcoded-content page set (`/performance`, `/topic-map`, `/smart-notes`, `/topic-intelligence`, `/videos`, `/admin` static cards), the seeded admin password, the missing embedding/vector layer, no tests, no server-side page protection, lint disabled during builds, and no AI provider key.
