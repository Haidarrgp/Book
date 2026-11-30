/**
 * Serverless Function (Vercel / متوافقة مع Netlify بتعديل بسيط)
 * المفتاح يُقرأ فقط من متغير البيئة على الخادم: GEMINI_API_KEY
 * لا يتم تضمينه في كود الواجهة نهائيًا.
 */
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const PROMPTS: Record<string, string> = {
  summarize:
    "لخّص النص التالي بالعربية الفصحى المبسّطة في 4 إلى 6 نقاط قصيرة وواضحة، دون إضافة معلومات من خارج النص.",
  scenario:
    "اشرح الفكرة الأساسية في النص التالي من خلال سيناريو واقعي عملي من الحياة اليومية أو العمل بالعربية: قدّم الموقف، ثم ماذا يفعل الشخص خطوة بخطوة تطبيقًا للفكرة، ثم النتيجة. اجعله قصيرًا وملموسًا.",
  takeaways:
    "استخرج من النص التالي 3 أفكار رئيسية بالضبط بالعربية، كل فكرة بعنوان قصير وجملة توضيحية واحدة، وانتهِ بسؤال تأمّلي واحد.",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    res.status(500).json({ error: "GEMINI_API_KEY غير مضبوط على الخادم." });
    return;
  }
  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
  const { action, text, bookTitle, page } = body;
  const instruction = PROMPTS[action as string];
  if (!instruction || typeof text !== "string" || text.trim().length < 10) {
    res.status(400).json({ error: "طلب غير صالح أو نص قصير جدًا." });
    return;
  }

  const prompt = `${instruction}\n\nالكتاب: ${String(bookTitle || "")} — الصفحة ${Number(page) || ""}\n\nالنص:\n"""\n${text.slice(0, 12000)}\n"""`;

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: "أنت رفيق قراءة ذكي يتحدث العربية بوضوح وإيجاز. لا تختلق اقتباسات." }],
          },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.6, maxOutputTokens: 900 },
        }),
      },
    );
    const data = await r.json();
    if (!r.ok) {
      res.status(502).json({ error: data?.error?.message || "فشل الاتصال بـ Gemini." });
      return;
    }
    const result = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || "")
      .join("")
      .trim();
    res.status(200).json({ result: result || "" });
  } catch {
    res.status(502).json({ error: "تعذّر الاتصال بخدمة Gemini." });
  }
}
