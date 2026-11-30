# رفيق القراءة — Smart Book Reader & Knowledge Hub

React + TypeScript + Tailwind + PDF.js + epub.js. يعمل دون اتصال (IndexedDB) مع مزامنة اختيارية عبر Supabase.

## التشغيل
```bash
npm install
cp .env.example .env   # املأ مفاتيح Supabase (اختياري)
npm run dev
npm run build
```

## Supabase (مزامنة اختيارية)
1. نفّذ `supabase/schema.sql` في SQL Editor.
2. فعّل Anonymous sign-ins من Authentication → Providers.
3. اضبط `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY`.

## المساعد الذكي (Gemini)
المفتاح **على الخادم فقط**:
- Vercel: ضع `GEMINI_API_KEY` في Environment Variables؛ الدالة في `api/ai.ts` (المسار `/api/ai`).
- أو Supabase Edge Function: `supabase/functions/ai` ثم `supabase secrets set GEMINI_API_KEY=...` واضبط `VITE_AI_ENDPOINT`.

## Capacitor / APK
```bash
npm i @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync
npx cap open android
```
الإعداد موجود في `capacitor.config.json` (webDir = `dist`).
عند التغليف داخل APK اضبط `VITE_AI_ENDPOINT` على رابط مطلق للدالة المنشورة.

## الكتب
تأتي الكتب الأربعة كملخصات أفكار مضمّنة. لربط النسخة الكاملة: افتح تفاصيل الكتاب ← «ربط ملف الكتاب».
# Book
