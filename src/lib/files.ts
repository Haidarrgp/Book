import { loadEpubjs, loadPdfjs } from "./pdf";
import type { BookFormat } from "../types";

export interface FileInfo {
  format: Exclude<BookFormat, "summary">;
  title: string;
  author: string;
  totalPages: number;
  cover?: string;
}

export function detectFormat(file: File): "pdf" | "epub" | null {
  const n = file.name.toLowerCase();
  if (file.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (file.type === "application/epub+zip" || n.endsWith(".epub")) return "epub";
  return null;
}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });

const cleanName = (name: string) => name.replace(/\.(pdf|epub)$/i, "").replace(/[_-]+/g, " ").trim();

export async function inspectFile(file: File): Promise<FileInfo> {
  const format = detectFormat(file);
  if (!format) throw new Error("صيغة غير مدعومة. ارفع ملف PDF أو EPUB.");
  const buf = await file.arrayBuffer();
  const fallbackTitle = cleanName(file.name) || "كتاب بدون عنوان";

  if (format === "pdf") {
    const pdfjs = await loadPdfjs();
    const doc = await pdfjs.getDocument({ data: buf.slice(0) }).promise;
    let title = fallbackTitle;
    let author = "مؤلف غير معروف";
    try {
      const meta = await doc.getMetadata();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const info = meta.info as any;
      if (info?.Title && String(info.Title).trim().length > 2) title = String(info.Title).trim();
      if (info?.Author && String(info.Author).trim()) author = String(info.Author).trim();
    } catch {
      /* تجاهل */
    }
    let cover: string | undefined;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const scale = 360 / base.width;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = vp.width;
      canvas.height = vp.height;
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
      cover = canvas.toDataURL("image/jpeg", 0.72);
    } catch {
      /* الغلاف اختياري */
    }
    const totalPages = doc.numPages;
    doc.destroy();
    return { format, title, author, totalPages, cover };
  }

  const ePub = await loadEpubjs();
  const book = ePub(buf.slice(0));
  await book.ready;
  let title = fallbackTitle;
  let author = "مؤلف غير معروف";
  let cover: string | undefined;
  try {
    const meta = await book.loaded.metadata;
    if (meta.title?.trim()) title = meta.title.trim();
    if (meta.creator?.trim()) author = meta.creator.trim();
  } catch {
    /* تجاهل */
  }
  try {
    const url = await book.coverUrl();
    if (url) {
      const blob = await (await fetch(url)).blob();
      cover = await blobToDataUrl(blob);
    }
  } catch {
    /* الغلاف اختياري */
  }
  book.destroy();
  return { format, title, author, totalPages: 0, cover };
}
