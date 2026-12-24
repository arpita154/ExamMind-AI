# ExamMind AI — setup and operations

## 1. Environment variables

Create `.env.local` (recommended) or edit `.env` with these names:

```
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>

# Keyless local AI (default) — no API key required
AI_PROVIDER=ollama
AI_BASE_URL=http://127.0.0.1:11434/v1
AI_MODEL=qwen2.5-coder:7b
AI_API_KEY=

# Optional tuning
OLLAMA_NUM_CTX=8192      # context window for local Ollama (native /api/chat)
AI_CONTEXT_CHARS=10000   # document excerpt budget sent per request (local)
AI_TIMEOUT_MS=120000
AI_MAX_TOKENS=4096
```

Local Ollama requests use the native `/api/chat` endpoint (the `/v1` OpenAI
shim silently truncates prompts at ~2,050 tokens and ignores `num_ctx`). Remote
providers use a larger default context budget (`AI_CONTEXT_CHARS` default
24,000). If a small local model falls into a repetition loop, the provider
retries once with stronger repeat penalty.

Start the local provider once:

```bash
ollama serve
ollama pull qwen2.5-coder:7b
```

Rules:

- `NEXT_PUBLIC_*` values are embedded in the browser bundle. Only the Supabase URL and anon key belong there.
- `AI_API_KEY` and `GEMINI_API_KEY` are read only in server code (`lib/ai-provider.ts`). Never prefix them with `NEXT_PUBLIC_`.
- Never commit `.env`, `.env.local`, or keys. Rotate any key that has been shared publicly.

### Optional providers

```
# Gemini
AI_PROVIDER=gemini
GEMINI_API_KEY=<server-only key>
GEMINI_MODEL=gemini-2.0-flash

# Any OpenAI-compatible endpoint (OpenRouter, Groq, vLLM, ...)
AI_PROVIDER=openai
AI_BASE_URL=https://openrouter.ai/api/v1
AI_API_KEY=<server-only key>
AI_MODEL=<provider model id>

# Keyless remote (sends prompts to a third party)
AI_PROVIDER=pollinations
```

Provider resolution when `AI_PROVIDER` is empty: Gemini key → any `AI_BASE_URL` → local Ollama. Embeddings are always local and keyless (768-d lexical hashing), so no embedding key is needed.

### Security and Google setup variables (server-only)

```
# Honeypot / honeytoken layer (recommended in production; same value at build + runtime)
HONEYTOKEN_SECRET=<long random string>
SECURITY_LOG_SALT=<random string>

# Optional: persist security_events rows (requires 20261222090000_security_events.sql)
SUPABASE_SERVICE_ROLE_KEY=

# Read only by scripts/enable-google-auth.mjs — keep in .env.local, never NEXT_PUBLIC_
SUPABASE_ACCESS_TOKEN=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
APP_ORIGIN=http://localhost:3000
```

Without `HONEYTOKEN_SECRET`, honeytoken signatures fall back to a deterministic
value derived from `NEXT_PUBLIC_SUPABASE_URL`, so local dev and builds still
verify consistently. Without `SUPABASE_SERVICE_ROLE_KEY` (or before the
migration is applied), security events stay in process memory and `[security]`
console logs only. Without `SECURITY_LOG_SALT`, IP hashes use a built-in
fallback salt.

## 2. Supabase migrations

Apply migrations in this order (SQL editor or `supabase db push`):

1. `20260917092025_initial_schema.sql`
2. `20260917094029_add_exam_profiles.sql`
3. `20260918180532_add_profiles_and_superadmin.sql`
4. `20260918181020_add_full_name_to_profiles.sql`
5. `20261214163000_security_pdf_and_admin.sql`
6. `20261215110000_vector_document_chunks.sql` — **review first; not applied by the code**
7. `20261215130000_library.sql` — **review first; E-Library tables/RLS/seed links**
8. `20261215140000_dsa_centre.sql` — **review first; DSA tables/original seed problems**
9. `20261215150000_community.sql` — **review first; community, points ledger, challenges**
10. `20261215160000_notebooks.sql` — **review first; notebooks, sources, notes/insights**
11. `20261215170000_repair_base_schema.sql` — **review first; repair for databases where #5 was recorded as applied but its newer objects never landed**
12. `20261215180000_tutor_broadcast.sql` — **review first; tutor broadcast rooms + 1:1 AI discussion (`/tutor/broadcast`)**
13. `20261215190000_study_tasks.sql` — **review first; private study to-do list (`/tasks`)**
14. `20261216130000_user_preferences.sql` — **review first; per-user tutor/appearance preferences (`/settings`; local fallback until applied)**
15. `20261216140000_classes.sql` — **review first; classes, join codes and memberships (`/classes`; local fallback until applied)**
16. `20261219100000_study_communities.sql` — **review first; custom study communities on the community tables (`/community`; local fallback until applied)**
17. `20261222090000_security_events.sql` — **review first; security event log for honeypot/honeytoken alerts (in-memory + console fallback until applied)**

### One-command apply (Supabase Management API)

After adding a personal access token to `.env.local` (`SUPABASE_ACCESS_TOKEN=...`, create one at
https://supabase.com/dashboard/account/tokens), run:

```powershell
node scripts\apply-supabase-migrations.mjs
```

It reads `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_ACCESS_TOKEN` from the environment or `.env.local`,
sends each migration in filename order to the project's Management API query endpoint, stops on the
first failure, then lists which core tables are present. Nothing is printed except filenames and
status; the token is never logged. Useful flags: `--dry-run` (list files only),
`--from=20261215160000_notebooks.sql` (resume from a file), `--only=20261215190000_study_tasks.sql`
(one file). Without a token it exits with instructions and touches nothing. You can still paste the
files into the Supabase SQL editor in the order above instead.

### If uploads fail with "Could not find the table 'public.document_pages'"

Migration #5 was marked as applied on your project before `document_pages` (and
`ai_daily_usage`) were added to it, so the objects never reached the database.
Apply `20261215170000_repair_base_schema.sql`; it is idempotent and only creates
missing objects.

Until it is applied the app still works: extracted page text is stored in
`document_chunks` (created by #6) and retrieval reads pages from there. The
uploader shows a warning that page storage is on the fallback path. AI routes
also keep working, but the daily limit is not enforced until
`consume_ai_credit` exists, and responses report `X-ExamMind-Credit: unavailable`.

### If uploads say the search index is also unavailable

`document_chunks` can exist from an older deployment **without** the
`embedding`, `embedding_model` and `token_count` columns, because
`CREATE TABLE IF NOT EXISTS` in #6 is a no-op on an existing table. In that
state the app stores the real page text in the text columns only, reports
`status: 'text'`, and answers use keyword retrieval; semantic search stays off
until the repair runs. `20261215170000_repair_base_schema.sql` adds the missing
columns, the HNSW index and `match_document_chunks`, then reloads the schema
cache. It leaves existing rows alone (`embedding` stays nullable for them).


### Migration review notes

**Vector (`20261215110000`)**

- Additive only: creates the `vector` extension, `document_chunks`, two indexes, three owner-scoped RLS policies, and the `match_document_chunks` RPC.
- No existing table or row is modified or deleted.
- `match_document_chunks` is `SECURITY INVOKER`, so `documents` and `document_chunks` RLS apply to the caller.
- Embeddings are fixed at `vector(768)`; chunks record `embedding_model` so vector spaces never mix.
- If `type "vector" does not exist`, enable `vector` under Supabase → Database → Extensions, then rerun.
- Verify after applying:

  ```sql
  select count(*) from public.document_chunks;
  select public.match_document_chunks(
    array_fill(0, array[768])::vector,
    array[]::uuid[],
    'local-hash-v1-768',
    8
  );
  ```

  The second query should return zero rows without error. Until this migration is applied, `/api/ask` uses keyword retrieval and uploads report that semantic indexing was skipped.

**E-Library (`20261215130000`)**

- Additive only: creates `library_categories`, `library_resources`, `library_bookmarks`, `library_reading_progress`, `library_annotations`, indexes, triggers, owner-scoped RLS, and one admin-only `approve_library_resource` RPC.
- Stores links and metadata only; no book/PDF files. Five verified public links are seeded (Khan Academy, NPTEL, MIT OCW, OpenStax, NCERT).
- User-created resources are forced private/unapproved by RLS. Only `public.is_admin()` can publish them.
- Bookmarks, progress, and notes are owner-scoped and can reference only a resource the caller can see.
- Verify after applying:

  ```sql
  select count(*) from public.library_resources where is_public and is_approved; -- 5
  select count(*) from public.library_categories; -- 5
  ```

**DSA centre (`20261215140000`)**

- Additive only: creates `dsa_topics`, `dsa_problems`, `dsa_progress`, indexes, RLS, and seeds 12 topics + 12 ExamMind-authored problems.
- No third-party problem text is copied. Problems/topics are read-only to authenticated users; progress is owner-scoped.
- **Apply after the E-Library migration**: the `dsa_progress` trigger uses `public.set_library_updated_at()` created by `20261215130000`.
- Code execution is not part of this migration. The UI runs JavaScript in a browser sandbox only; there is no server runner.
- Verify after applying:

  ```sql
  select count(*) from public.dsa_topics;   -- 12
  select count(*) from public.dsa_problems; -- 12
  ```

**Tutor broadcast (`20261215180000`)**

- Additive only: creates `tutor_rooms` and `tutor_room_messages`, indexes, owner/visibility RLS, a `last_message_at` touch trigger, and (when available) adds the messages table to `supabase_realtime`.
- `public` rooms are readable and writable by any signed-in learner (broadcast discussion); `private` rooms are visible only to their owner (1:1 with the AI tutor). Deletes are limited to a user's own `user` messages.
- The AI reply is produced by `/api/tutor/room` (auth + Zod + daily AI credit); it reads recent room messages, may use excerpts from the room's reference document when the caller can read it, and otherwise answers from general study knowledge without inventing citations.
- Voice in broadcast rooms: the composer mic button records your message and sends it to `/api/voice/transcribe`, where a local Whisper model transcribes it (English or Hindi per the language button). AI replies can be read aloud with browser speechSynthesis; the “Voice on/off” toggle and EN/हिंदी button are in the room header, and each AI reply has a replay speaker button. Preference is remembered in localStorage. Audio is processed on the server machine and not sent to a third-party speech service.
- Until this migration is applied, `/tutor/broadcast` stores rooms and messages (including AI replies) in `localStorage` per signed-in user. The same route accepts a bounded `local` room context/history and does not write to the database in that case. Once the tables exist, local rooms and messages upload automatically and the local copy is cleared.
- No existing table or row is modified. Verify: `select count(*) from public.tutor_rooms;` should succeed.

**Study to-do list (`20261215190000`)**

- Additive only: creates `study_tasks` with owner-scoped RLS (`user_id = auth.uid()` for select/insert/update/delete).
- Until this migration is applied, `/tasks` keeps tasks in `localStorage` keyed by the signed-in user id. Once the table exists, those tasks are automatically inserted into `study_tasks` and the local copy is cleared.
- No existing table or row is modified. Verify: `select count(*) from public.study_tasks;` should succeed.

**Marks-aware answers + diagrams (app code, no migration)**

- `/api/ask` now treats the answer format as a marks band: Short = 2 marks, Medium = 4 marks, Long = 8 marks. Each band has its own structure. 4- and 8-mark answers ask for a fenced `mermaid` flowchart, rendered as SVG in the chat by `components/MermaidDiagram.tsx` (lazy-loaded, `securityLevel: 'strict'`). Markdown (tables, lists, code) is rendered by `components/MarkdownAnswer.tsx`.
- If the model's diagram cannot be rendered, the written answer remains and a small note replaces the diagram.
- `/api/generate` normalizes page numbers like `"p.3"` to `3` so generated MCQs/flashcards are no longer dropped by validation.

Do not rerun destructive statements against production without a backup and explicit approval. The migrations use `IF NOT EXISTS` / `DROP POLICY IF EXISTS` patterns, but always review before applying.

### Password reset

- `/signin` → **Forgot password?** → `app/forgot-password` calls
  `supabase.auth.resetPasswordForEmail` with `redirectTo = <origin>/reset-password`.
  The response is deliberately generic so it cannot be used to enumerate accounts,
  and the form enforces a 60-second resend cooldown.
- The emailed link lands on `app/reset-password`, which consumes the recovery
  token (`PASSWORD_RECOVERY`, hash or PKCE `code`), then calls
  `supabase.auth.updateUser({ password })`. Invalid or expired links show an
  explicit message plus a link to request a new one.
- Signed-in users can change their password without email via
  **Navbar → More → Password** (`/reset-password`), because `updateUser` only
  needs a session.
- Supabase → Authentication → **URL Configuration** must list your app origin
  (e.g. `http://localhost:3000` and the production domain) under *Redirect URLs*;
  otherwise Supabase falls back to the Site URL. If a recovery link lands on a
  different page, `AuthProvider` detects `PASSWORD_RECOVERY` and forwards to
  `/reset-password`.
- Password reset emails use Supabase's SMTP. The built-in mailer is rate limited
  and meant for testing; configure custom SMTP in Supabase for production
  delivery.

### Google sign-in and automatic login

- **Enable the provider (project admin, Supabase dashboard):**
  1. In Google Cloud Console configure the OAuth consent screen and create an
     **OAuth client ID → Web application**. Add your app origins (for example
     `http://localhost:3000` and your production origin) under *Authorized
     JavaScript origins*, and add `https://<project-ref>.supabase.co/auth/v1/callback`
     under *Authorized redirect URIs* (Supabase shows the exact URL on its
     Google provider page).
  2. In Supabase → **Authentication → Providers → Google**, enable Google and
     paste the Client ID and Client Secret. Alternatively, add
     `SUPABASE_ACCESS_TOKEN` (from https://supabase.com/dashboard/account/tokens),
     `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` to `.env.local` and run
     `node scripts/enable-google-auth.mjs`. The script verifies the token, sends
     a PATCH with only the Google provider fields through the Supabase
     Management API, re-checks `/auth/v1/settings`, and prints the redirect URIs
     still needed in Google Cloud and Supabase. It never prints secrets.
  3. In Supabase → **Authentication → URL Configuration**, set the Site URL to
     the app origin and add `<origin>/auth/callback` for each environment
     (e.g. `http://localhost:3000/auth/callback` and the production equivalent)
     to *Redirect URLs*.
  4. No extra app environment variables are required — only the public
     `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are used.
     Never put the Google Client Secret in the app or in a `NEXT_PUBLIC_*` var.
- **How the app handles it:** `/signin` and `/signup` show a “Continue with
  Google” / “Sign up with Google” button. `/api/auth/providers` reads the
  public Supabase auth settings (uncached) and reports only `{ google: boolean }`.
  While Google is disabled, clicking the button shows a short `role="alert"`
  notice that Google is not switched on yet and points learners to email
  sign-in, instead of sending the browser to a raw provider error.
  `AuthProvider.signInWithGoogle` calls
  `supabase.auth.signInWithOAuth({ provider: 'google', ... })` with
  `redirectTo = <origin>/auth/callback` (no query string, so it matches an exact
  Redirect URL allow-list entry), asks Google to show the account chooser, and
  stores a validated `next` path in `sessionStorage` (`exammind.oauth.next`)
  instead of putting it on the redirect URL. Unsafe `next` values are rejected.
- **Callback (`/auth/callback`):** a client page waits for Supabase's
  `detectSessionInUrl` PKCE exchange to restore the OAuth session, surfaces query
  or URL-hash OAuth errors (`error_description`, `error_code`, `error`) with a
  “Back to sign in” action, then routes to a safe stored/query `next=/path` if
  supplied, otherwise to `/dashboard` for learners who already have an exam
  selection, or `/exam-profile` for brand-new learners. If
  `user_exam_selection` is missing or errors, it falls back to checking whether
  an `exam_profiles` row exists. A session that never arrives shows an explicit
  failure after ~3.5 s instead of spinning forever.
- **Setup steps live in this document only** — there is no in-app setup guide.
- **Auto-login:** Supabase sessions are persisted and refreshed in browser
  storage. Reopening the app restores the signed-in learner, and visiting
  `/signin` while signed in skips the form and redirects to `/dashboard`.
  Signing out clears the session and returns to `/signin`.
- Project state at the time of writing: Supabase reports
  `external.google = false`, so the disabled-provider path was verified here
  but a real Google consent round-trip requires the dashboard setup above.

### Exam calendar, reminders and exports

- **Where dates live:** each `exam_profiles` row has an optional `exam_date`
  (`date`, added by `20261214163000_security_pdf_and_admin.sql`). The
  `/exam-profile` cards include an inline date editor, and the custom-profile
  form accepts an exam date on creation. If a deployed `exam_profiles` table
  predates the column, the app saves the date as a per-user, per-device
  override (`localStorage` key `exammind.exam-dates.v1:<user-id>`) and tells
  the learner; once the column exists, new saves go straight to Postgres and
  clear any local override. Apply the migrations to keep exam dates in sync
  across devices.
- **Calendar page (`/calendar`):** Sunday-first month grid with exam markers
  and open task due-date dots, selected-day panel, focused/next exam countdown
  with weekday + date, all-exams list, Google Calendar "add event" links and
  `.ics` downloads. `.ics` files are all-day events with built-in display
  alarms 1 day before and on exam day. Dates are handled as date-only values
  in the learner's local timezone.
- **Browser reminders:** clicking “Enable reminders” asks for browser
  notification permission and sends a test notification. In production the
  service worker's `notificationclick` handler focuses/opens `/calendar`.
  While the app or installed PWA is open, `ExamReminders` checks at most once
  per day per exam and notifies during the final 3 days and on exam day; the
  throttle key is `exammind.exam-reminded.v1:<user-id>:<profile-id>:<exam-date>`.
  These are in-app/browser reminders, not background push: if the browser is
  closed, rely on the Google Calendar or `.ics` alarms. Notification permission
  must be granted per origin/device.

## 3. Run locally

```bash
npm install
npm run dev
```

Optional checks:

```bash
npm run typecheck
npm run lint
npm run build
npm run verify:migrations   # applies every migration to a throwaway Docker Postgres
```

`verify:migrations` needs Docker Desktop and no Supabase credentials. It runs
`scripts/local-migration-check/run.ps1`: shim → all migrations in filename order
→ 10 behavioural checks (RLS isolation, points dedupe, chat rate limit,
admin-only review, opt-in leaderboard). It never touches a remote database.

## 4. Verify the security posture

1. Sign out and request a protected table through the REST API with only the anon key. RLS should return `[]` or an error, never another user's rows.
2. Confirm `AI_API_KEY` and `GEMINI_API_KEY` do not appear in the browser bundle (search `.next/static` after a build).
3. Confirm disabled profiles cannot call AI routes (set `profiles.status = 'disabled'` for a test user).
4. Confirm `audit_logs` cannot be inserted directly by authenticated users.
5. Confirm `consume_ai_credit` returns `-1` after the daily limit.
6. Upload a text PDF and confirm the uploader either reports indexed chunks or an explicit warning (never a fake success).
7. With the dev server running, run `node scripts/security-selfcheck.mjs`. It checks that `/api/internal/backup` always returns a generic 404 with `no-store`/`noindex` headers, `GET /api/security/trap` is 404, a valid trap report returns an empty 204, invalid/malformed/oversized trap payloads return 400, and repeated posts hit 429 with `Retry-After`. The check consumes the trap sink's 20/minute bucket for the test IP, so run it against a dev/test server only.
8. Check the server log for `[security]` lines (kind, severity, source, path, hashed IP prefix — never raw IPs or submitted values). With `SUPABASE_SERVICE_ROLE_KEY` set and `20261222090000_security_events.sql` applied, the same events appear in `public.security_events`; anon/authenticated REST reads return `[]` or an error.

### Honeypot and honeytoken behaviour

- `/signin`, `/signup`, and `/forgot-password` each render an off-screen `website` honeypot field (`aria-hidden`, `tabIndex={-1}`, `autoComplete="off"`, never `type="hidden"`). If it is filled, or if the email starts with the canary prefix `canary.emht1.`, the form reports to `POST /api/security/trap` and returns an early non-revealing message without calling Supabase Auth (forgot-password shows the generic "check your email" state). Every tripped path is a no-op against real auth.
- The root layout renders hidden honeytoken links to `/api/internal/backup` and `/api/internal/keys` with signed tokens (`emht1.<kind>.<hmac>`). The decoy routes (`app/api/internal/route.ts`, `app/api/internal/[...slug]/route.ts`) log the hit and always answer `404 { "error": "Not found" }`.
- Tokens are deterministic for a deployment: set `HONEYTOKEN_SECRET` at build and runtime in production (static pages embed the token in HTML).
- `scripts/security-selfcheck.mjs` covers the HTTP surface; the hidden form behaviour is best verified in the browser with a test account.

## 5. Operational limits

- AI budget: 30 calls per user per day (`consume_ai_credit`).
- Upload/extraction: browser-side, PDFs up to 2 GB, max 500 pages. Scanned/image-only pages are OCR'd in-browser with `tesseract.js` (English model) for up to 150 scanned pages per document; OCR accuracy depends on scan clarity and does not cover handwriting.
- Page storage: `document_pages`; if that table is missing, text is read from and written to `document_chunks` so uploads still work. Apply `20261215170000_repair_base_schema.sql` to use the page table.
- Chunk indexing: max 2,000 chunks per document (uploader warns when capped).
- Generation context: bounded by `AI_CONTEXT_CHARS` (default 10,000 chars local, 24,000 remote) and `OLLAMA_NUM_CTX` (default 8,192 tokens for local Ollama). Excerpts are packed in relevance order and citations only cover pages actually sent to the model.
- Local model quality varies: small models may occasionally fail to produce valid JSON; the provider retries a JSON repair and one repetition-loop retry. Marks/format guidance is applied by prompt and normalized server-side.
- AI timeout: 120s by default (`AI_TIMEOUT_MS`), max output 4,096 tokens (`AI_MAX_TOKENS`).
- No background job queue yet; long PDFs block the upload tab until extraction and indexing finish.
- Local model speed and quality depend on the machine; pick a smaller model if requests time out.
- E-Library: link-only metadata; the assistant sends catalog metadata (not external page content) to the configured AI provider.
- DSA sandbox: JavaScript only, max 30,000 characters of code and 8,000 characters of stdin, 100 log entries, 3-second timeout. Runs stay in the browser; nothing is submitted to a server.

## 6. Privacy

The default Ollama provider runs locally, so document excerpts and prompts stay on the machine. If you switch to Gemini, OpenRouter/Groq, or Pollinations, excerpts leave the machine and are subject to that provider's terms. Tell students not to upload personal documents (IDs, bank statements, medical records). Do not send secrets or personal data to the AI routes.

E-Library links open third-party sites in a new tab; those sites have their own privacy policies. The app does not fetch or scrape those pages. The DSA sandbox denies network/file access inside its iframe, but it is a convenience sandbox for a student's own code, not a hardened multi-tenant execution service.
