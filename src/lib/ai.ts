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

export interface AIImage {
  /** base64 نقي بلا مقدمة data: */
  data: string;
  mime: string;
}

export interface AskOptions {
  /** صفحات السياق: من/إلى */
  from?: number;
  to?: number;
  /** صور الصفحات الممسوحة ضوئيًا */
  images?: AIImage[];
  /** المقطع المحدد يدويًا (يُرسل منفصلًا ليعطى أولوية) */
  selection?: string;
  /** إشارة إلغاء الطلب */
  signal?: AbortSignal;
}

export interface AskResult {
  text: string;
  /** عدد الصور التي قُرئت فعلًا */
  imagesUsed: number;
}

export class AIError extends Error {
  code: "offline" | "endpoint" | "rejected" | "empty" | "too-large" | "aborted";
  constructor(code: AIError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

function describeHttpError(status: number, serverMsg?: string) {
  if (serverMsg) return serverMsg;
  if (status === 413) return "الطلب أكبر من الحد المسموح. قلّل عدد الصفحات أو أعد المحاولة بصفحة واحدة.";
  if (status === 429) return "تجاوزنا حد الطلبات على خدمة Gemini. انتظر لحظات ثم أعد المحاولة.";
  if (status === 401 || status === 403) return "مفتاح Gemini غير صالح أو غير مصرّح له.";
  if (status >= 500) return "خدمة المساعد الذكي غير جاهزة الآن. أعد المحاولة بعد قليل.";
  return "تعذّر إكمال الطلب.";
}

export async function askAI(
  action: AIAction,
  text: string,
  meta: { bookTitle: string; page: number },
  opts: AskOptions = {},
): Promise<AskResult> {
  if (!navigator.onLine) throw new AIError("offline", "المساعد الذكي يحتاج اتصالًا بالإنترنت.");
  const images = (opts.images ?? []).filter((i) => i?.data);
  const body: Record<string, unknown> = {
    action,
    text: text.slice(0, 28000),
    bookTitle: meta.bookTitle,
    page: meta.page,
  };
  if (opts.from && opts.to && (opts.from !== opts.to || opts.from !== meta.page)) {
    body.from = opts.from;
    body.to = opts.to;
  }
  if (opts.selection && opts.selection.trim().length > 20) body.selection = opts.selection.slice(0, 4000);
  if (images.length) {
    body.images = images.map((i) => ({ data: i.data, mime: i.mime || "image/jpeg" }));
  }

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") throw new AIError("aborted", "أُلغي الطلب.");
    throw new AIError("endpoint", "تعذّر الوصول إلى خدمة المساعد الذكي.");
  }

  const ctype = res.headers.get("content-type") || "";
  const isJson = ctype.includes("application/json");
  if (!res.ok) {
    let msg: string | undefined;
    if (isJson) {
      try {
        const j = await res.json();
        if (j?.error) msg = String(j.error);
      } catch {
        /* تجاهل */
      }
    }
    // دالة قديمة لا تعرف الصور بعد → أعد المحاولة بلا صور بدل إظهار خطأ
    if (images.length && (res.status === 400 || res.status === 413 || res.status === 422)) {
      return askAI(action, text, meta, { ...opts, images: [] });
    }
    if (!isJson && res.status >= 400 && !msg) {
      throw new AIError(
        "endpoint",
        "خدمة المساعد الذكي غير مفعّلة بعد. انشر دالة /api/ai وأضف GEMINI_API_KEY على الخادم.",
      );
    }
    throw new AIError("rejected", describeHttpError(res.status, msg));
  }
  if (!isJson) {
    throw new AIError(
      "endpoint",
      "خدمة المساعد الذكي غير مفعّلة بعد. انشر دالة /api/ai وأضف GEMINI_API_KEY على الخادم.",
    );
  }

  const data = await res.json();
  const result = String(data?.result ?? "").trim();
  if (!result) throw new AIError("empty", "لم يصل رد من المساعد.");
  return {
    text: result,
    imagesUsed: typeof data?.imagesUsed === "number" ? data.imagesUsed : images.length,
  };
}
