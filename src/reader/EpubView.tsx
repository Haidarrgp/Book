/* eslint-disable @typescript-eslint/no-explicit-any */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Loader2 } from "lucide-react";
import { loadEpubjs } from "../lib/pdf";
import { makeGestureHandler, type GestureCallbacks } from "./gestures";
import { cn } from "../utils/cn";
import type { ViewerApi, ViewerProps } from "./types";

export const EpubView = forwardRef<ViewerApi, ViewerProps & { file: Blob }>(function EpubView(props, ref) {
  const { file, initialLocation, zoom, compact, onRelocate, onReady, onError } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<any>(null);
  const rendRef = useRef<any>(null);
  const loadingRef = useRef<HTMLDivElement>(null);
  const relocateRef = useRef(onRelocate);
  relocateRef.current = onRelocate;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const cbRef = useRef<GestureCallbacks>(props);
  cbRef.current = { onTap: props.onTap, onSwipe: props.onSwipe };
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    let destroyed = false;
    let book: any;
    (async () => {
      try {
        const ePub = await loadEpubjs();
        const buf = await file.arrayBuffer();
        if (destroyed) return;
        book = ePub(buf);
        bookRef.current = book;
        const rendition = book.renderTo(hostRef.current!, {
          width: "100%",
          height: "100%",
          flow: "paginated",
          spread: "none",
          manager: "default",
        });
        rendRef.current = rendition;

        rendition.themes.default({
          html: { background: "transparent !important" },
          body: {
            color: "#e6e8ee !important",
            background: "transparent !important",
            "font-family": '"Noto Naskh Arabic","Amiri","Traditional Arabic","Segoe UI",serif !important',
            "line-height": "2 !important",
            "text-align": "justify",
            padding: "0 4px !important",
          },
          "p, div, span, li": { color: "#e6e8ee !important", "line-height": "2 !important" },
          "h1, h2, h3, h4": { color: "#fde68a !important" },
          a: { color: "#fbbf24 !important" },
          img: { "max-width": "100% !important", height: "auto !important" },
        });
        rendition.themes.fontSize(`${Math.round(zoomRef.current * 100)}%`);

        const report = (loc: any) => {
          const start = loc?.start;
          if (!start) return;
          const cfi = start.cfi as string;
          const locs = book.locations;
          const hasLocs = locs && locs.length && locs.length() > 0;
          let page = 1;
          let progress = Math.round((start.percentage || 0) * 100);
          let total: number | undefined;
          if (hasLocs) {
            const idx = locs.locationFromCfi(cfi);
            page = (typeof idx === "number" && idx >= 0 ? idx : 0) + 1;
            total = locs.length();
            progress = Math.round(locs.percentageFromCfi(cfi) * 100);
          } else if (start.displayed) {
            page = start.displayed.page ?? 1;
          }
          let chapter: string | undefined;
          try {
            chapter = book.navigation?.get(start.href)?.label?.trim();
          } catch {
            /* لا يوجد فهرس */
          }
          relocateRef.current({ page, total, progress, location: cfi, chapter });
        };
        rendition.on("relocated", report);

        // الإيماءات داخل iframe
        const h = makeGestureHandler(() => cbRef.current);
        const toParentX = (e: any, x: number) => {
          const frame = e.view?.frameElement as HTMLElement | null;
          return (frame?.getBoundingClientRect().left ?? 0) + x;
        };
        const ratioOf = (px: number) => {
          const r = wrapRef.current!.getBoundingClientRect();
          return (px - r.left) / r.width;
        };
        rendition.on("touchstart", (e: TouchEvent) => {
          if (e.touches.length > 1) return h.cancel();
          h.start(toParentX(e, e.touches[0].clientX), e.touches[0].clientY);
        });
        rendition.on("touchend", (e: TouchEvent) => {
          const t = e.changedTouches[0];
          h.end(toParentX(e, t.clientX), t.clientY, ratioOf);
        });
        rendition.on("click", (e: MouseEvent) => {
          if (h.isGhostClick()) return;
          if ((e.target as HTMLElement)?.closest?.("a")) return;
          cbRef.current.onTap(ratioOf(toParentX(e, e.clientX)));
        });

        await rendition.display(initialLocation || undefined);
        if (destroyed) return;
        loadingRef.current?.remove();
        readyRef.current(0);

        await book.ready;
        await book.locations.generate(1100);
        if (destroyed) return;
        readyRef.current(book.locations.length());
        const cur = rendition.currentLocation?.();
        if (cur) report(cur);
      } catch (e) {
        console.warn(e);
        if (!destroyed) onError("تعذّر فتح ملف EPUB.");
      }
    })();
    return () => {
      destroyed = true;
      try {
        rendRef.current?.destroy();
        book?.destroy();
      } catch {
        /* تجاهل */
      }
      rendRef.current = null;
      bookRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  useEffect(() => {
    rendRef.current?.themes.fontSize(`${Math.round(zoom * 100)}%`);
  }, [zoom]);

  useImperativeHandle(
    ref,
    () => ({
      next: () => void rendRef.current?.next(),
      prev: () => void rendRef.current?.prev(),
      goToPage: (p: number) => {
        const b = bookRef.current;
        if (!b?.locations?.length?.()) return;
        const cfi = b.locations.cfiFromLocation(Math.max(0, p - 1));
        if (cfi) void rendRef.current?.display(cfi);
      },
      goToLocation: (cfi: string) => void rendRef.current?.display(cfi),
      getPageText: async () => {
        try {
          const c: any = rendRef.current?.getContents();
          const content = Array.isArray(c) ? c[0] : c;
          const text: string = content?.document?.body?.innerText ?? "";
          return text.replace(/\s+/g, " ").trim();
        } catch {
          return "";
        }
      },
      getTextAt: async (p: number) => {
        // EPUB بلا ترقيم صفحات حقيقي: نعيد نص الشاشة الحالية
        let text = "";
        try {
          const c: any = rendRef.current?.getContents();
          const content = Array.isArray(c) ? c[0] : c;
          text = String(content?.document?.body?.innerText ?? "").replace(/\s+/g, " ").trim();
        } catch {
          text = "";
        }
        return { page: p, text, chars: text.replace(/\s/g, "").length, columns: 1, scanned: false };
      },
      canImage: false,
    }),
    [],
  );

  return (
    <div
      ref={wrapRef}
      className={cn("absolute inset-0 bg-ink-900", compact ? "px-3 pb-20 pt-12" : "px-5 pb-28 pt-16")}
      style={{
        paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
      }}
    >
      <div ref={hostRef} className="h-full w-full" />
      <div ref={loadingRef} className="absolute inset-0 grid place-items-center text-amber-400">
        <Loader2 className="animate-spin" size={32} />
      </div>
    </div>
  );
});
