import type * as PdfJs from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";

let lib: Promise<typeof PdfJs> | null = null;

/** تحميل PDF.js بشكل كسول مع عامل (Worker) مضمّن لدعم العمل دون اتصال */
export function loadPdfjs() {
  if (!lib) {
    lib = (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
      return pdfjs;
    })();
  }
  return lib;
}

export async function loadEpubjs() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m: any = await import("epubjs");
  return (m.default?.default ?? m.default ?? m) as typeof import("epubjs").default;
}
