import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Loader2 } from "lucide-react";
import { loadPdfjs } from "../lib/pdf";
import { layoutPageText, naivePageText, readableChars, isScannedPage } from "../lib/textLayout";
import { cn } from "../utils/cn";
import { renderPageImage } from "../lib/pageImage";
import { useGestures, type GestureCallbacks } from "./gestures";
import type { ViewerApi, ViewerProps } from "./types";

export const PdfView = forwardRef<ViewerApi, ViewerProps & { file: Blob }>(function PdfView(props, ref) {
  const { file, initialPage, initialScroll, zoom, night, compact, onRelocate, onReady, onError } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(initialPage);
  const [width, setWidth] = useState(0);
  const [rendering, setRendering] = useState(true);
  const taskRef = useRef<RenderTask | null>(null);
  const restoreScroll = useRef<number | null>(initialScroll);
  const relocateRef = useRef(onRelocate);
  relocateRef.current = onRelocate;
  const pageRef = useRef(page);
  pageRef.current = page;
  const totalRef = useRef(0);

  // الإيماءات
  const cbRef = useRef<GestureCallbacks>(props);
  cbRef.current = {
    onTap: props.onTap,
    onSwipe: props.onSwipe,
    canSwipe: () => {
      const el = scrollRef.current;
      return !!el && el.scrollWidth <= el.clientWidth + 4;
    },
  };
  useGestures(scrollRef, cbRef);

  // تحميل المستند
  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      try {
        const [pdfjs, buf] = await Promise.all([loadPdfjs(), file.arrayBuffer()]);
        const d = await pdfjs.getDocument({ data: buf }).promise;
        if (cancelled) return void d.destroy();
        loaded = d;
        totalRef.current = d.numPages;
        setPage((p) => Math.min(Math.max(1, p), d.numPages));
        setDoc(d);
        onReady(d.numPages);
      } catch {
        if (!cancelled) onError("تعذّر فتح ملف PDF. قد يكون تالفًا أو محميًا بكلمة مرور.");
      }
    })();
    return () => {
      cancelled = true;
      loaded?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  // قياس عرض الحاوية
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // رسم الصفحة
  useEffect(() => {
    if (!doc || !width) return;
    let cancelled = false;
    (async () => {
      setRendering(true);
      try {
        if (taskRef.current) {
          taskRef.current.cancel();
          try {
            await taskRef.current.promise;
          } catch {
            /* أُلغي */
          }
        }
        const pg = await doc.getPage(page);
        if (cancelled) return;
        const base = pg.getViewport({ scale: 1 });
        const cssW = Math.max(120, (width - 24) * zoom);
        const scale = cssW / base.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const vp = pg.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current!;
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${(cssW / base.width) * base.height}px`;
        const task = pg.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp });
        taskRef.current = task;
        await task.promise;
        if (cancelled) return;
        setRendering(false);
        const sc = scrollRef.current!;
        if (restoreScroll.current !== null) {
          sc.scrollTop = restoreScroll.current;
          restoreScroll.current = null;
        }
        relocateRef.current({ page, total: doc.numPages, scrollTop: sc.scrollTop });
      } catch (e) {
        if ((e as { name?: string })?.name !== "RenderingCancelledException") console.warn(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, page, width, zoom]);

  // حفظ موضع التمرير
  const scrollTimer = useRef<number | null>(null);
  const onScroll = useCallback(() => {
    if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      if (restoreScroll.current !== null) return;
      relocateRef.current({
        page: pageRef.current,
        total: totalRef.current,
        scrollTop: scrollRef.current?.scrollTop ?? 0,
      });
    }, 400);
  }, []);

  const go = useCallback((p: number) => {
    const total = totalRef.current;
    if (!total) return;
    const next = Math.min(Math.max(1, p), total);
    if (next === pageRef.current) return;
    scrollRef.current?.scrollTo({ top: 0 });
    setPage(next);
  }, []);

  /** استخراج نص صفحة منظّم + معلومات المسح الضوئي */
  const extract = useCallback(
    async (p: number) => {
      const empty = { page: p, text: "", chars: 0, columns: 1, scanned: true };
      if (!doc) return empty;
      try {
        const pg = await doc.getPage(p);
        const width = pg.getViewport({ scale: 1 }).width;
        const tc = await pg.getTextContent();
        const items = tc.items.filter((i): i is Extract<typeof i, { str: string }> => "str" in i);
        let laid = layoutPageText(items, { pageWidth: width });
        if (readableChars(laid.text) < 24 && items.length) {
          // ترتيب غير متوقع: نستخدم النص الساذج بدل ضياع المحتوى
          const naive = naivePageText(items);
          if (readableChars(naive) > readableChars(laid.text)) {
            laid = { ...laid, text: naive, reordered: false };
          }
        }
        return {
          page: p,
          text: laid.text,
          chars: readableChars(laid.text),
          columns: laid.columns,
          scanned: isScannedPage(laid.text, 40),
        };
      } catch {
        return empty;
      }
    },
    [doc],
  );

  useImperativeHandle(
    ref,
    () => ({
      next: () => go(pageRef.current + 1),
      prev: () => go(pageRef.current - 1),
      goToPage: go,
      goToLocation: () => {},
      getPageText: async () => (await extract(pageRef.current)).text,
      getTextAt: extract,
      getPageImage: async (p: number) => {
        if (!doc) return null;
        try {
          const img = await renderPageImage(doc, p, { maxWidth: 1240, quality: 0.82 });
          return img.dataUrl;
        } catch {
          return null;
        }
      },
      getPageWidth: async () => {
        if (!doc) return undefined;
        try {
          const pg = await doc.getPage(pageRef.current);
          return pg.getViewport({ scale: 1 }).width;
        } catch {
          return undefined;
        }
      },
      canImage: !!doc,
    }),
    [doc, go, extract],
  );

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className={cn(
        "absolute inset-0 overflow-auto bg-ink-950",
        compact ? "pb-20 pt-12" : "pb-28 pt-16",
      )}
      style={{
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <div className="mx-auto w-fit px-3">
        <canvas
          ref={canvasRef}
          className="block rounded-md shadow-2xl shadow-black/60"
          style={{
            filter: night ? "invert(0.9) hue-rotate(180deg) contrast(0.95)" : undefined,
            opacity: rendering ? 0.55 : 1,
            transition: "opacity .15s",
          }}
        />
      </div>
      {!doc && (
        <div className="absolute inset-0 grid place-items-center text-amber-400">
          <Loader2 className="animate-spin" size={32} />
        </div>
      )}
    </div>
  );
});
