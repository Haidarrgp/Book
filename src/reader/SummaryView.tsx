import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Lightbulb } from "lucide-react";
import { SEED_BOOKS, seedPageText } from "../lib/seed";
import { fmtNum } from "../lib/utils";
import { useGestures, type GestureCallbacks } from "./gestures";
import { cn } from "../utils/cn";
import type { ViewerApi, ViewerProps } from "./types";

export const SummaryView = forwardRef<ViewerApi, ViewerProps & { seedKey?: string }>(function SummaryView(
  props,
  ref,
) {
  const { seedKey, initialPage, initialScroll, zoom, compact, onRelocate, onReady } = props;
  const seed = SEED_BOOKS.find((b) => b.key === seedKey);
  const pages = seed?.pages ?? [];
  const total = pages.length;
  const [page, setPage] = useState(Math.min(Math.max(1, initialPage), Math.max(1, total)));
  const scrollRef = useRef<HTMLDivElement>(null);
  const restore = useRef<number | null>(initialScroll);
  const relocateRef = useRef(onRelocate);
  relocateRef.current = onRelocate;
  const pageRef = useRef(page);
  pageRef.current = page;

  const cbRef = useRef<GestureCallbacks>(props);
  cbRef.current = {
    onTap: props.onTap,
    onSwipe: props.onSwipe,
  };
  useGestures(scrollRef, cbRef);

  useEffect(() => {
    onReady(total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    if (restore.current !== null) {
      requestAnimationFrame(() => {
        sc.scrollTop = restore.current ?? 0;
        restore.current = null;
      });
    } else {
      sc.scrollTop = 0;
    }
    relocateRef.current({
      page,
      total,
      scrollTop: restore.current ?? 0,
      chapter: pages[page - 1]?.title,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const timer = useRef<number | null>(null);
  const onScroll = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (restore.current !== null) return;
      relocateRef.current({
        page: pageRef.current,
        total,
        scrollTop: scrollRef.current?.scrollTop ?? 0,
        chapter: pages[pageRef.current - 1]?.title,
      });
    }, 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  const go = useCallback(
    (p: number) => setPage(Math.min(Math.max(1, p), Math.max(1, total))),
    [total],
  );

  useImperativeHandle(
    ref,
    () => ({
      next: () => go(pageRef.current + 1),
      prev: () => go(pageRef.current - 1),
      goToPage: go,
      goToLocation: () => {},
      getPageText: async () => seedPageText(seedKey, pageRef.current),
      getTextAt: async (p: number) => {
        const text = seedPageText(seedKey, p);
        return { page: p, text, chars: text.replace(/\s/g, "").length, columns: 1, scanned: false };
      },
      canImage: false,
    }),
    [go, seedKey],
  );

  const p = pages[page - 1];
  if (!p) return null;

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className={cn("absolute inset-0 overflow-y-auto bg-ink-900", compact ? "pb-24 pt-14" : "pb-32 pt-20")}
      style={{
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <article
        key={page}
        className={cn("reader-prose mx-auto max-w-2xl animate-rise font-read text-ink-100", compact ? "px-4" : "px-6")}
        style={{ fontSize: `${(compact ? 17 : 19) * zoom}px`, lineHeight: 2.05 }}
      >
        <div className="mb-3 flex items-center gap-2 font-sans text-xs font-medium text-amber-400/90">
          <span className="rounded-full bg-amber-400/12 px-2.5 py-1">{seed?.title}</span>
          <span className="text-ink-500">
            · {fmtNum(page)} / {fmtNum(total)}
          </span>
        </div>
        <h2
          className="mb-6 font-bold leading-snug text-amber-200 text-balance"
          style={{ fontSize: `${1.35 * 100}%` }}
        >
          {p.title}
        </h2>
        {p.body.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
        {p.practice && (
          <aside
            className="mt-8 rounded-2xl border border-emerald-400/25 bg-emerald-400/8 p-4 font-sans"
            style={{ fontSize: `${16 * zoom}px`, lineHeight: 1.9 }}
          >
            <div className="mb-1.5 flex items-center gap-2 text-sm font-bold text-emerald-300">
              <Lightbulb size={16} /> تطبيق عملي
            </div>
            <p className="m-0 text-ink-100">{p.practice}</p>
          </aside>
        )}
        <p className="mt-10 text-center font-sans text-xs text-ink-500" style={{ fontSize: 12 }}>
          ملخص أفكار تعليمي · ارفع ملف الكتاب الكامل من «تفاصيل الكتاب»
        </p>
      </article>
    </div>
  );
});
