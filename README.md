# NEXUS AI

A Hindi-first AI assistant PWA built with Cloudflare Pages Functions and D1.

## Features
- Google Gemini, OpenAI-compatible and OpenRouter provider routing
- Text chat, supported-model image understanding and document extraction (PDF, DOCX, TXT, CSV, Markdown, JSON and XML)
- Browser speech input/output and optional Gemini Live voice
- Local conversation history and personal memory
- Cloudflare D1 task management
- Progressive Web App app-shell caching

## Technology
- HTML, CSS and JavaScript (ES modules on the server)
- Cloudflare Pages Functions and D1
- Gemini API, OpenAI-compatible Chat Completions API and OpenRouter

## Cloudflare configuration
Configure these as server-side Pages environment secrets (never commit them):
- `SAMANTHA_ACCESS_CODE` — required by chat, search, tasks and Live Voice APIs
- `GEMINI_API_KEY` — required for Gemini, web search and Live Voice
- `OPENAI_API_KEY` — optional OpenAI provider
- `OPENROUTER_API_KEY` — optional OpenRouter fallback
- Optional model overrides: `GEMINI_MODEL`, `OPENAI_MODEL`, `OPENROUTER_MODEL`
- Optional `OPENAI_BASE_URL` for a trusted OpenAI-compatible HTTPS endpoint

The frontend stores the shared Access Code in browser localStorage to reuse it between sessions. This is a prototype access gate, not account-grade authentication. Do not reuse a password or other sensitive credential as the Access Code. Use Cloudflare WAF/rate limiting and provider spend alerts before public launch.

## Deployment
- Cloudflare Pages output directory: `public`
- Build command: leave blank
- Bind D1 as `DB` and point it to the existing `nexus-tasks` database in `wrangler.toml`.

**Database caution:** `migrations/0001_tasks.sql` is the initial schema. The existing `0002_create_task_tables.sql` is intentionally retired because it duplicated table creation and did not upgrade existing tables. Do not run remote migrations against an existing database until its schema and migration history have been inspected and backed up. The app requires `nexus_tasks`, `nexus_task_steps` and `nexus_task_events` with the columns used by `functions/api/tasks.js`.

## Validation
- `npm install`
- `npm run check`
- `npm test`

`npm run check` validates JavaScript syntax. The automated tests cover selected API regressions; they are not a substitute for a live Cloudflare/D1/provider integration test.

## Offline and Android limitations
Offline mode caches the application shell only; AI APIs, search, task storage and Live Voice require internet access. This archive does not include an `android/` native Capacitor project or a signed Android App Bundle. It is not a Play Store-ready Android build.
