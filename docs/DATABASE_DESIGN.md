# ExamMind AI — Database Design

This document lists the current schema (real migrations in `supabase/migrations/`), the design gaps, and the new tables proposed by the master spec.

## 1. Existing schema (5 applied migrations + 3 pending module migrations)

### `20260917092025_initial_schema.sql` (20 tables)
All tables: `user_id uuid NOT NULL DEFAULT auth.uid()` → `auth.users(id) ON DELETE CASCADE`, RLS enabled, owner-scoped CRUD policies.

| Table | Payload |
|---|---|
| documents | id, user_id, filename, file_size, page_count, document_type, status (`PROCESSING`/`COMPLETED`/`FAILED`), category (`TEXTBOOK`/`NOTES`/`PYQ`/`REFERENCE`/`RESEARCH`/`FORMULA`/`OTHER`), subject, error_message, created_at, processed_at |
| conversations | id, user_id, title, created_at, updated_at |
| conversation_documents | conversation_id + document_id (PK both) |
| messages | id, conversation_id, user_id, role ('user'/'assistant'), content, status, verification, answer_length, knowledge_mode, marks, is_external_knowledge, created_at |
| citations | id, message_id, document_id?, document_name, chunk_id, page_number, claim, snippet, relevance_score |
| mcq_sets / mcq_set_documents / mcq_questions / mcq_attempts | generated MCQs + attempts |
| flashcard_sets / flashcard_set_documents / flashcards / flashcard_progress | generated cards + SM-2 progress |
| mock_tests / mock_test_documents / mock_test_questions / test_results | timed exams + results |
| topic_maps / topic_nodes / subtopics | topic maps (never written today) |
| written_questions | generated written questions |
| formula_entries / definition_entries | formulas + definitions |
| performance_stats | 1:1 per user, UNIQUE(user_id) — never written today |

### `20260917094029_add_exam_profiles.sql`
`exam_profiles` (name, education_level, class_or_degree, subject, total_marks, duration_minutes, marks_distribution jsonb, difficulty_distribution jsonb, language, question_types text[], is_active, created_at) + `user_exam_selection` (UNIQUE user_id).

### `20260918180532_add_profiles_and_superadmin.sql`
- `profiles` (id → auth.users, email, role CHECK IN ('SUPER_ADMIN','ADMIN','USER'), status CHECK IN ('active','disabled','banned'), created_at, updated_at). SELECT own or admin; INSERT/UPDATE/DELETE SUPER_ADMIN only.
- `is_super_admin()`, `is_admin()` (SECURITY DEFINER).
- `audit_logs` (id, actor_id → auth.users ON DELETE SET NULL, action, target_id, target_type, result, metadata jsonb, request_id, created_at). SELECT SUPER_ADMIN only; **INSERT `WITH CHECK (true)` for any authenticated user (later fixed)**.
- Seeds a SUPER_ADMIN account with a hardcoded password (credential material deliberately not reproduced here). **Treat as compromised.**

### `20260918181020_add_full_name_to_profiles.sql`
Adds `profiles.full_name text`.

### `20261214163000_security_pdf_and_admin.sql`
- `handle_new_user()` trigger on `auth.users` (SECURITY DEFINER) → creates profile on signup.
- `profiles.language` (en/hi) + `set_own_language()` RPC.
- Drops the open audit-log INSERT policy; adds `write_audit_log()` SECURITY DEFINER (admin-only).
- `get_platform_stats()` SECURITY DEFINER (admin-only): totalUsers, activeUsers, bannedUsers, totalDocuments, totalExamProfiles, totalMockTests, auditLogCount.
- `set_profile_status()` SECURITY DEFINER (SUPER_ADMIN only, cannot change self).
- `document_pages` (id, document_id → documents ON DELETE CASCADE, page_number, content; UNIQUE(document_id, page_number)) — RLS owner-scoped. **No UPDATE.**
- `ai_daily_usage` (user_id, usage_date; PK(user_id, usage_date)) + `consume_ai_credit(p_limit DEFAULT 30)` SECURITY DEFINER → returns remaining or -1.
- `exam_profiles.exam_date date`.
- `flashcard_progress` SM-2 columns: interval_days, ease, next_review_at.

### `20261215110000_vector_document_chunks.sql` (created, **not applied**)
- `document_chunks` (id, document_id → documents ON DELETE CASCADE, page_number, chunk_index, content, token_count, embedding_model, `embedding vector(768)`, created_at; UNIQUE(document_id, page_number, chunk_index)).
- HNSW cosine index `idx_document_chunks_embedding_hnsw`; owner index on `document_id`.
- RLS: SELECT/INSERT/DELETE only when the parent document belongs to `auth.uid()`.
- `match_document_chunks(p_query_embedding vector(768), p_document_ids uuid[], p_embedding_model text, p_match_count int)` — `SECURITY INVOKER`, `STABLE`, search path `public, extensions`; returns cosine similarity over owner-scoped chunks and joins `documents` for the filename.
- Additive only; no existing rows/tables are changed. Application requires approval and review.

### `20261215130000_library.sql` (created, **not applied**)
- `library_categories` (id, name, slug, description, icon) — authenticated read-only.
- `library_resources` (id, created_by?, title, description, url http(s)-only, resource_type, subject, author, year, exam, tags, category_id?, is_public, is_approved, timestamps, generated `search_vector`). GIN full-text index; filters by category/subject/type.
- RLS: public approved rows + the caller's own private rows. INSERT/UPDATE force `is_public=false` and `is_approved=false`; only an admin can publish through `approve_library_resource(uuid, boolean)` (SECURITY DEFINER, `is_admin()` gate).
- `library_bookmarks` (user_id, resource_id, PK both); `library_reading_progress` (user_id, resource_id, status `not_started`/`reading`/`completed`, percent, last_position, UNIQUE pair); `library_annotations` (user_id, resource_id, page_number?, quote?, note, timestamps).
- Owner-scoped RLS on all three; bookmark/progress/note writes also require that the referenced resource is visible to the caller.
- Seeds 5 categories and 5 verified public links (Khan Academy, NPTEL, MIT OCW, OpenStax, NCERT). No book/PDF content is stored.
- `set_library_updated_at()` trigger function is shared by later modules.

### `20261215140000_dsa_centre.sql` (created, **not applied**; depends on the library migration)
- `dsa_topics` (name, slug, description, sort_order) — authenticated read-only.
- `dsa_problems` (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, source_label, sort_order, is_active). Seeds 12 original ExamMind problems; no third-party problem text.
- `dsa_progress` (user_id, problem_id, status `not_started`/`attempted`/`solved`/`revisit`, notes, last_code, language `javascript`, timestamps, PK user+problem).
- Owner-scoped RLS on progress; topics/problems have SELECT-only policies. `dsa_progress.updated_at` trigger uses `public.set_library_updated_at()`.
- No submissions table: runs are client-side only. A future server runner would need its own isolated service and persistence decision.

## 2. Current gaps

- **Storage/files bytes** — original PDFs are not uploaded; only extracted `document_pages` text.
- **Vector migration not applied** — `document_chunks` and the retrieval RPC exist in the migration file only; runtime falls back to keyword retrieval.
- **No server-side ingestion worker** — extraction/indexing run in the browser tab; no `document_processing_jobs`.
- **No neural embeddings** — embeddings are local lexical feature hashing (768-d); no external embedding provider yet.
- **No `pyq_questions`** — PYQ analysis is an AI call with no storage.
- **No `learning_attempts`, `topic_mastery`, `study_plans`**.
- **No ai_usage_logs** — daily usage is a counter, not a log.
- **E-Library and DSA schemas are pending** — files exist, but no tables until the user applies them.
- **No community, welcome, study_activity_events, or E-Library collections tables.**
- **No server-side DSA runner** — the JavaScript sandbox is browser-only; Python/C++ are unavailable.

## 3. Proposed migrations (incremental, reversible)

Candidate tables from the spec (§35), renamed to fit the existing `exam_* ` naming convention:

- `library_collections` + `library_collection_items` (the base catalog/bookmark/progress/annotation tables are in the pending library migration)
- `community_resources` (with community_id, contributor attribution, moderator status, version history, ratings)
- `community_levels`, `community_points_ledger`, `community_weekly_scores`, `community_daily_scores` (aggregates)
- `community_chat_channels`, `community_chat_messages`, `community_chat_reactions`
- `community_challenges` + `community_challenge_participants`
- `community_achievements` + `student_achievements`
- `student_dsa_profiles` (per-user DSA state), `dsa_submissions` (only if a server runner is approved), `dsa_challenge_participants` (base topics/problems/progress are in the pending DSA migration)
- `welcome_preferences`
- `study_activity_events` (single event log with `event_type` + `metadata` jsonb — powers leaderboards, mastery, streaks)
- `document_processing_jobs` (id, document_id, status, attempts, error, started_at, finished_at)
- `document_processing_jobs` + private Storage bucket + `documents.storage_path` for raw PDFs
- optional neural `document_embeddings` table if the embedding space changes from the current `document_chunks.embedding_model` tag

**Rules for all new migrations**:
- All tables owner-scoped RLS; community tables scoped to community membership; admin via SECURITY DEFINER RPCs.
- Foreign keys to existing tables; indexes on owner columns; `UNIQUE(user_id, ...)` where natural.
- `study_activity_events` append-only with hash-chained or monotonic `event_id` (prevents duplicate awards).
- Point awards: ledger tables with `event_id UNIQUE` (no duplicate awards), `server_computed_score` — never client-supplied.
- Don't store PII beyond need (no client IP, no user-agent in analytics tables).

## 4. Known weaknesses to fix
- `audit_logs` INSERT gap — fixed by `20261214163000` only if applied; verify before production.
- Seeded admin password — rotation required; not removable by migration without approval.
- `document_pages` has no UPDATE policy (immutable) — fine; deletion flows through FK.
- `citations` has no UPDATE policy — immutable; fine.
- `flashcard_progress` SM-2 columns are written by `recordFlashcardReview` (simplified SM-2); verify the update policy is present before relying on it.
- `performance_stats` is written by written-grade recording; MCQ/mock accuracy is computed on read from real attempt rows.

## 5. Time zones / weekly boundaries

Weekly leaderboards must be computed against a consistent timezone. Use `timezone('Asia/Kolkata', now())` — but make this configurable (`profiles.timezone` or default). Week boundaries: Monday 00:00 local time. All weekly computations must belong to a single `week_start`/`week_end` in UTC.
