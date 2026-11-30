// Supabase Edge Function (Deno) — بديل لمسار /api/ai
// النشر:  supabase functions deploy ai --no-verify-jwt
// المفتاح: supabase secrets set GEMINI_API_KEY=xxxx   (على الخادم فقط)
// ثم اضبط VITE_AI_ENDPOINT=https://<project>.supabase.co/functions/v1/ai
//
// يدعم النص الرقمي من عدة صفحات + صور الصفحات الممسوحة ضوئيًا (Gemini Vision).

// @ts-nocheck
const MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
const MAX_IMAGES = 4;
const MAX_TEXT = 28000;
const MAX_BODY_BYTES = 6_000_000;
const MAX_PAGES = 10;

const PROMPTS: Record<string, string> = {
  summarize:
    "لخّص النص التالي بالعربية الفصحى المبسّطة في 4 إلى 6 نقاط قصيرة وواضحة، دون إضافة معلومات من خارج النص. إن أُرفقت صور لصفحات، فاقرأ ما فيها من نص ثم لخّصه.",
  scenario:
    "اشرح الفكرة الأساسية في النص التالي من خلال سيناريو واقعي عملي من الحياة اليومية أو العمل بالعربية: الموقف، ثم الخطوات، ثم النتيجة. إن أُرفقت صور صفحات فاعتمد على نصها.",
  takeaways:
    "استخرج من النص التالي 3 أفكار رئيسية بالضبط بالعربية، كل فكرة بعنوان قصير وجملة توضيحية واحدة، وانتهِ بسؤال تأمّلي واحد. إن أُرفقت صور صفحات فاستخرج الأفكار مما فيها.",
};

const SYSTEM = [
  "أنت رفيق قراءة ذكي يتحدث العربية بوضوح وإيجاز. لا تختلق اقتباسات.",
  "عند إرفاق صور صفحات ممسوحة ضوئيًا: اقرأ النص العربي في الصورة بعناية،",
  "حافظ على ترتيب الفقرات، وتجاهل الترويسات وأرقام الصفحات والزخارف.",
  "إن كانت الصفحة غير مقروءة فاذكر ذلك باختصار بدل التخمين.",
].join(" ");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "GEMINI_API_KEY غير مضبوط" }, 500);

  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return json({ error: "حجم السياق كبير جدًا. قلّل عدد الصفحات وأعد المحاولة." }, 413);
  }

  let body: Record<string, any>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "طلب غير صالح" }, 400);
  }

  const action = String(body.action ?? "");
  const instruction = PROMPTS[action];
  if (!instruction) return json({ error: "إجراء غير معروف" }, 400);

  const text = String(body.text ?? "").slice(0, MAX_TEXT);
  const selection = String(body.selection ?? "").slice(0, 4000);
  const images = Array.isArray(body.images)
    ? body.images.filter((i: any) => i && typeof i.data === "string").slice(0, MAX_IMAGES)
    : [];
  if (text.trim().length < 10 && !selection.trim() && !images.length) {
    return json({ error: "لا يوجد محتوى كافٍ للتحليل" }, 400);
  }

  const page = Number(body.page) || 0;
  const from = Number(body.from) || page;
  const to = Number(body.to) || page;
  if (Math.abs(to - from) + 1 > MAX_PAGES && !images.length) {
    return json({ error: `أقصى نطاق للتحليل ${MAX_PAGES} صفحات في الطلب الواحد.` }, 400);
  }
  const range = from === to ? `الصفحة ${page}` : `الصفحات ${Math.min(from, to)}–${Math.max(from, to)}`;

  const parts: any[] = [
    {
      text: [
        instruction,
        "",
        `الكتاب: ${String(body.bookTitle ?? "").slice(0, 200)} — ${range}`,
        "قد يُرفق نص رقمي مستخرج من الصفحات، و/أو صور لصفحات ممسوحة ضوئيًا.",
      ].join("\n"),
    },
  ];
  if (selection.trim()) parts.push({ text: `المقطع المحدد من الصفحة:\n"""\n${selection}\n"""` });
  if (text.trim()) parts.push({ text: `النص الرقمي المستخرج (مرتّب):\n"""\n${text}\n"""` });
  images.forEach((img: any, i: number) => {
    parts.push({ text: `صورة الصفحة ${i + 1} من ${images.length} (اقرأ ما فيها من نص):` });
    parts.push({ inlineData: { mimeType: img.mime || "image/jpeg", data: img.data } });
  });
  parts.push({ text: "أجب بالعربية فقط، بصيغة مختصرة قابلة للقراءة على شاشة هاتف، وبلا مقدمات." });

  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
      }),
    },
  );
  const data = await r.json();
  if (!r.ok) return json({ error: data?.error?.message || "فشل Gemini" }, 502);
  const result = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((p: any) => p.text ?? "")
    .join("")
    .trim();
  if (!result) {
    const block = data?.promptFeedback?.blockReason;
    return json(
      { error: block ? "رفض النموذج معالجة هذا المحتوى." : "لم يصل رد من Gemini." },
      502,
    );
  }
  return json({ result, imagesUsed: images.length, model: MODEL });
});
