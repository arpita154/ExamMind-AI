# ExamMind AI

ExamMind is an AI study workspace built with Next.js 13 (App Router), Supabase (Auth, Postgres, RLS), and a provider-agnostic AI layer. Students upload their own PDFs, ask grounded questions with page citations, and generate practice material (MCQs, flashcards, mock tests, written questions, formula banks, topic maps, smart notes, and topic briefs).

The default AI provider is **local Ollama**, so no Gemini API key is required. Gemini, any OpenAI-compatible endpoint, or keyless Pollinations can be selected instead. No demo data is used in the study flows: if the AI or database is unavailable, the UI shows an explicit error instead of fabricated content.

## Feature status

| Area | Status | Notes |
| --- | --- | --- |
| Auth (email/password + Google) | Working (Google needs project setup) | Supabase Auth email/password and Google OAuth (`signInWithOAuth` → `/auth/callback`); profile rows created by trigger; disabled accounts blocked server-side; password reset by email link and a signed-in change-password page. Sessions persist and refresh automatically, and `/signin` sends an already-signed-in learner straight to `/dashboard` (no form). New Google users without an exam profile are routed to `/exam-profile`, and `/auth/callback?next=/path` returns to a safe in-app path. If Google is disabled on the Supabase project, the sign-in/sign-up buttons show a short honest notice pointing to email sign-in instead of dead-ending; setup steps live in this README and `SETUP.md` only |
| PDF upload & extraction | Working (client-side) | `pdfjs-dist` extracts text in the browser with a locally served worker, then pages are stored in `document_pages` (or `document_chunks` when the page table migration is missing) |
| Semantic indexing | Working when columns exist | 768-d local keyless embeddings in `document_chunks`; if a deployment's table predates the vector columns, real page text is still stored and tagged `text` (keyword retrieval) instead of failing |
| Grounded Q&A with citations | Working | Vector-first retrieval with keyword fallback; strict mode refuses to answer when nothing matches |
| Conversations | Working | Persisted in `conversations`, `messages`, `citations` |
| MCQ / flashcards | Working + persisted | Real AI generation; validated output saved to `mcq_sets` / `mcq_questions` and `flashcard_sets` / `flashcards`; SM-2-style review state in `flashcard_progress` |
| Mock tests / written questions | Working | Real AI generation; mock-test results and written grades are stored |
| Formula bank / PYQ analysis / viva | Working | Real AI calls; no offline fallback data |
| Topic map / smart notes / topic intelligence | Working | Real AI calls grounded in stored pages |
| Performance dashboard | Working | Computed from `mcq_attempts`, `test_results`, `flashcard_progress`, `performance_stats` |
| Videos / Watch | Working | `/videos`: videos play **inside** the app via privacy-enhanced YouTube embeds (no redirection) — a HackerTube-style curated shelf, paste-any-YouTube-link library, like/watch-later saved in this browser, plus topic search links below |
| Compute | Working | `/compute`: Wolfram-style in-browser engine — safe expression parser (arithmetic, functions, factorials, implicit ×), equation solver for x, unit converter, percentage, interest and date-difference calculators |
| Meet | Working | `/meet`: ExamMind's own video rooms — room codes/invite links, WebRTC peer-to-peer media (mesh, small groups), mic/camera toggles, screen sharing, in-call chat, breakout rooms with per-participant assignment, and local recording (canvas composite + mixed audio, downloaded on stop); signalling over Supabase Realtime broadcast. A true SFU for large groups needs a separately deployed media server (e.g. LiveKit/mediasoup) and is not included |
| Scholar Search | Working | `/scholar`: live scholarly search via server proxy to OpenAlex + Semantic Scholar (merged, de-duplicated, citation-ranked, open-access PDF links). Google Scholar has no public API and blocks embedding, so the open indexes are integrated instead |
| Tools Studio | Working | `/tools`: Goblin-style single-purpose AI tools (Magic To-Do with spiciness + send steps to the To-Do list, Compiler, Professor, Formalizer, Judge, Estimator, Consultant, Chef) via authenticated `/api/tools` on the shared daily AI allowance |
| Customise | Working | `/settings`: per-user AI tutor customisation (name, male/female avatar with skin tone + hair colour, personality style, male/female/system voice with rate/pitch) and app appearance (accent colour, text size). UI language and AI response language can be set independently across English, Hindi, Bengali, Tamil, Telugu, Spanish, French, Marathi, Malayalam, Gujarati and Punjabi; Ask AI, Learn, Tutor viva and Broadcast respect the choices. Settings export/import JSON is supported, and preferences sync to `user_preferences` once `20261216130000_user_preferences.sql` is applied |
| Classes | Working (cloud sync pending) | `/classes`: teachers create a class with a join code, students join by code (Teaching/Learning lists with member counts). Cloud-first via `20261216140000_classes.sql`; until applied, classes/memberships are kept per user in this browser |
| Streaming AI | Working | Ask AI streams tokens (first output ~3s); Learn Q&A streams question-then-answer, Tools Studio and Tutor Broadcast stream replies. Per-band token caps and parallel retrieval keep local-model answers fast |
| OCR for scanned PDFs | Working | Pages with no embedded text are rendered and OCR'd in the browser with tesseract.js (English), capped at 150 scanned pages per document |
| Spaced repetition | Working | Flashcards use SM-2 grading (Again/Hard/Good/Easy with next-interval previews), due-first ordering and a "due now" counter; resilient to older progress schemas |
| Exam calendar & reminders | Working | `/calendar`: month grid marking exam days and open task due dates, the exam's weekday + date, live day countdown, all tracked exams, Google Calendar links, `.ics` downloads with 1-day-before and exam-day alarms, and browser reminders. Reminders request permission on the calendar page and then fire once per day for the final 3 days and on exam day while the app/PWA is open. Dates are set on each exam card in `/exam-profile` (`exam_profiles.exam_date`, with a per-device fallback until that column exists); the dashboard and study plan read the same date |
| To-Do calendar sync | Working | To-Do due dates export as an .ics calendar file and per-task “Add to Google Calendar” links |
| E-Library | Working (cloud sync pending) | Link-only catalog with search, bookmarks, reading status, private page/quote notes, and a metadata-only AI assistant. Uses `library_*` tables when available; until `20261215130000_library.sql` is applied, the starter catalog plus your own resources/bookmarks/notes are kept in this browser and upload automatically once the tables exist |
| Learn from PDF | Working | `/learn`: pick an uploaded PDF, the AI analyses it into topics (with page numbers), then generates a topic-wise exam question with a model answer for 2, 4 and 8 marks — 4/8-mark answers include a Mermaid flowchart/diagram rendered as SVG, with page citations. Topics and generated answers are saved per document in this browser |
| DSA centre | Working (cloud sync pending) | 19-step A2Z-aligned roadmap with one original ExamMind problem per step, saved code/notes/progress, AI mentor, JavaScript browser-worker sandbox, and Python/C++ execution on the server inside one-shot Docker containers (no network, CPU/memory caps, timeouts; needs Docker on the server host). Uses `dsa_*` tables when available; until `20261215140000_dsa_centre.sql` is applied, the same catalogue and your progress are kept in this browser and upload automatically once the tables exist |
| Notebooks | Working (cloud sync pending) | Open-Notebook-style workspaces: sources with per-source AI context, notes and AI insights in one list. Uses `notebooks` tables when available; until `20261215160000_notebooks.sql` is applied, notebooks/sources/notes are kept in this browser (per signed-in user) and upload automatically once the tables exist |
| Study to-do list | Working (cloud sync pending) | Private task list with subject, priority, due date and notes. Uses `study_tasks` (owner-scoped RLS) when available; until `20261215190000_study_tasks.sql` is applied, tasks are kept in local storage keyed per user and upload automatically once the table exists |
| Tutor broadcast | Working (cloud sync pending) | `/tutor/broadcast`: public study rooms where learners and the AI tutor discuss together, plus private 1:1 rooms with the AI. Includes voice input (microphone recording transcribed locally by Whisper, English/Hindi) and voice replies (browser text-to-speech, on/off + replay per reply). Uses `tutor_rooms` / `tutor_room_messages` when available; until `20261215180000_tutor_broadcast.sql` is applied, rooms and AI-backed messages are kept in this browser and upload automatically once the tables exist |
| Community | Working (cloud sync pending) | Opt-in study circles, leaderboard (handles only), challenges and a moderated resource flow with an effort-points ledger, plus **custom study communities**: create a group (auto two starter channels + invite code), share the code, join by code, switch between your communities and the public ExamMind Community, rotate the invite code, leave, or (as owner) delete. Uses `communities` / `community_members` / `community_channels.community_id` from `20261219100000_study_communities.sql` when available; until the community migrations are applied, everything is kept in this browser per signed-in user with a local invite registry so create/join still works end to end |
| Answered by marks | Working | Short/Medium/Long answer modes map to 2/4/8-mark structures; 4- and 8-mark answers include markdown formatting and a real Mermaid flowchart rendered in chat |
| Automated tests / CI | Planned | Typecheck, lint and production build are the current checks |

## Branding and visual theme

- **Logo:** a moonlit arched window sitting on an open notebook with a coral turning page (`MoonWindowMark`), paired with a split-flap departure-board wordmark (`SplitFlapWordmark`) in `components/ExamMindLogo.tsx`. The same mark ships as `public/icon.svg` and the PWA manifest icon.
- **First-load splash:** a night-study cover with the split-flap letters flipping in, then a page-turn to a ruled notebook welcome sheet. It shows once per browser session (`sessionStorage` key `exammind.brandSplash.seen`), is skippable with Escape/Enter or the buttons, and respects `prefers-reduced-motion`.
- **Exam/test theme:** ruled notebook pages, margin lines, binder holes, page curls and corner folds, combine with pixel stationery sprites (notebook, clock, student, pencil, ruler, eraser, paperclip, backpack, sticky note, moon, window) in `components/PixelSticker.tsx`. Landing, auth, dashboard, calendar, chat, mock test, written exam, MCQ and the focus timer use these cues on top of the Doodle Desk palette (cream paper, espresso ink, coral primary, Fraunces display + Caveat hand).
- **Sticky notes & notebook desks:** `components/StickyNote.tsx` renders paper sticky notes (`yellow`, `pink`, `mint`, `blue`, `lavender`, `cream`) with a folded corner, pushpin and straighten-on-hover lift; helpers live in `app/globals.css` (`.sticky-note`, `.sticky-pin`, `.highlighter`, `.graph-paper`, `.paper-stack`). The notes keep their paper colours in light and dark mode so text contrast stays readable. Landing stats, steps, desk props and trust notes; dashboard stats and quick actions; chat suggestion prompts; task to-do cards; smart notes; and the sign-in/sign-up cards use them, while dashboard "Continue Learning" / "Recommended" panels are ruled notebook pages.
- **AI experience:** the chat screen has an answer-format selector, prompt suggestions as sticky notes, cited-page chips, copy and retry actions, a mobile material strip, an accessible source drawer, and a notebook-style empty state. Answers remain streamed and grounded in uploaded PDFs with real page citations.

## Tech stack

- Next.js 13.5 (App Router, server route handlers)
- React 18 + TypeScript + Tailwind CSS + Radix/shadcn-style UI
- Supabase JS client (`@supabase/supabase-js`)
- Provider-agnostic AI via `lib/ai-provider.ts`: local Ollama (default), Gemini, or any OpenAI-compatible endpoint
- Zod for request and generated-output validation
- `pdfjs-dist` for in-browser PDF text extraction
- `react-markdown` + `remark-gfm` + `mermaid` for formatted, marks-aware answers and rendered flowcharts
- pgvector migration for 768-dimensional chunk retrieval (apply to enable)

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables. Copy `.env.example` to `.env.local`:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...

   # Keyless local default (no API key)
   AI_PROVIDER=ollama
   AI_BASE_URL=http://127.0.0.1:11434/v1
   AI_MODEL=qwen2.5-coder:7b
   ```

   Start Ollama and pull the model once:

   ```bash
   ollama serve
   ollama pull qwen2.5-coder:7b
   ```

   All AI variables are server-only. Never expose a key through a `NEXT_PUBLIC_*` variable.

   Alternatives:

   - `AI_PROVIDER=gemini` + `GEMINI_API_KEY=...`
   - `AI_PROVIDER=openai` + `AI_BASE_URL=https://openrouter.ai/api/v1` + `AI_API_KEY=...` + `AI_MODEL=...`
   - `AI_PROVIDER=pollinations` (keyless, but sends prompts to a third party; use only if acceptable)

3. Apply Supabase migrations in `supabase/migrations/` in filename order (SQL editor or Supabase CLI). All 16 are listed and reviewed in `SETUP.md`; `20261215170000_repair_base_schema.sql` is idempotent and repairs databases where an earlier migration was recorded as applied before its newer tables were added. Run `npm run verify:migrations` to validate the whole set against a throwaway Docker Postgres first (use `-Port 54329` if the default port is blocked on Windows).

4. (Optional) Enable Google sign-in:

   - In Google Cloud Console, configure the OAuth consent screen, then create an **OAuth client ID → Web application**. Add your app origin (e.g. `http://localhost:3000` and your production origin) as an Authorized JavaScript origin, and add the callback URL shown by Supabase (`https://<project-ref>.supabase.co/auth/v1/callback`) as an Authorized redirect URI.
   - In Supabase Dashboard → **Authentication → Providers → Google**, enable the provider and paste the Google Client ID and Client Secret.
   - In Supabase Dashboard → **Authentication → URL Configuration**, set the Site URL to your app and add the app callback URLs (`http://localhost:3000/auth/callback` and your production `/auth/callback`) under Redirect URLs.
   - No extra environment variables or app secrets are needed. `/api/auth/providers` reports whether Google is enabled, and the sign-in/sign-up buttons show a short "not switched on yet" notice when it is not (there is no in-app setup guide). A returning learner's Supabase session is restored automatically; opening `/signin` while signed in redirects to `/dashboard`, and the Google callback routes new users to `/exam-profile`.

5. Run the app:

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | ESLint (`next lint`) |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `node scripts/security-selfcheck.mjs` | Honeypot / honeytoken smoke check against a running server (default `http://localhost:3000`) |
| `node scripts/enable-google-auth.mjs` | Enable Supabase Google sign-in through the Management API (needs `SUPABASE_ACCESS_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` in the environment or `.env.local`) |

## How AI requests work

- All AI calls go through authenticated route handlers: `/api/ask`, `/api/generate`, `/api/grade`, `/api/viva`, `/api/library/assistant`, `/api/dsa/mentor`, `/api/tutor/room`.
- `lib/ai-provider.ts` resolves the provider from env. Local Ollama calls use the native `/api/chat` endpoint so `num_ctx` and the prompt budget are honoured (the `/v1` shim truncates long prompts). JSON extraction tolerates fenced output (including answers that contain Mermaid code blocks), literal newlines inside strings, and retries once; a repetition-loop abort from Ollama is also retried once.
- The default is a local Ollama server; prompts and PDF excerpts do not leave the machine.
- Answer context is relevance-packed within `AI_CONTEXT_CHARS` / `OLLAMA_NUM_CTX`, and citations only cover pages actually included in the prompt.
- `/api/ask` answers by marks band: Short = 2 marks, Medium = 4 marks, Long = 8 marks. 4- and 8-mark answers request a Mermaid flowchart; the chat renders markdown and diagrams with `react-markdown`/`mermaid`.
- `requireUser` validates the Supabase access token and blocks disabled accounts.
- Each route enforces a per-user daily credit limit through the `consume_ai_credit` Postgres function (default 30 calls/day).
- `/api/generate` validates every payload with Zod, validates generated MCQ/flashcard structures, and persists those two kinds.
- Generated content is grounded in the user's own pages/chunks; page references come from source headers passed to the model.
- If the provider is unreachable, the route returns a real, actionable error. The client shows it; there are no silent mock fallbacks.

## Retrieval

- Uploads are chunked per page with sentence-aware overlap and embedded locally (768-d hashed lexical vectors, keyless).
- `/api/ask` tries the `match_document_chunks` RPC (RLS-scoped cosine similarity first), then fills gaps with keyword `rankPages`, and responds with an `X-ExamMind-Retrieval` header (`vector`, `hybrid`, or `keyword`).
- Until the vector migration is applied, retrieval automatically uses keyword ranking. The uploader tells the user when semantic indexing was skipped.
- Embeddings are lexical, not neural: they capture word/character overlap, not full synonyms. This keeps the app keyless and offline; a neural provider can be added later on the server.

## E-Library and DSA centre

- **E-Library** (`/library`) stores links and factual metadata only. Seeded public links are verified; user additions are private until an admin calls `approve_library_resource`. Bookmarks, reading status, and page/quote notes are owner-scoped by RLS. The assistant receives catalog metadata only, never external page content.
- **DSA centre** (`/dsa`) ships 19 original problems across the 19 A2Z steps. Progress, notes, and the last saved JavaScript solution are private. The AI mentor sees the selected problem and current editor code.
- **Code execution** is a JavaScript-only Web Worker sandbox: no DOM/window access, console capture, network APIs stubbed to throw, and a 3-second parent timeout that terminates the worker. It is not a server runner and cannot prove correctness. Python/C++ execution is explicitly unavailable because the public Piston API is whitelist-only; self-hosting a runner is a separate deployment decision.

## Security notes

- Row Level Security is enabled on all user data tables; every query runs with the user's access token.
- No service-role key is required. If `SUPABASE_SERVICE_ROLE_KEY` is set on the server, it is used only by `lib/security/events.ts` to persist honeypot/honeytoken events to `security_events` (a table with RLS enabled and no anon/authenticated policies). It is never sent to the browser.
- Bot-trap layer (adapted from ECC's detection-first security ideas): hidden off-screen honeypot fields on `/signin`, `/signup`, and `/forgot-password`; canary email detection (`canary.emht1.*`); hidden honeytoken links in the root layout; decoy `/api/internal/*` endpoints that log the hit and always answer a generic 404; a Zod-validated, size-capped, rate-limited `POST /api/security/trap` sink. Events are kept in a small in-memory ring buffer and logged as `[security]` lines without raw IPs (hashed) or submitted values. This is detection, not a replacement for Supabase Auth rate limits/CAPTCHA.
- Security headers are set in `next.config.js` (CSP, frame denial, no `X-Powered-By`).
- Page routes are guarded client-side by `AuthProvider`; API routes are guarded server-side. Cookie-based middleware gating is intentionally deferred until the app adopts `@supabase/ssr` (localStorage sessions are invisible to middleware).
- Prefer the local provider. With Gemini's free tier or Pollinations, prompts and document excerpts leave your machine; do not upload personal documents.
- See `docs/SECURITY_REVIEW.md` for the full findings and remediation status.

## Documentation

- `docs/PROJECT_AUDIT.md` — repository audit
- `docs/SYSTEM_ARCHITECTURE.md` — architecture
- `docs/DATABASE_DESIGN.md` — schema
- `docs/API_CONTRACTS.md` — API shapes
- `docs/IMPLEMENTATION_ROADMAP.md` — phased plan
- `docs/SECURITY_REVIEW.md` — security findings
- `docs/ECC_ADOPTION.md` — what was adopted from the MIT-licensed `affaan-m/ECC` repository (and what was not)
- `docs/third-party/ECC-LICENSE.txt` — ECC MIT license notice
- `AGENTS.md` and `.opencode/` — project-local agent rules, security checklist, skills, and commands

## Known limitations

- PDFs up to 2 GB are accepted; extraction runs in the browser and caps at 500 pages. Image-only pages are OCR'd in the browser with `tesseract.js` using the English model, up to 150 scanned pages per document; OCR accuracy varies with scan quality and is not designed for handwriting.
- If uploads report "Could not find the table 'public.document_pages'", apply `20261215170000_repair_base_schema.sql` (idempotent). Uploads still work before that by storing page text in `document_chunks`.
- If the deployed `document_chunks` predates the vector columns, the uploader stores real page text there and labels the result `text`; answers use keyword retrieval and `/api/health` reports the vector columns as missing.
- The vector migration must be applied in Supabase before semantic retrieval is active; the code degrades to keyword retrieval until then.
- The E-Library and DSA migrations must be applied for cloud tables; until then the E-Library works in this browser with the starter catalog and your own saved items, and the DSA page shows an explicit message instead of sample data.
- DSA code execution supports JavaScript only in the browser; it cannot run Python/C++, hidden tests, or server-side submissions. It is not a correctness judge.
- E-Library resources are external links. The app does not copy, host, or summarize third-party book content; the AI assistant works from catalog metadata only.
- Local embeddings are lexical hashing. They are fast, offline, and keyless, but weaker on synonyms than a neural embedding model.
- AI-generated page numbers are model-reported and only as reliable as the supplied source text. Chat citations come from retrieval hits, not the model.
- Written answers are graded on demand; only MCQ attempts and mock-test MCQ scores feed accuracy stats automatically.
- Local generation speed depends on the machine and model; `AI_TIMEOUT_MS` defaults to 120s. Remote providers have their own quotas.
- Google sign-in is wired end-to-end, but it only becomes active once a project admin supplies Google Cloud OAuth credentials and enables the Google provider in Supabase. Until then `/signin` shows an honest setup note instead of faking a session.
- The honeypot/honeytoken layer degrades honestly: the in-memory rate limiter and event ring buffer are per server instance, and `security_events` rows are only persisted after `20261222090000_security_events.sql` is applied with `SUPABASE_SERVICE_ROLE_KEY` set. Otherwise events are console-logged only.
