# NEXUS AI — प्रोजेक्ट गाइड

यह प्रोजेक्ट Cloudflare Pages Functions और D1 के साथ चलने वाला Hindi-first AI Assistant PWA है।

## उपलब्ध सुविधाएँ
- Gemini, OpenAI-compatible और OpenRouter Provider Routing
- Text Chat और supported vision models के साथ Image Understanding
- PDF, DOCX, TXT, CSV, MD, JSON और XML document extraction
- Browser Speech Recognition और Text-to-Speech
- वैकल्पिक Gemini Live Voice (इसके लिए Live API access और सही server configuration आवश्यक है)
- Browser localStorage में Chat History और Personal Memory
- Cloudflare D1 में Task Management
- PWA app-shell offline caching

## जरूरी Cloudflare Secrets
Cloudflare Pages → Settings → Environment variables में server-side secrets के रूप में सेट करें:
- `SAMANTHA_ACCESS_CODE` — Chat, Search, Tasks और Live Voice API के लिए जरूरी
- `GEMINI_API_KEY` — Gemini, Search और Live Voice के लिए जरूरी
- `OPENAI_API_KEY` — वैकल्पिक
- `OPENROUTER_API_KEY` — वैकल्पिक
- वैकल्पिक model settings: `GEMINI_MODEL`, `OPENAI_MODEL`, `OPENROUTER_MODEL`
- `OPENAI_BASE_URL` केवल trusted HTTPS OpenAI-compatible endpoint के लिए

**Access Code चेतावनी:** Frontend इसे browser localStorage में रखता है ताकि बार-बार डालना न पड़े। यह prototype shared-code gate है, सुरक्षित user-account authentication नहीं। इसे अपना असली password न बनाएँ। Public launch से पहले Cloudflare WAF/rate limiting, spend alerts और proper user authentication लागू करें।

## Deploy
- Cloudflare Pages output directory: `public`
- Build command खाली रखें
- D1 binding का नाम `DB` होना चाहिए और `wrangler.toml` में सही database ID होनी चाहिए।

## Database सावधानी
- `migrations/0001_tasks.sql` शुरुआती schema है।
- `0002_create_task_tables.sql` duplicate migration होने के कारण retire कर दी गई है।
- Existing D1 database पर remote migration चलाने से पहले Cloudflare Dashboard में सभी tables, columns और migration history inspect करें और backup लें।
- App को `nexus_tasks`, `nexus_task_steps` और `nexus_task_events` tables चाहिए।

## Validation
```bash
npm install
npm run check
npm test
```
`npm run check` केवल JavaScript syntax जाँचता है। Tests चुने हुए regression scenarios cover करते हैं; live Cloudflare, D1 और Provider integration का विकल्प नहीं हैं।

## Offline और Android सीमाएँ
Offline में केवल app shell खुल सकता है। AI, Search, Tasks और Live Voice के लिए Internet जरूरी है। इस ZIP में `android/` Native Capacitor Project या signed AAB शामिल नहीं है। इसलिए यह अभी Play Store-ready Android build नहीं है। Android Termux पर Wrangler/Workerd CLI चलना समर्थित नहीं हो सकता; deploy के लिए Cloudflare Pages Git integration या Dashboard उपयोग करें।
