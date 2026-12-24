# ExamMind AI — System Architecture

This document describes the current architecture, the target architecture, and the migration path between them.

## 1. Current stack

```
Browser (Next.js 13 App Router)
  ├─ Client-side React + Tailwind
  ├─ Supabase browser client (auth session + direct table reads)
  └─ fetch → /api/* (server-side)

Next.js Route Handlers (app/api/*)
  ├─ /api/ask     → requireUser → lib/vector-search.ts → lib/ai-provider.ts
  ├─ /api/generate → requireUser → validation + persistence → lib/ai-provider.ts
  ├─ /api/grade   → requireUser → lib/ai-provider.ts
  ├─ /api/viva    → requireUser → lib/ai-provider.ts
  └─ /api/health  → requireUser → provider/embedding probes (no secrets)

AI providers (lib/ai-provider.ts)
  ├─ Ollama (default, keyless, local)
  ├─ Gemini (optional key)
  ├─ OpenAI-compatible endpoints (optional key)
  └─ Pollinations (keyless remote, opt-in)

Supabase
  ├─ Auth (GoTrue) — email/password, DB trigger `handle_new_user`
  ├─ Postgres (20+ tables, RLS owner-scoped)
  ├─ Realtime (unused outside future community chat)
  └─ Storage (unused today — no bucket exists)
```

### Current data flow for an AI answer
```
user question
  → lib/ai-client.ts (Bearer token)
  → POST /api/ask
  → requireUser (JWT → profiles)
  → consume_ai_credit RPC (daily 30/user)
  → lib/vector-search.ts: embed question (768-d local) → match_document_chunks RPC
      (if the migration is applied and hits exist)
  → keyword rankPages over document_pages fills gaps / is the fallback
  → lib/ai-provider.ts (Ollama by default)
  → JSON extraction (fenced/prose tolerant, one retry) → hitsToCitations + ChatMessage
  → response header X-ExamMind-Retrieval: vector | hybrid | keyword
  → client persists via lib/chat-store.ts (conversations/messages/citations)
```

### Current ingestion flow
```
browser upload
  → documents row (PROCESSING)
  → pdfjs-dist extraction in the browser (max 500 pages)
  → document_pages rows
  → page-aware chunks (1,600 chars max, 240-char overlap)
  → 768-d local lexical embeddings (keyless, deterministic)
  → document_chunks rows (if migration applied; otherwise explicit skip warning)
  → documents.status = COMPLETED
```

### Current E-Library flow
```
/library
  → lib/library-store.ts (Supabase client, Bearer/session)
  → library_resources SELECT (public approved + own private rows under RLS)
  → search_vector full-text query + category/type filters
  → bookmarks / reading_progress / annotations (owner-scoped RLS)
  → "ask" → POST /api/library/assistant
      → requireUser + consume_ai_credit
      → load ≤40 catalog metadata rows under RLS
      → lib/ai-provider.ts (Ollama by default) → validated JSON
      → answer + recommendations (metadata only; external sites never fetched)
```

### Current DSA flow
```
/dsa
  → lib/dsa-store.ts (Supabase client, session)
  → dsa_topics / dsa_problems SELECT (read-only seeds)
  → dsa_progress (owner-scoped status/notes/last_code)
  → question → POST /api/dsa/mentor
      → requireUser + consume_ai_credit
      → load the selected problem under RLS
      → AI feedback (never claims to run code)
  → Run → lib/js-sandbox.ts
      → Blob-URL iframe, sandbox="allow-scripts", opaque origin
      → child CSP default-src 'none' + inline/blob scripts
      → user code as a module via dynamic import()
      → postMessage logs/errors → 3 s parent timeout → iframe removed
```

### What is missing vs the target
- No file bytes in storage (documents are DB-row text, max 500 pages, 20k chars each). PDFs up to 2 GB are accepted and parsed in the browser.
- No server-side ingestion worker or `document_processing_jobs` (extraction/indexing run in the upload tab)
- Vector/library/DSA migrations are not applied; semantic search and both modules need approval before use
- No neural embeddings (current embeddings are local lexical feature hashes)
- No upload validation (file type/size is checked client-side only)
- No page-protection middleware
- No server-side DSA runner; Python/C++ execution is unavailable
- No tests/CI

## 2. Target architecture

```
Browser
  ├─ React pages (real data via client SDK + /api/*)
  └─ Auth via Supabase Auth

Next.js Route Handlers — application APIs
  ├─ /api/ask, /api/generate, /api/grade, /api/viva   (existing — hardened)
  ├─ /api/library/assistant                            (implemented, metadata-only)
  ├─ /api/dsa/mentor                                   (implemented, text feedback)
  ├─ /api/documents/*                                  (new: upload, ingest, delete, status)
  ├─ /api/library/*                                    (remaining CRUD/collections; current CRUD is direct RLS)
  ├─ /api/community/*                                  (new)
  └─ /api/welcome/*                                    (new)

Supabase
  ├─ Auth (email/password; server-side profile check)
  ├─ Postgres + RLS (20+ existing tables + new migrations)
  ├─ pgvector (document_chunks + document_embeddings)
  ├─ Storage (original PDFs in a private bucket)
  └─ SECURITY DEFINER RPCs for admin/aggregation (get_platform_stats, …)

AI + retrieval modules (implemented)
  ├─ lib/ai-provider.ts  — provider resolution, chat calls, JSON extraction/retry
  ├─ lib/embeddings.ts   — keyless 768-d local lexical embeddings
  ├─ lib/chunking.ts     — page-aware overlapping chunks
  ├─ lib/document-chunks.ts — browser-side index writer (warning on missing migration)
  ├─ lib/vector-search.ts — server-side RLS-scoped cosine search + fallback signal
  └─ lib/flashcard-store.ts / lib/mcq-store.ts — persisted practice state
```

### Chunking & embedding pipeline (current)
```
client upload (client-side type/size check)
  → documents row (PROCESSING)
  → pdfjs-dist extraction in the browser
  → document_pages rows
  → chunks (1,600 chars max, 240-char overlap)
  → 768-d local embeddings (batched)
  → document_chunks (if migration applied)
  → documents status COMPLETED + explicit vector warning if skipped
```

### Retrieval pipeline (current)

```
question
  → query embedding (768-d local)
  → match_document_chunks (pgvector cosine, RLS owner-scoped, model-tagged)
  → keyword rankPages fills remaining slots / is the fallback
  → context construction with [document p.N] headers
  → LLM generation (strict vs study mode)
  → citations built from retrieved rows
```

### Retrieval pipeline (target upgrades)
```
  → query rewrite / expansion
  → full-text search (tsvector) + RRF/weighted merge
  → optional reranking (cross-encoder or LLM-based)
  → stream response (SSE) where practical
```

### RAG knowledge modes
- **Strict Document Mode** — answer only from retrieved owned documents; explicit "not found" state.
- **Study Mode** — documents + clearly labeled supplementary model knowledge.

## 3. Security architecture (target)

- Server-side auth on every API route (`requireUser` — existing).
- Middleware protecting all pages (server-side session check via Supabase cookies).
- RLS on every table (existing, to be extended to new tables).
- Server-side secret management: `AI_API_KEY` / `GEMINI_API_KEY` and **never** `NEXT_PUBLIC_` for secrets.
- Input validation with Zod (existing dep) on every API route.
- Rate limiting via `consume_ai_credit` (existing) extended to new modules.
- No client-side admin gate as the only protection (RLS/RPC is the real gate).
- No service-role key in client code (currently absent — good).

## 4. Backend jobs (target)

Long-running processing (extraction, chunking, embedding) should survive app restarts:
- Supabase Storage for files.
- `document_processing_jobs` table (status, attempts, error).
- Server-side worker endpoint (or Next.js Route Handler with `after()` / Vercel/Netlify scheduled function) performing extraction, chunking, embedding.
- Current browser-side extraction (`lib/extract-pdf.ts`) is **not** a durable solution — it cannot re-run after a restart and does not use storage.

## 5. Frontend architecture

- Existing pages are preserved; mock-only exports in `lib/api.ts` are replaced with real clients or removed.
- Pages gain loading / empty / error / success states.
- New pages (library, community, DSA, welcome) reuse the design system.

## 6. Deployment

- Netlify (`netlify.toml`) or any Node host; Next.js 13.5 → should be upgraded (see roadmap).
- Supabase hosted project (configured in `.env`).
