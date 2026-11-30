import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { loadPdfjs } from "./pdf";

/**
 * تحويل صفحات PDF المصوّرة إلى صور وإرسالها إلى Gemini.
 *
 * - نحاول أولًا نص الصفحة الرقمي المنظّم (textLayout) لأنه أرخص وأسرع.
 * - إن كانت الصفحة صورة ممسوحة (بلا طبقة نص)، نرسمها على canvas ونرسلها
 *   كصورة JPEG إلى نموذج Gemini المرئي.
 */

export interface PageImage {
  /** "data:image/jpeg;base64,…" */
  dataUrl: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
}

export interface RenderOptions {
  /** أقصى عرض بالبكسل (ارتفاع الصفحة يتناسب) */
  maxWidth?: number;
  quality?: number;
  /** منطقة مقصوصة بالبكسلات (لتحديد جزء من الصفحة) */
  crop?: { x: number; y: number; width: number; height: number };
}

/** أقصى عدد ميغابكسل لكل صورة — أعلى من ذلك يُصغّر تلقائيًا */
const MAX_PIXELS = 2_400_000;

export async function renderPageImage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  opts: RenderOptions = {},
): Promise<PageImage> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });

  let targetW = opts.maxWidth ?? 1240;
  const ratio = base.height / base.width;
  let targetH = targetW * ratio;
  if (targetW * targetH > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / (targetW * targetH));
    targetW = Math.floor(targetW * k);
    targetH = Math.floor(targetH * k);
  }

  const scale = targetW / base.width;
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

  let out = canvas;
  const crop = opts.crop;
  if (crop && crop.width > 8 && crop.height > 8) {
    const cw = Math.min(canvas.width, Math.round(crop.width));
    const ch = Math.min(canvas.height, Math.round(crop.height));
    const cx = Math.max(0, Math.min(canvas.width - cw, Math.round(crop.x)));
    const cy = Math.max(0, Math.min(canvas.height - ch, Math.round(crop.y)));
    const c2 = document.createElement("canvas");
    c2.width = cw;
    c2.height = ch;
    const g = c2.getContext("2d", { alpha: false })!;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, cw, ch);
    g.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
    out = c2;
  }

  const quality = opts.quality ?? 0.82;
  const dataUrl = out.toDataURL("image/jpeg", quality);
  return {
    dataUrl,
    mime: "image/jpeg",
    width: out.width,
    height: out.height,
    bytes: Math.round((dataUrl.length - "data:image/jpeg;base64,".length) * 0.75),
  };
}

/** هل الصفحة تبدو صورة ممسوحة (نص رقمي قليل جدًا مع وجود محتوى رسومي)؟ */
export async function pageLooksScanned(doc: PDFDocumentProxy, pageNumber: number, digitalChars: number): Promise<boolean> {
  if (digitalChars >= 40) return false;
  try {
    const page: PDFPageProxy = await doc.getPage(pageNumber);
    const ops = await page.getOperatorList();
    const { OPS } = await loadPdfjs();
    const imageOps = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
    let images = 0;
    for (const fn of ops.fnArray) if (imageOps.has(fn as number)) images++;
    // صفحة فيها صورة كبيرة ونص رقمي شبه معدوم = مسح ضوئي
    return images > 0 || digitalChars < 8;
  } catch {
    return digitalChars < 8;
  }
}

/** نسخ مصغّرة من الصور لتقليل حجم الطلب عند إرسال عدة صفحات */
export function shrinkDataUrl(dataUrl: string, maxWidth = 900, quality = 0.72): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxWidth) return resolve(dataUrl);
      const scale = maxWidth / img.width;
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const g = c.getContext("2d", { alpha: false })!;
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/** حذف مقدمة data URL للحصول على base64 نقي */
export function stripDataUrl(dataUrl: string): string {
  const i = dataUrl.indexOf(",");
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}
