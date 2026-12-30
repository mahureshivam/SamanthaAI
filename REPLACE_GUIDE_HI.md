# पुराना NEXUS Project सुरक्षित तरीके से Replace कैसे करें

1. अपने मौजूदा `SamanthaAI` folder और database का backup रखें।
2. नई ZIP extract करें।
3. Extract हुए `SamanthaAI-main` folder के **अंदर की files और folders** अपने मौजूदा project root में copy करें।
4. अपने मौजूदा project का `.git/` folder delete या overwrite न करें। इससे Git history सुरक्षित रहेगी।
5. Cloudflare Pages में मौजूदा D1 binding `DB` और database को delete न करें।
6. Cloudflare Pages secrets में `SAMANTHA_ACCESS_CODE` और जिन providers का उपयोग करना है उनकी API keys मौजूद रखें।
7. Existing D1 database पर remote migration command न चलाएँ। पहले Dashboard में schema और migration history verify करें।
8. Supported Node.js environment में `npm run check` और `npm test` चलाएँ।
9. Deploy के बाद `/api/health`, Chat, Image, Search, Tasks और Live Voice को वास्तविक provider credentials के साथ अलग-अलग test करें।

**Android note:** इस ZIP में Native `android/` project नहीं है। अभी इसे PWA/Cloudflare source replacement समझें, APK/AAB नहीं।
**Termux note:** Wrangler/Workerd CLI Android Termux पर unsupported हो सकता है। Deployment के लिए Cloudflare Pages Git integration या Dashboard का उपयोग करें।
