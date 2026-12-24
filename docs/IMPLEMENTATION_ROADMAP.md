# ExamMind AI — Implementation Roadmap

This roadmap merges the master spec (§17, §36) with the additional feature spec (§27–37). It is ordered by **value and dependency**, and is conservative about what can be done without external approvals (production migrations, API keys, external paid services).

## Phase order

### PHASE 0 — Audit (✅ done)
Deliverables: `docs/PROJECT_AUDIT.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_DESIGN.md`, `docs/API_CONTRACTS.md`, `docs/IMPLEMENTATION_ROADMAP.md`, `docs/SECURITY_REVIEW.md`.

### PHASE 1 — Security, authentication, database foundation, real API layer
**Goal**: kill silent mocks, harden the API layer, add server-side gates.

1. **Env validation** (`lib/env.ts`) — fail loudly with missing-var errors; no silent defaults.
2. **Remove silent mocks** in `lib/api.ts`:
   - `getDocument` → real `getDocument` via DB.
   - `getConversations` / `getConversationMessages` → real chat-store.
   - `getTopicMap`, `getQuestionVariations`, `getSmartNotes`, `getTopicIntelligence`, `getPerformanceData` → either real implementations or removed with page-level "coming soon / not available" states — **never** hardcoded content presented as real.
   - `getVideoRecommendations` → real external link generation (YouTube search links) without fake scores; or removed.
   - Generators (`generateMCQs`, `generateFlashcards`, `generateMockTest`, `generateWrittenQuestions`, `getFormulaBank`) → **no silent fallback**; show the error state to the user.
3. **Security headers** in `next.config.js` (CSP, X-Frame-Options, Referrer-Policy, etc.).
4. **Remove `eslint.ignoreDuringBuilds`** and fix lint.
5. **Server-side auth gate** — `middleware.ts` protecting pages (defense in depth).
6. **Input validation** (Zod) on all API routes — Zod is already a dependency.
7. **Admin page static cards** — replace with real or "unavailable" states.
8. **Remove `.bolt` leftovers**; rewrite `README.md` + `SETUP.md`.

**Deliverable**: `npm run typecheck && npm run lint && npm run build` all green.

### PHASE 2 — PDF processing & document intelligence
1. Server-side upload via `/api/documents/ingest` (file type/size validation) — **remaining**.
2. Supabase Storage bucket (private) for original files; `documents.storage_path` — **remaining**.
3. Server-side extraction (PyMuPDF equivalent via `pdfjs-dist` in Node — currently browser-only; replace with a Node worker) — **remaining**.
4. ✅ `document_chunks` (pgvector) — page-aware chunking with overlap, keyless local 768-d embeddings, model-tagged vectors. Migration file created: `20261215110000_vector_document_chunks.sql`. **Not applied to production; requires review/approval.**
5. `document_processing_jobs` with status/retries — **remaining**.
6. ✅ Hybrid retrieval (vector cosine + keyword `rankPages` fallback) wired into `/api/ask` with an `X-ExamMind-Retrieval` header. Active once the migration is applied; before that, keyword-only.
7. **First functional milestone**: real PDF → extraction → chunking → embedding → vector storage → user question → retrieval → AI response → verified citations → saved conversation. Code path complete; **end-to-end vector verification pending migration application**.

⚠️ **Blocked by**: production migration approval/application. No production migration is applied by this repository.

### PHASE 3 — RAG AI tutor
- ✅ Hybrid retrieval + strict/study mode; page citations; conversation persistence; prompt-injection protection on retrieved content.
- Remaining: reranking, response streaming.

### PHASE 4 — MCQ / flashcard / mock-test engines
- ✅ Persist generated sets to DB (`mcq_sets`/`mcq_questions`, `flashcard_sets`/`flashcards`); latest saved set reloads in the UI.
- ✅ MCQ validation (schema check, unique option ids, valid answer key, duplicate removal); mock-test scoring via real `test_results`.
- ✅ Flashcard review writes to `flashcard_progress` with a simplified SM-2 interval/ease schedule (3-day first success, then interval × ease; failure resets to 1 day).

### PHASE 5 — Written-answer evaluation
- Rubric-based grading (criterion-wise); structured output; never claim AI marks are official.

### PHASE 6 — Adaptive learning & mastery
- `learning_attempts`, `topic_mastery`, `performance_stats` writers; deterministic mastery algorithm; weak-topic recommendations.

### PHASE 7 — PYQ intelligence & study planner
- `pyq_questions` table + extraction; personalized study plan from real performance.

### PHASE 8 — Multimodal AI (later)
- Handwriting/OCR/vision — after core is stable.

### PHASE 9 — Testing, optimization, MVP deployment
- Unit tests (auth, upload, retrieval, mastery, RLS isolation); RAG evaluation dataset; CI.

## Additional feature modules (§27–37) — ordered by dependency

### P0 — Core
- Security, auth, RLS foundation (PHASE 1).

### P1 — E-Library & personal learning (base module implemented; migration pending)
- ✅ `library_categories`, `library_resources`, `library_bookmarks`, `library_annotations`, `library_reading_progress`; pending file `20261215130000_library.sql`.
- ✅ Reading progress, bookmarks, annotations, full-text search, private-by-default user links, admin approval RPC.
- ✅ Metadata-only AI E-Library assistant (`/api/library/assistant`) with daily AI credit.
- ✅ **Striver A2Z legal handling**: link-only catalog + original ExamMind DSA roadmap. No third-party problem text.
- Remaining: collections/collection items, admin approval UI, advanced faceted search, richer citation/compare tools over metadata.
- Note: no `library_collections` table yet.

### P1 — DSA centre (base module implemented; migration pending)
- ✅ `dsa_topics`, `dsa_problems`, `dsa_progress`; pending file `20261215140000_dsa_centre.sql`.
- ✅ Original 12-topic roadmap + 12 original problems; progress, notes, saved code.
- ✅ AI DSA mentor (`/api/dsa/mentor`) with daily AI credit.
- ✅ JavaScript-only execution in a network-denied browser iframe with a 3-second timeout.
- ⛔ Python/C++ or hidden-test execution: public Piston is whitelist-only. A self-hosted runner is a separate deployment decision; not faked.
- Remaining: topic mastery/weekly graph, DSA community challenges, optional self-hosted multi-language runner.

### P2 — Community ecosystem
- Community levels (effort vs performance) + `community_points_ledger` (server-validated)
- Community chat channels + messages (real-time)
- Community resources with approval + versioning
- Weekly leaderboard + charts (real records only)
- DSA community challenges

### P3 — Motivation & personalized experience
- Personalized welcome (name, time-aware, dismissible, motion-respecting)
- Updated dashboard (real values only)
- Weekly achievement certificates, streaks, milestones

### P4 — Offline & real-world (later)
- Nearby libraries, study places map, local events.

### P5 — Advanced AI (later)
- Humanoid tutor, voice, multimodal, AI classroom participation.

## Hard blocks / approvals required from the user

1. **Production migration approval** — every new table/index/function must be applied to the configured Supabase project with explicit sign-off. Pending, in order: `20261215110000_vector_document_chunks.sql`, `20261215130000_library.sql`, `20261215140000_dsa_centre.sql` (DSA depends on the library trigger function).
2. **AI provider** — no key is required by default: run Ollama and pull `qwen2.5-coder:7b`. A server-side key is only needed if you choose Gemini/OpenRouter/Groq instead (or Pollinations for keyless remote).
3. **Production super-admin password rotation** — the seeded account must be rotated today; migration-only fixes won't help.
4. **External paid services** — none required (local Ollama covers AI). Ask before adding any paid service.
5. **Distribution of photos/PDFs** — user-owned uploads only; public-domain sourcing for the library catalog (separate content licensing decision).
