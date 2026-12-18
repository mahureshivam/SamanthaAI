# Samantha AI Ultimate v2.1

यह v2.1, v2.0 foundation का reliability-focused upgrade है। यह Web/PWA + Cloud backend + शुरुआती Capacitor Android shell के लिए बनाया गया है।

## v2.1 में क्या नया है
- **Local Memory Center:** उपयोगकर्ता अपनी यादें/निर्देश जोड़, देख और हटा सकता है। Memory इसी browser के localStorage में रहती है।
- **Plan Mode:** मॉडल को task plan, prerequisites, risks और first action देने के लिए निर्देशित करता है। यह अपने-आप external actions execute नहीं करता।
- **Image input foundation:** JPG/PNG/WebP image को OpenAI-compatible या Gemini vision-capable model तक भेज सकता है। चुना हुआ model vision support करता हो और provider key configured होनी चाहिए।
- **Text file input:** TXT, MD, CSV, JSON, HTML और LOG files पढ़कर chat context में जोड़ता है। PDF parsing अभी शामिल नहीं है।
- **Chat export:** conversation JSON file के रूप में export की जा सकती है।
- **Voice:** browser speech recognition और text-to-speech, voice selection और stop voice.
- **Hybrid AI routing:** Gemini और OpenAI-compatible provider के बीच automatic fallback (दूसरी key configured होने पर)।
- **Transient error retry:** 429/5xx/network errors पर सीमित exponential backoff और jitter के साथ retry.
- **Provider diagnostics:** API error response में provider failure detail और health endpoint में configured-provider flags.
- **Health endpoint:** `/api/health` में provider/configuration flags और capability/limitation summary.
- **Server-side secrets:** provider API keys browser code में नहीं रखी जातीं।

## Install / Deploy
1. ZIP extract करें।
2. पूरे `SamanthaAI_Ultimate_v2.1` folder के अंदर की सभी files GitHub repository की root में upload करें। Folder के अंदर extra nested project folder न बनाएं।
3. Cloudflare Pages को उसी GitHub repository से connect करें।
4. Framework preset `None`, build command खाली, output directory `public` रखें।
5. `docs/DEPLOY_HI.md` के अनुसार Cloudflare secrets सेट करें और deploy करें।

## जरूरी सीमाएँ — ईमानदार स्थिति
यह अभी भी foundation/prototype है, all-capability finished AI नहीं।
- Offline mode में असली on-device LLM bundled नहीं है; केवल छोटे rule-based replies हैं।
- Memory local browser storage में है; encrypted cloud sync या multi-device sync नहीं है।
- Plan Mode plans बनाता है; autonomous executor या external tool actions नहीं हैं।
- Image understanding provider/model support पर निर्भर है।
- Text file reader में PDF, DOCX, XLSX और scanned document parsing नहीं है।
- Browser voice APIs हर browser/device में उपलब्ध नहीं होतीं।
- Native Android actions, background wake word, notifications, calendar, SMS, calls और app control लागू नहीं हैं।
- Shared access code prototype gate है, production-grade authentication नहीं।

## Security & privacy
- `OPENAI_API_KEY`, `GEMINI_API_KEY` और `SAMANTHA_ACCESS_CODE` केवल Cloudflare Pages server-side Secrets में रखें।
- Local memory को sensitive passwords, OTPs, bank details या निजी secrets के लिए इस्तेमाल न करें।
- Local memory AI request के साथ server को भेजी जाती है ताकि जवाब में उसका उपयोग हो सके।
- Chat history और memory browser localStorage में हैं; browser data clear होने पर मिट सकती हैं।
- Production launch से पहले authentication, rate limiting, cost controls, privacy review और security testing आवश्यक हैं।
