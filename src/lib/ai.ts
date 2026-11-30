export type AIAction = "summarize" | "scenario" | "takeaways";

export const AI_ACTIONS: { id: AIAction; label: string; hint: string }[] = [
  { id: "summarize", label: "لخّص هذا القسم", hint: "ملخص مركّز في نقاط قصيرة" },
  { id: "scenario", label: "حوّل الفكرة إلى سيناريو عملي", hint: "موقف واقعي من الحياة اليومية" },
  { id: "takeaways", label: "استخرج ٣ أفكار رئيسية", hint: "أهم ما يجب أن تتذكره" },
];

/**
 * مفتاح Gemini لا يظهر هنا أبدًا — يُستدعى مسار خادمي (Serverless / Edge Function)
 * يقرأ GEMINI_API_KEY من متغيرات البيئة على الخادم فقط.
 */
const ENDPOINT = import.meta.env.VITE_AI_ENDPOINT || "/api/ai";

export async function askAI(
  action: AIAction,
  text: string,
  meta: { bookTitle: string; page: number },
): Promise<string> {
  if (!navigator.onLine) throw new Error("المساعد الذكي يحتاج اتصالًا بالإنترنت.");
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, text: text.slice(0, 12000), ...meta }),
    });
  } catch {
    throw new Error("تعذّر الوصول إلى خدمة المساعد الذكي.");
  }
  const ctype = res.headers.get("content-type") || "";
  if (!res.ok || !ctype.includes("application/json")) {
    let msg = "خدمة المساعد الذكي غير مفعّلة بعد. انشر دالة /api/ai وأضف GEMINI_API_KEY على الخادم.";
    if (ctype.includes("application/json")) {
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch {
        /* تجاهل */
      }
    }
    throw new Error(msg);
  }
  const data = await res.json();
  if (!data?.result) throw new Error("لم يصل رد من المساعد.");
  return String(data.result);
}
