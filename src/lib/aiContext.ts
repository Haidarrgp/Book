import type { TextItemLike } from "./textLayout";
import { isScannedPage, layoutPageText, readableChars } from "./textLayout";

/**
 * بناء سياق التحليل لعدة صفحات مع احترام حدود الطلب والسرعة:
 * - نص رقمي منظّم لكل صفحة (textLayout).
 * - صور الصفحات الممسوحة ضوئيًا (Gemini يقرأها).
 * - سقف للمحارف وعدد الصور وحجم الطلب.
 */

/** حد الخادم للنص المرسل (api/ai) */
export const MAX_TEXT_CHARS = 28000;
/** أقصى عدد صفحات في سياق واحد */
export const MAX_PAGES = 8;
/** أقصى عدد صور في طلب واحد (حد Gemini 16، ونحتفظ بها أصغر لسرعة الرفع) */
export const MAX_IMAGES = 4;
/** أقصى حجم إجمالي للصور بالبايت المضغوطة (base64) */
export const MAX_IMAGE_BYTES = 3_400_000;
/** عتبة اعتبار الصفحة ممسوحة ضوئيًا */
export const SCANNED_THRESHOLD = 40;
/** حد المتصفح التقريبي لحجم حمولة الطلب */
export const MAX_PAYLOAD_BYTES = 4_600_000;

export type PageKind = "digital" | "scanned" | "empty" | "unsupported";

export interface PageExtract {
  page: number;
  kind: PageKind;
  /** النص المنظّم (للصفحات الرقمية) */
  text: string;
  /** عدد المحارف غير الفارغة */
  chars: number;
  /** عدد الأعمدة المكتشفة */
  columns: number;
  /** صورة الصفحة (للصفحات الممسوحة) */
  image?: string;
  /** ملاحظة قصيرة للمستخدم */
  note?: string;
}

export interface ContextInput {
  /** الصفحة الأساسية (التي يقف عليها القارئ) */
  page: number;
  /** إجمالي صفحات الكتاب */
  total: number;
  /** النص المحدد يدويًا من الصفحة (أولوية قصوى) */
  selection?: string;
  /** الصفحة التي تملك مستندًا (PDF) لاستخراج النص/الصور */
  source?: {
    /** نص الصفحة الخام من PDF.js */
    rawText: (page: number) => Promise<TextItemLike[]>;
    /** صورة الصفحة، أو null إن لم يكن المصدر قابلًا للرسم */
    image: (page: number) => Promise<string | null>;
    /** عرض الصفحة بالنقاط */
    pageWidth?: () => Promise<number>;
  };
  /** نطاق الصفحات المطلوب إضافته */
  from: number;
  to: number;
  /** أولوية: النص أم الصور؟ */
  preferImages?: boolean;
}

export interface BuiltContext {
  text: string;
  images: string[];
  /** وصف موجز لعرضه في الواجهة */
  summary: string;
  pages: PageExtract[];
  /** هل تم اختصار شيء بسبب الحدود */
  trimmed: boolean;
  /** عدد الصفحات التي أُرسلت كصور */
  imagePages: number;
  /** هل السياق يغطي صفحات لم تُقرأ رقميًا */
  hasScanned: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function pageList(from: number, to: number, max: number) {
  const a = clamp(Math.min(from, to), 1, Math.max(1, to || from));
  const b = clamp(Math.max(from, to), 1, Number.MAX_SAFE_INTEGER);
  const pages: number[] = [];
  for (let p = a; p <= b && pages.length < max; p++) pages.push(p);
  return pages;
}

/**
 * يفضّل الصفحة الحالية ثم ما حولها، ثم يمتد للنطاق المطلوب.
 */
export function pickPages(page: number, from: number, to: number, total: number, max = MAX_PAGES): number[] {
  const hi = Math.max(1, total || Math.max(to, page));
  const wanted = pageList(clamp(from, 1, hi), clamp(to, 1, hi), max * 3);
  const order: number[] = [];
  const push = (p: number) => {
    const q = clamp(p, 1, hi);
    if (!order.includes(q) && order.length < max) order.push(q);
  };
  push(page);
  // يمين الصفحة الحالية ثم شمالها ضمن النطاق
  const right = wanted.filter((p) => p > page).sort((a, b) => a - b);
  const left = wanted.filter((p) => p < page).sort((a, b) => b - a);
  const pool = wanted.includes(page) ? [...right, ...left] : [...wanted];
  // نأخذ الصفحات الأقرب أولًا (السرد العربي: التالية قبل السابقة)
  const near = pool.sort((a, b) => Math.abs(a - page) - Math.abs(b - page) || a - b);
  near.forEach(push);
  return order.sort((a, b) => a - b);
}

export async function extractPage(
  p: number,
  source: NonNullable<ContextInput["source"]>,
): Promise<PageExtract> {
  let text = "";
  let columns = 1;
  try {
    const items = await source.rawText(p);
    const width = source.pageWidth ? await source.pageWidth() : undefined;
    const laid = layoutPageText(items, { pageWidth: width });
    text = laid.text;
    columns = laid.columns;
  } catch {
    text = "";
  }
  const chars = readableChars(text);
  if (!isScannedPage(text, SCANNED_THRESHOLD)) {
    return { page: p, kind: "digital", text, chars, columns };
  }
  try {
    const img = await source.image(p);
    if (img) {
      return {
        page: p,
        kind: "scanned",
        text,
        chars,
        columns,
        image: img,
        note: chars > 0 ? "صورة ممسوحة — أُرسلت كصورة" : "صورة ممسوحة",
      };
    }
  } catch {
    /* لا يمكن الرسم */
  }
  return {
    page: p,
    kind: chars > 0 ? "digital" : "empty",
    text,
    chars,
    columns,
    note: chars > 0 ? undefined : "لا يوجد نص ولا صورة قابلة للقراءة",
  };
}

function fmtRange(pages: number[]) {
  if (!pages.length) return "";
  const sorted = [...pages].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = prev = sorted[i];
  }
  parts.push(start === prev ? `${start}` : `${start}–${prev}`);
  return parts.join("، ");
}

/** يبني نص السياق المرسل (عناوين صفحات + محتوى) */
export function composeContextText(
  pages: PageExtract[],
  opts: { bookTitle: string; selection?: string; maxChars?: number },
): { text: string; trimmed: boolean } {
  const maxChars = opts.maxChars ?? MAX_TEXT_CHARS;
  const blocks: string[] = [];
  let used = 0;
  let trimmed = false;
  for (const p of pages) {
    if (p.kind === "empty") continue;
    const body = p.text.trim();
    if (!body && !p.image) continue;
    const head = p.image
      ? `—— صفحة ${p.page} (صورة ممسوحة ضوئيًا، اقرأ نصها من الصورة المرفقة) ——`
      : `—— صفحة ${p.page}${p.columns > 1 ? ` (${p.columns} أعمدة)` : ""} ——`;
    const piece = body ? `${head}\n${body}` : head;
    if (used + piece.length > maxChars) {
      const room = Math.max(0, maxChars - used - head.length - 2);
      if (room > 120) {
        blocks.push(`${head}\n${body.slice(0, room)}…`);
        used += head.length + room;
      }
      trimmed = true;
      break;
    }
    blocks.push(piece);
    used += piece.length;
  }
  const sel = opts.selection?.trim();
  const selBlock =
    sel && sel.length > 20
      ? `—— المقطع المحدد من الصفحة (ركّز عليه بالدرجة الأولى) ——\n«${sel.slice(0, 4000)}»\n\n`
      : "";
  const header = `الكتاب: ${opts.bookTitle}\nالصفحات في هذا السياق: ${fmtRange(pages.map((p) => p.page))}\n\n`;
  return { text: `${selBlock}${header}${blocks.join("\n\n")}`.slice(0, maxChars + selBlock.length + header.length), trimmed };
}

/** تقدير حجم حمولة JSON بالبايت */
export function payloadBytes(text: string, images: string[]): number {
  let n = text.length + 600;
  for (const img of images) n += img.length;
  return Math.round(n * 1.02);
}

/** يختار الصور التي تتسع ضمن حدود الحجم */
export function fitImages(images: string[], maxCount = MAX_IMAGES, maxBytes = MAX_IMAGE_BYTES): string[] {
  const out: string[] = [];
  let total = 0;
  for (const img of images) {
    if (out.length >= maxCount) break;
    const size = Math.round(img.length * 0.75);
    if (total + size > maxBytes) continue;
    out.push(img);
    total += size;
  }
  return out;
}

export const aiLimits = {
  maxText: MAX_TEXT_CHARS,
  maxPages: MAX_PAGES,
  maxImages: MAX_IMAGES,
  maxImageBytes: MAX_IMAGE_BYTES,
  maxPayload: MAX_PAYLOAD_BYTES,
};
