# NEXUS AI — Upgrade और Deployment Notes

## 1. D1 Database
- `wrangler.toml` में D1 binding `DB` और database ID मौजूद है; Cloudflare Dashboard में इसकी पुष्टि करें।
- Initial schema `migrations/0001_tasks.sql` में है।
- `0002_create_task_tables.sql` को duplicate/no-op migration के रूप में retire किया गया है।
- Existing production D1 database पर `npm run db:migrate:remote` न चलाएँ जब तक tables, columns और migration history inspect करके backup न ले लिया जाए।
- App `nexus_tasks`, `nexus_task_steps`, `nexus_task_events` tables का उपयोग करता है।

## 2. Gemini Live Voice
- Live Voice में `models/gemini-live-1` configured है।
- Model availability, API access, token issuance और WebSocket session को अपने Google project/API key के साथ deployment के बाद test करें।
- Live Voice को provider-side availability के बिना guaranteed production feature न मानें।

## 3. Authentication और Rate Limiting
- `SAMANTHA_ACCESS_CODE` अब Chat और Search APIs में भी required है; missing configuration पर endpoint fail-closed होगा।
- Shared access code production-grade multi-user authentication नहीं है और frontend इसे localStorage में रखता है।
- Public launch से पहले Cloudflare WAF/rate limiting, concurrency limits, provider spend alerts और proper account authentication लागू करें।

## 4. Deployment prerequisites
- Cloudflare Pages deployment access
- D1 binding `DB` का सही database से जुड़ा होना
- `SAMANTHA_ACCESS_CODE` Cloudflare secret के रूप में set होना
- आवश्यक provider secrets (`GEMINI_API_KEY`, optional `OPENAI_API_KEY`, optional `OPENROUTER_API_KEY`)
- Live Voice के लिए Gemini Live API access

## 5. Validation
```bash
npm install
npm run check
npm test
```
`npm run check` syntax validation है। `npm test` selected regression tests चलाता है। Real Cloudflare/D1/provider integration को अलग से validate करना होगा।

## Version 3.2.0 — Task Management
- D1 task create/list/update/delete
- AI response को task में save करना
- Existing Cloudflare Pages project और D1 database को delete न करें
- Existing database migration से पहले backup और schema inspection जरूरी है

## Known limitations
- Shared Access Code user account system नहीं है।
- Chat history, personal memory और Access Code browser localStorage में रहते हैं।
- Offline mode में server AI उपलब्ध नहीं है।
- इस archive में Android native project, signing keystore या AAB शामिल नहीं है।
