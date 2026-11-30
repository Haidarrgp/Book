/**
 * Serverless Function (Vercel / متوافقة مع Netlify بتعديل بسيط)
 * المفتاح يُقرأ فقط من متغير البيئة على الخادم: GEMINI_API_KEY
 * لا يتم تضمينه في كود الواجهة نهائيًا.
 *
 * يدعم:
 *  - نصًا رقميًا مستخرجًا من عدة صفحات (text + from/to).
 *  - صور صفحات ممسوحة ضوئيًا (images: base64) — يقرؤها Gemini المرئي.
 *
 * ملاحظة: Vercel يحدّ جسم الطلب افتراضيًا بـ 4.5MB؛ نتحقق قبل الإرسال
 * ونرجع رسالة عربية واضحة بدل خطأ 413 مبهم.
 */
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

/** أقصى حجم لجسم الطلب نقبله (بايت) */
const MAX_BODY_BYTES = 4_400_000;
/** أقصى عدد صور في الطلب */
const MAX_IMAGES = 4;
/** أقصى عدد صفحات نصية في السياق */
const MAX_PAGES = 10;
/** حد النص المرسل */
const MAX_TEXT = 28000;

const PROMPTS: Record<string, string> = {
  summarize:
    "لخّص النص التالي بالعربية الفصحى المبسّطة في 4 إلى 6 نقاط قصيرة وواضحة، دون إضافة معلومات من خارج النص. إن أُرفقت صور لصفحات، فاقرأ ما فيها من نص ودوّنه أولًا بدقة ثم لخّصه.",
  scenario:
    "اشرح الفكرة الأساسية في النص التالي من خلال سيناريو واقعي عملي من الحياة اليومية أو العمل بالعربية: قدّم الموقف، ثم ماذا يفعل الشخص خطوة بخطوة تطبيقًا للفكرة، ثم النتيجة. اجعله قصيرًا وملموسًا. إن أُرفقت صور صفحات، فاعتمد على ما فيها من نص.",
  takeaways:
    "استخرج من النص التالي 3 أفكار رئيسية بالضبط بالعربية، كل فكرة بعنوان قصير وجملة توضيحية واحدة، وانتهِ بسؤال تأمّلي واحد. إن أُرفقت صور صفحات، فاستخرج الأفكار مما فيها.",
};

const SYSTEM = [
  "أنت رفيق قراءة ذكي يتحدث العربية بوضوح وإيجاز. لا تختلق اقتباسات.",
  "عند إرفاق صور صفحات ممسوحة ضوئيًا: اقرأ النص العربي في الصورة بعناية،",
  "حافظ على ترتيب الفقرات، وتجاهل الترويسات وأرقام الصفحات والزخارف.",
  "إن كانت الصفحة غير مقروءة فاذكر ذلك باختصار بدل التخمين.",
].join(" ");

interface ImagePart {
  data: string;
  mime?: string;
}

interface ReqLike {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (body: unknown) => void;
  setHeader?: (k: string, v: string) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method === "OPTIONS") {
    res.status(204).json({});
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    res.status(500).json({ error: "GEMINI_API_KEY غير مضبوط على الخادم." });
    return;
  }

  const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    res.status(413).json({
      error: "حجم السياق كبير جدًا. قلّل عدد الصفحات أو أرسل صفحة واحدة في كل طلب.",
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body as Record<string, unknown>) || {};
  } catch {
    res.status(400).json({ error: "طلب غير صالح." });
    return;
  }

  const action = String(body.action ?? "");
  const instruction = PROMPTS[action];
  const text = typeof body.text === "string" ? body.text.slice(0, MAX_TEXT) : "";
  const selection = typeof body.selection === "string" ? body.selection.slice(0, 4000) : "";
  const images: ImagePart[] = Array.isArray(body.images)
    ? (body.images as ImagePart[])
        .filter((i) => i && typeof i.data === "string" && i.data.length > 0)
        .slice(0, MAX_IMAGES)
    : [];

  if (!instruction) {
    res.status(400).json({ error: "طلب غير صالح: إجراء غير معروف." });
    return;
  }
  if (text.trim().length < 10 && !selection.trim() && !images.length) {
    res.status(400).json({ error: "لا يوجد نص أو صورة كافية للتحليل." });
    return;
  }

  const bookTitle = String(body.bookTitle ?? "").slice(0, 200);
  const page = Number(body.page) || 0;
  const from = Number(body.from) || page;
  const to = Number(body.to) || page;
  const range = from === to ? `الصفحة ${page}` : `الصفحات ${Math.min(from, to)}–${Math.max(from, to)}`;
  const pageCount = Math.abs(to - from) + 1;
  if (pageCount > MAX_PAGES && !images.length) {
    res.status(400).json({ error: `أقصى نطاق للتحليل ${MAX_PAGES} صفحات تقريبًا في الطلب الواحد.` });
    return;
  }

  const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [];
  const ctxHead = [
    instruction,
    "",
    `الكتاب: ${bookTitle} — ${range}`,
    "قد يُرفق نص رقمي مستخرج من الصفحات، و/أو صور لصفحات ممسوحة ضوئيًا.",
  ].join("\n");
  parts.push({ text: ctxHead });

  if (selection.trim()) {
    parts.push({ text: `المقطع المحدد من الصفحة (ركّز عليه أولًا):\n"""\n${selection}\n"""` });
  }
  if (text.trim()) {
    parts.push({ text: `النص الرقمي المستخرج (مرتّب حسب الأعمدة والفقرات):\n"""\n${text}\n"""` });
  }
  images.forEach((img, i) => {
    parts.push({ text: `صورة الصفحة ${i + 1} من ${images.length} (اقرأ ما فيها من نص):` });
    parts.push({ inlineData: { mimeType: img.mime || "image/jpeg", data: img.data } });
  });
  parts.push({
    text: "أجب بالعربية فقط، بصيغة مختصرة قابلة للقراءة على شاشة هاتف، وبلا مقدمات.",
  });

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
      }),
    });
    const data = await r.json();
    if (!r.ok) {
      res.status(502).json({ error: data?.error?.message || "فشل الاتصال بـ Gemini." });
      return;
    }
    const result = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text || "")
      .join("")
      .trim();
    if (!result) {
      const block = data?.promptFeedback?.blockReason;
      res.status(502).json({
        error: block ? "رفض النموذج معالجة هذا المحتوى. جرّب صفحة أخرى." : "لم يصل رد من Gemini.",
      });
      return;
    }
    res.status(200).json({ result, imagesUsed: images.length, model: MODEL });
  } catch {
    res.status(502).json({ error: "تعذّر الاتصال بخدمة Gemini." });
  }
}
