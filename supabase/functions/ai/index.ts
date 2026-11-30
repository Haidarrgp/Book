// Supabase Edge Function (Deno) — بديل لمسار /api/ai
// النشر:  supabase functions deploy ai
// المفتاح: supabase secrets set GEMINI_API_KEY=xxxx   (على الخادم فقط)
// ثم اضبط VITE_AI_ENDPOINT=https://<project>.supabase.co/functions/v1/ai

// @ts-nocheck
const MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";

const PROMPTS: Record<string, string> = {
  summarize:
    "لخّص النص التالي بالعربية الفصحى المبسّطة في 4 إلى 6 نقاط قصيرة وواضحة، دون إضافة معلومات من خارج النص.",
  scenario:
    "اشرح الفكرة الأساسية في النص التالي من خلال سيناريو واقعي عملي من الحياة اليومية أو العمل بالعربية: الموقف، ثم الخطوات، ثم النتيجة.",
  takeaways:
    "استخرج من النص التالي 3 أفكار رئيسية بالضبط بالعربية، كل فكرة بعنوان قصير وجملة توضيحية واحدة، وانتهِ بسؤال تأمّلي واحد.",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return new Response(JSON.stringify({ error: "GEMINI_API_KEY غير مضبوط" }), { status: 500, headers: cors });

  const { action, text, bookTitle, page } = await req.json();
  const instruction = PROMPTS[action];
  if (!instruction || typeof text !== "string" || text.trim().length < 10) {
    return new Response(JSON.stringify({ error: "طلب غير صالح" }), { status: 400, headers: cors });
  }
  const prompt = `${instruction}\n\nالكتاب: ${bookTitle ?? ""} — الصفحة ${page ?? ""}\n\nالنص:\n"""\n${text.slice(0, 12000)}\n"""`;

  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.6, maxOutputTokens: 900 },
    }),
  });
  const data = await r.json();
  if (!r.ok) return new Response(JSON.stringify({ error: data?.error?.message || "فشل Gemini" }), { status: 502, headers: cors });
  const result = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
  return new Response(JSON.stringify({ result }), { headers: cors });
});
