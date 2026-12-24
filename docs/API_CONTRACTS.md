# ExamMind AI — API Contracts

Existing + proposed contracts. Every mutating route requires a Bearer token (Supabase session) verified server-side via `requireUser()`.

## 1. Existing contracts (current behavior)

### POST /api/ask
**Request**: `{ question: string; documentIds: string[]; answerLength?: 'short'|'medium'|'long' (default 'medium'); knowledgeMode?: 'strict'|'study' (default 'strict') }`
**Response 200**: `ChatMessage` (id, role:'assistant', content, status:'answered'|'not_found', citations: Citation[], verification, answerLength, knowledgeMode, marks?, isExternalKnowledge, createdAt)
**Response 400/401/429/500**: `{ error: string }`
**Auth**: `requireUser` + `consume_ai_credit(30)`
**Retrieval**: vector search (`match_document_chunks`, 768-d local embeddings) first; keyword `rankPages` fills gaps or replaces it when the vector migration is absent. Response header `X-ExamMind-Retrieval: vector | hybrid | keyword` reports which path grounded the answer.
**Side effects**: none (client persists via chat-store)

### POST /api/generate
**Request**: `{ kind: GenerateKind; documentIds: string[]; count?: number; durationMinutes?: number; marks?: number; topic?: string }`
**Validation**: Zod (2026-12). `documentIds` must be 1–10 UUIDs; `count` 1–20; `durationMinutes` 5–180; `marks` 1–20; `topic` required for `questionvariations` and `topicintelligence`.
**Response 200**: kind-dependent JSON (see below)
**Response 400/401/429/500**: `{ error: string }`

`GenerateKind = 'mcq' | 'flashcards' | 'mock' | 'written' | 'formulas' | 'pyq' | 'viva' | 'smartnotes' | 'topicmap' | 'questionvariations' | 'topicintelligence'`

| kind | response |
|---|---|
| mcq | `{ id, title, documentIds, questions: [{ id, question, options: [{id,label,text}], correctOptionId, explanation, pageNumber, documentName, difficulty, topic }], createdAt }` |
| flashcards | `{ id, title, documentIds, cards: [{ id, front, back, pageNumber, documentName, topic }], createdAt }` |
| mock | `{ id, title, documentIds, questions: [{ id, question, type: 'mcq'|'short'|'long', options?, correctOptionId?, modelAnswer?, marks, pageNumber, documentName, topic }], durationMinutes, totalMarks, createdAt }` |
| written | `[{ id, marks, question, topic, modelAnswer, answerStructure, suggestedLength, pageNumber, documentName }]` |
| formulas | `{ formulas: [{ id, formula, name, subject, topic, explanation, pageNumber, documentName }], definitions: [{ id, term, definition, subject, topic, pageNumber, documentName }] }` |
| pyq | `{ topics: [{ topic, frequency, notes }], summary }` |
| viva | `{ question, keyPoints: string[] }` |
| smartnotes | `{ documentId, documentName, notes: [{ id, type, title, content, topic, pageNumber, documentName, chapter }] }` |
| topicmap | `{ documentId, documentName, subject, totalChapters, totalTopics, totalSubtopics, formulasCount, definitionsCount, topics: [{ id, name, importance, pageRange, coverage, pyqFrequency, conceptDepth, subtopics: [{ id, name, importance, pageCount }], questionPatterns }] }` |
| questionvariations | `[{ id, pattern, patternLabel, question, marks, modelAnswer, answerStructure, pageNumber, documentName }]` |
| topicintelligence | `{ topicName, chapter, importance, mastery: number|null, masteryAttempts, description, keyConcepts, formulas, definitions, smartNotes, flashcards, writtenQuestions }` |

**Generated-output validation**:
- `mcq`: each question is parsed with Zod, option ids must be unique, `correctOptionId` must match an option, duplicates are removed. The set is persisted to `mcq_sets`, `mcq_questions`, and `mcq_set_documents`; returned ids are database UUIDs.
- `flashcards`: each card is parsed with Zod and duplicate fronts are removed. The set is persisted to `flashcard_sets`, `flashcards`, and `flashcard_set_documents`.

**Side effects**: MCQ/flashcard sets are persisted server-side. The client records real practice:
- MCQ submits insert rows into `mcq_attempts` with `mcq_question_id` when the question is persisted (`recordMCQAttempts`).
- Flashcard reviews upsert `flashcard_progress` (simplified SM-2 interval/ease/next review) via `reviewFlashcard`.
- Mock-test completion inserts `mock_tests`, `mock_test_questions`, `mock_test_documents`, and `test_results` (`recordMockTestResult`).
- Written grading updates `performance_stats.written_avg_score` / `written_attempts` on an 8-mark scale (`recordWrittenGrade`).

### GET /api/health
**Auth**: Bearer token (any authenticated user)
**Response 200**:
```json
{
  "ok": true,
  "ai": {
    "provider": "ollama|openai|gemini|pollinations",
    "label": "Ollama (local, keyless)",
    "model": "qwen2.5-coder:7b",
    "local": true,
    "keyRequired": false,
    "baseHost": "127.0.0.1:11434",
    "reachable": true,
    "detail": null
  },
  "embeddings": {
    "id": "local-hash",
    "label": "Local lexical embeddings",
    "model": "hashed word/char n-grams",
    "storageId": "local-hash-v1-768",
    "dimensions": 768,
    "local": true,
    "keyless": true,
    "method": "lexical-feature-hashing",
    "vectorStoreAvailable": false,
    "vectorStoreDetail": "Apply migration ... to enable semantic retrieval."
  },
  "aiProviderConfigured": true,
  "aiModel": "qwen2.5-coder:7b",
  "time": "..."
}
```
**Notes**: probes the configured provider and the optional `document_chunks` table. Never returns keys. `vectorStoreAvailable: false` is expected until the migration is applied; keyword retrieval still works.

### POST /api/grade
**Request**: `{ question?: string; modelAnswer?: string; studentAnswer: string; marks?: number }`
**Validation**: Zod; `studentAnswer` 1–20k chars, `marks` 1–20 (default 4).
**Response 200**: `{ score: number (0..marks), feedback: string, maxMarks: number }`

### POST /api/viva
**Request**: `{ question: string; keyPoints?: string[]; transcript: string }`
**Validation**: Zod; question 1–4k chars, transcript 1–20k chars, max 50 key points.
**Response 200**: `{ score: number (0–10), feedback: string, smile: boolean }`

## 2. Implemented module routes (2026-12-15)

### POST /api/library/assistant
**Request**: `{ question: string (3–1000) }`
**Response 200**: `{ answer: string, recommendations: [{ resource: LibraryResourceMetadata, reason: string }], catalogSize: number }`
**Auth**: Bearer; daily AI credit
**Data scope**: loads at most 40 catalog rows through the caller's RLS session (public approved resources + their own private rows). Recommendations are metadata-only; no external page content is fetched.
**Errors**: `400` empty catalog/question, `401`, `429`, `503` migration not applied, `500` provider failure.

### POST /api/dsa/mentor
**Request**: `{ problemId: uuid, question: string (3–1000), code?: string (max 12,000) }`
**Response 200**: `{ feedback: string }`
**Auth**: Bearer; daily AI credit
**Data scope**: loads one active `dsa_problems` row through RLS. The mentor sees the problem, sample I/O, hint, question, and current editor code. It never runs the code.
**Errors**: `400`, `401`, `404`, `429`, `503` migration not applied, `500` provider failure.

### E-Library and DSA CRUD
List/search/create/bookmark/progress/notes operations currently go directly from the browser to Supabase under RLS (`lib/library-store.ts`, `lib/dsa-store.ts`), not through custom CRUD routes. This avoids duplicating authorization logic. The AI routes above are the server-side operations.

## 3. Proposed contracts (new)

### POST /api/documents/ingest (new — server-side upload)
**Request**: `{ filename: string; category: Category; subject: string; file: base64|multipart }`
**Response 200**: `{ documentId, status: 'PROCESSING' }`
**Auth**: Bearer; ownership derived from session (not from request)
**Side effects**: Supabase Storage upload (private) → `documents` row → `document_processing_jobs` row

### GET /api/documents/[id]/status
**Response 200**: `{ status, errorMessage, pageCount, chunksCount, embeddingsCount }`

### POST /api/documents/[id]/retry
**Response 200**: `{ status: 'PROCESSING' }`

### GET /api/library/search
**Query**: `{ q, subject, topic, author, exam, year, type, sort, limit, cursor }`
**Response 200**: `{ items: LibraryResource[], nextCursor, totalCount }`

### GET /api/library/resources/[id]
**Response 200**: full resource + chapters + bookmark state

### POST /api/library/resources/[id]/annotations
**Request**: `{ pageNumber?, text, note? }`
**Response 200**: `{ id, createdAt }`

### GET /api/community/[slug]/leaderboard?week=YYYY-Www
**Response 200**: `{ weekStart, weekEnd, criteria, entries: [{ userId, displayName, level, points, tier }], rankChanges }`

### GET /api/community/[slug]/chat/channels
**Response 200**: `{ channels: [{ id, name, type, lastMessageAt, unreadCount }] }`

### GET /api/community/[slug]/chat/channels/[channelId]/messages?cursor=
**Response 200**: `{ messages: [...], nextCursor }`

### POST /api/dsa/progress
**Status**: not implemented as a route. The current client writes `dsa_progress` directly under owner-scoped RLS. A server-validated points ledger is planned with the community module.
**Request**: `{ problemId, status: 'attempted'|'solved'|'revision_needed', timeSpentSeconds, difficulty }`
**Side effects**: server-validated points ledger; week boundary; duplicate-award prevention (`UNIQUE(event_id)`)

### GET /api/welcome/today
**Response 200**: `{ greeting, name, streak, pendingTasks, weeklyChallengeProgress, nextTopic, unansweredReplies, classroomInvitations }`

### POST /api/welcome/preferences
**Request**: `{ enabled, animationsEnabled, showDailyGoal, showStreak, ... }`
**Response 200**: `{ ok: true }`

### POST /api/tutor/room
**Auth**: Bearer token. **Validation**: Zod (`roomId`, `message` 1–2000 chars, optional `authorName`, optional bounded `local` context when broadcast tables are not present).
**Request**: `{ roomId, message, authorName?, local?: { title, topic?, documentIds?: uuid[<=5], history?: [{ authorKind?, authorName?, content } <=12] } }`
**Behavior**: Reads the room and recent messages under RLS when `tutor_rooms` exists; otherwise uses the caller-supplied `local` room context and writes nothing to the database. Optionally ranks excerpts from the room's reference documents, consumes an AI credit (`consume_ai_credit(30)`), and asks the tutor for a markdown reply.
**Response 200**: `{ reply: string, persisted: boolean }` (`persisted` is false for local-context requests or if the AI reply row could not be stored).
**Errors**: `400` validation, `401` unauthenticated, `403`/`404` room not visible, `429` daily AI limit, `500` AI failure.

### POST /api/voice/transcribe
**Auth**: Bearer token. **Body**: raw mono 16 kHz Float32 PCM audio (0.2–60 seconds), `Content-Type: application/octet-stream`; optional `?lang=en|hi`.
**Behavior**: Transcribes the recording on the server with a local Whisper ONNX model (`onnx-community/whisper-tiny`, cached under `~/.cache/exammind-whisper`; override with `WHISPER_MODEL` / `WHISPER_CACHE_DIR`). Consumes an AI credit. Audio is not sent to a third-party speech service.
**Response 200**: `{ text: string, language: 'en' | 'hi' }`.
**Errors**: `400` missing/too-short audio, `401` unauthenticated, `413` over 60 seconds, `429` daily AI limit, `500` transcription failure.

### POST /api/learn
**Auth**: Bearer token. **Validation**: Zod (`mode: 'topics' | 'qa'`, `documentIds` 1–5 uuids; `qa` also requires `topic` and `marks` ∈ {2,4,8}).
**Behavior**: `topics` mode samples the owned completed documents across their pages and returns the topics actually present (title, summary, importance, page numbers). `qa` mode ranks pages for the topic, then writes one exam question plus a model answer for the marks band (2 = short points; 4 = definition + 4 points + example + small flowchart; 8 = Introduction/Explanation/Diagram/Example/Conclusion + exactly one Mermaid flowchart + exam tip). If a 4/8-mark answer comes back without a Mermaid block, the server retries once with an explicit diagram instruction. Consumes an AI credit.
**Response 200 (topics)**: `{ topics: [{ title, summary, importance, pageNumbers }] }`.
**Response 200 (qa)**: `{ topic, marks, question, answer, citations }`.
**Errors**: `400` validation / no readable text, `401` unauthenticated, `422` no topics found, `429` daily AI limit, `500`/`502` AI failure.

## 4. Authorization model (every route)

- **Bearer token** required; `requireUser()` verifies the session and returns `{ client, user, error, profile }`.
- **Ownership** derived from the session (`user.id`), never from the request body.
- **Community tables**: membership verified via `community_members` before any read/write.
- **Admin RPCs**: `is_admin()` / `is_super_admin()` (SECURITY DEFINER).

## 5. Error model

- `401` — no session / disabled account
- `400` — validation error; the body always contains `{ error: string, issues?: [{ field, message }] }`
- `403` — authenticated but not authorized
- `404` — resource not found (without leaking existence of other users' resources)
- `409` — conflict (e.g. duplicate submission)
- `429` — daily AI credit exhausted
- `503` — required additive migration has not been applied
- `500` — safe, generic error; never leak internals

## 6. Rate limiting

- Existing: `consume_ai_credit(30)` — per-user daily AI budget (including the E-Library assistant and DSA mentor).
- If `consume_ai_credit` is not installed yet (repair migration not applied), AI routes still serve the request and return `X-ExamMind-Credit: unavailable` instead of failing. Apply `20261215170000_repair_base_schema.sql` to enforce the budget.
- Page text reads use `document_pages` and fall back to `document_chunks` when the page table is missing; `POST /api/ask` reports the retrieval path in `X-ExamMind-Retrieval`.
- `document_chunks` itself may exist without `embedding` / `embedding_model` / `token_count`. In that case ingestion stores text-only chunks (`vector.status = 'text'`), semantic search is reported as unavailable by `GET /api/health`, and answers come from keyword ranking over the stored pages.
- DSA code execution is client-side and does not consume server capacity; the browser enforces a 3-second timeout.
- New: per-route rate limit on mutating routes; document ingestion capped by the shared file-size limit (2 GB, see `lib/upload-limits.ts`) and the page-count cap (500).
