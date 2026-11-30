import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark as BookmarkIcon,
  BookmarkCheck,
  FileUp,
  Loader2,
  Minus,
  Pause,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  StickyNote,
  Timer,
} from "lucide-react";
import { useStore } from "../lib/store";
import { getFile } from "../lib/db";
import { detectFormat } from "../lib/files";
import type { ReaderTarget } from "../types";
import { fmtClock, fmtNum } from "../lib/utils";
import { cn } from "../utils/cn";
import { NoteSheet } from "../components/NoteSheet";
import { Toast } from "../components/ui";
import { PdfView } from "./PdfView";
import { EpubView } from "./EpubView";
import { SummaryView } from "./SummaryView";
import { AIDrawer } from "./AIDrawer";
import { BookmarksSheet, BookNotesSheet, SettingsSheet } from "./ReaderSheets";
import { FOCUS_SECONDS, useReadingClock } from "./useReadingClock";
import { useViewport } from "../lib/useViewport";
import type { RelocateInfo, ViewerApi } from "./types";

export function Reader({ target, onClose }: { target: ReaderTarget; onClose: () => void }) {
  const store = useStore();
  const { books, notes, bookmarks, prefs } = store;
  const book = books.find((b) => b.id === target.bookId);

  // ---- القيم الابتدائية (تُحسب مرة واحدة) ----
  const init = useRef<{ page: number; scroll: number; location?: string; zoom: number } | null>(null);
  if (!init.current && book) {
    const jumped = target.page !== undefined && target.page !== book.currentPage;
    init.current = {
      page: target.page ?? book.currentPage,
      scroll: jumped || target.location ? 0 : book.scrollTop,
      location: target.location ?? (target.page ? undefined : book.location),
      zoom: book.zoom || 1,
    };
  }

  const viewerRef = useRef<ViewerApi>(null);
  const [file, setFile] = useState<Blob | null>(null);
  const [fileState, setFileState] = useState<"loading" | "ok" | "missing">("loading");
  const [error, setError] = useState("");
  const [chrome, setChrome] = useState(true);
  const [zoom, setZoom] = useState(init.current?.zoom ?? 1);
  const [night, setNight] = useState(() => localStorage.getItem("kb-pdf-night") === "1");
  const [cur, setCur] = useState<RelocateInfo>({ page: init.current?.page ?? 1, total: book?.totalPages });
  const [slide, setSlide] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "note" | "marks" | "notes" | "settings" | "ai">(null);
  const [selection, setSelection] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  // استجابة تغيّر الاتجاه/المقاس أثناء القراءة (تدوير الهاتف)
  const vp = useViewport();
  const shortScreen = vp.short;
  const pendingEpubPage = useRef<number | null>(
    book?.format === "epub" && target.page && !target.location ? target.page : null,
  );

  const bookId = target.bookId;
  const format = book?.format;

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2200);
  }, []);

  // ---- تحميل الملف من IndexedDB ----
  useEffect(() => {
    if (!book) return;
    if (format === "summary") {
      setFileState("ok");
      return;
    }
    let off = false;
    getFile(bookId).then((f) => {
      if (off) return;
      if (f) {
        setFile(f);
        setFileState("ok");
      } else setFileState("missing");
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, format, book?.hasFile, reloadKey]);

  useEffect(() => {
    store.touchBook(bookId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  // ---- ساعة القراءة والتركيز ----
  const clock = useReadingClock(bookId, store.addSeconds, () => {
    showToast("🎉 أنهيت جلسة تركيز ٢٥ دقيقة — استرح قليلًا");
    navigator.vibrate?.([120, 60, 120]);
  });

  // ---- الحفظ التلقائي للموضع ----
  const curRef = useRef(cur);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const lastSavedPage = useRef(init.current?.page ?? 1);
  const saveTimer = useRef<number | null>(null);
  const dirty = useRef(false);

  const saveNow = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    const c = curRef.current;
    store.saveProgress(bookId, {
      page: c.page,
      total: c.total,
      progress: c.progress,
      scrollTop: c.scrollTop,
      location: c.location,
      zoom: zoomRef.current,
    });
    lastSavedPage.current = c.page;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  const onRelocate = useCallback(
    (i: RelocateInfo) => {
      const merged = { ...curRef.current, ...i };
      // الحفاظ على آخر قيمة معروفة عند غياب الحقل
      if (i.total === undefined) merged.total = curRef.current.total;
      curRef.current = merged;
      setCur(merged);
      dirty.current = true;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      if (merged.page !== lastSavedPage.current) saveNow();
      else saveTimer.current = window.setTimeout(saveNow, 350);
    },
    [saveNow],
  );

  useEffect(() => {
    dirty.current = true;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(saveNow, 500);
  }, [zoom, saveNow]);

  useEffect(() => {
    const flush = () => saveNow();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      dirty.current = true;
      saveNow();
    };
  }, [saveNow]);

  const onReady = useCallback((total: number) => {
    if (total > 0) {
      curRef.current = { ...curRef.current, total };
      setCur((c) => ({ ...c, total }));
      if (pendingEpubPage.current) {
        viewerRef.current?.goToPage(pendingEpubPage.current);
        pendingEpubPage.current = null;
      }
    }
  }, []);

  // ---- التنقل ----
  const next = useCallback(() => viewerRef.current?.next(), []);
  const prev = useCallback(() => viewerRef.current?.prev(), []);
  const nextOnLeft = prefs.swipeDir === "rtl";

  const onTap = useCallback((_ratio: number) => {
    // Tap only toggles reader controls; page changes are button-driven.
    setChrome((c) => !c);
  }, []);
  const onSwipe = useCallback(
    (dir: "left" | "right") => {
      const isNext = prefs.swipeDir === "rtl" ? dir === "right" : dir === "left";
      (isNext ? next : prev)();
    },
    [next, prev, prefs.swipeDir],
  );

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (sheet) return;
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea")) return;
      if (e.key === "ArrowLeft") (nextOnLeft ? next : prev)();
      else if (e.key === "ArrowRight") (nextOnLeft ? prev : next)();
      else if (e.key === "PageDown" || e.key === " ") next();
      else if (e.key === "PageUp") prev();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [next, prev, nextOnLeft, sheet]);

  // ---- منع انطفاء الشاشة أثناء القراءة ----
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let lock: any = null;
    const req = async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        lock = await (navigator as any).wakeLock?.request("screen");
      } catch {
        /* غير مدعوم */
      }
    };
    void req();
    const vis = () => !document.hidden && void req();
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      lock?.release?.();
    };
  }, []);

  const total = cur.total ?? book?.totalPages ?? 0;
  const progress = cur.progress ?? (total ? Math.round((cur.page / total) * 100) : 0);

  const pageBookmarks = bookmarks.filter((b) => b.bookId === bookId);
  const hereMark = pageBookmarks.find((b) => b.page === cur.page);
  const bookNotes = useMemo(() => notes.filter((n) => n.bookId === bookId), [notes, bookId]);

  const toggleBookmark = () => {
    if (hereMark) {
      store.removeBookmark(hereMark.id);
      showToast("أُزيلت العلامة");
    } else addMarkHere();
  };
  const addMarkHere = () => {
    if (pageBookmarks.some((b) => b.page === cur.page)) return;
    store.addBookmark({
      bookId,
      page: cur.page,
      location: cur.location,
      label: cur.chapter || `${fmtNum(progress)}٪ من الكتاب`,
    });
    showToast("🔖 أُضيفت علامة مرجعية");
  };

  const jumpTo = (page: number, location?: string) => {
    setSheet(null);
    if (format === "epub" && location) viewerRef.current?.goToLocation(location);
    else viewerRef.current?.goToPage(page);
  };

  const openSheet = (s: typeof sheet) => {
    setSelection(window.getSelection()?.toString().trim().slice(0, 600) ?? "");
    setSheet(s);
  };

  if (!book) return null;

  const sliderMax = Math.max(1, total);
  const sliderVal = slide ?? Math.min(cur.page, sliderMax);
  const pct = sliderMax > 1 ? ((sliderVal - 1) / (sliderMax - 1)) * 100 : 0;
  const commitSlide = () => {
    if (slide !== null) {
      viewerRef.current?.goToPage(slide);
      setSlide(null);
    }
  };

  // عند إعادة التركيب (تدوير الشاشة) نستأنف من الموضع الحالي لا من موضع الفتح
  const viewerProps = {
    initialPage: Math.max(1, cur.page || init.current!.page),
    initialScroll: cur.scrollTop ?? init.current!.scroll,
    initialLocation: cur.location ?? init.current!.location,
    zoom,
    night,
    onRelocate,
    onReady,
    onError: setError,
    onTap,
    onSwipe,
    compact: shortScreen,
  };

  const attachMissing = async (f?: File) => {
    if (!f) return;
    if (!detectFormat(f)) return setError("اختر ملف PDF أو EPUB.");
    try {
      await store.attachFile(book.id, f);
      setFileState("loading");
      setError("");
      setReloadKey((k) => k + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر قراءة الملف.");
    }
  };

  return (
    <div className="fixed inset-0 z-[60] select-none overflow-hidden bg-ink-950 text-ink-100 animate-fade">
      {/* منطقة القراءة */}
      {fileState === "loading" && (
        <div className="absolute inset-0 grid place-items-center text-amber-400">
          <Loader2 className="animate-spin" size={34} />
        </div>
      )}
      {fileState === "missing" && (
        <div className="absolute inset-0 grid place-items-center p-8 text-center">
          <div className="max-w-xs space-y-4">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-amber-400/12 text-amber-300">
              <FileUp size={30} />
            </div>
            <h2 className="text-xl font-bold">ملف الكتاب غير موجود على هذا الجهاز</h2>
            <p className="text-sm leading-relaxed text-ink-300">اختر نفس الملف لمتابعة القراءة من آخر موضع محفوظ.</p>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 font-bold text-ink-950">
              <input
                type="file"
                accept=".pdf,.epub,application/pdf,application/epub+zip"
                className="hidden"
                onChange={(e) => void attachMissing(e.target.files?.[0])}
              />
              اختيار الملف
            </label>
          </div>
        </div>
      )}
      {error && (
        <div className="absolute inset-x-4 top-24 z-20 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-sm text-rose-200">
          {error}
        </div>
      )}

      {fileState === "ok" && format === "pdf" && file && (
        <PdfView key={`${bookId}-pdf-${vp.landscape ? "l" : "p"}`} ref={viewerRef} file={file} {...viewerProps} />
      )}
      {fileState === "ok" && format === "epub" && file && (
        <EpubView key={`${bookId}-epub-${vp.landscape ? "l" : "p"}`} ref={viewerRef} file={file} {...viewerProps} />
      )}
      {fileState === "ok" && format === "summary" && (
        <SummaryView key={`${bookId}-sum-${vp.landscape ? "l" : "p"}`} ref={viewerRef} seedKey={book.seedKey} {...viewerProps} />
      )}

      {/* شريط التقدم الرفيع عند إخفاء الأشرطة */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-10 transition-opacity duration-300",
          chrome ? "opacity-0" : "opacity-100",
        )}
      >
        <div className="mb-1 flex justify-center">
          <span className="rounded-full bg-black/40 px-2.5 py-0.5 text-[11px] text-ink-300 backdrop-blur">
            {fmtNum(cur.page)}
            {total > 0 && ` / ${fmtNum(total)}`}
          </span>
        </div>
        <div className="h-[3px] bg-ink-800">
          <div className="ms-0 h-full bg-amber-400 transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* الشريط العلوي */}
      <div
        className={cn(
          "glass pt-safe absolute inset-x-0 top-0 z-30 border-b border-ink-700/60 transition-transform duration-300",
          chrome ? "translate-y-0" : "-translate-y-full",
        )}
      >
        <div
          className={cn(
            "mx-auto flex max-w-3xl items-center gap-1.5 px-2.5",
            shortScreen ? "h-11" : "h-14",
          )}
          style={{
            paddingLeft: "max(0.625rem, env(safe-area-inset-left, 0px))",
            paddingRight: "max(0.625rem, env(safe-area-inset-right, 0px))",
          }}
        >
          <button
            onClick={onClose}
            aria-label="رجوع"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-100 active:bg-ink-700"
          >
            <ArrowRight size={22} />
          </button>
          <div className="min-w-0 flex-1 px-1">
            <div className="truncate font-read text-[15px] font-semibold leading-tight">{book.title}</div>
            <div className="truncate text-[11px] text-ink-300">
              صفحة {fmtNum(cur.page)}
              {total > 0 && ` من ${fmtNum(total)}`} · {fmtNum(progress)}٪
              {cur.chapter && format !== "summary" && ` · ${cur.chapter}`}
            </div>
          </div>

          {/* مؤقت التركيز */}
          <div
            className={cn(
              "flex h-9 shrink-0 items-center rounded-full border text-sm font-bold tabular-nums transition",
              clock.running
                ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300"
                : "border-ink-600 bg-ink-800 text-ink-100",
            )}
          >
            <button onClick={clock.toggle} aria-label="مؤقت التركيز" className="flex h-full items-center gap-1.5 px-2.5">
              {clock.running ? <Pause size={14} fill="currentColor" /> : clock.remaining < FOCUS_SECONDS ? <Play size={14} fill="currentColor" /> : <Timer size={15} />}
              <span>{fmtClock(clock.remaining)}</span>
            </button>
            {clock.remaining < FOCUS_SECONDS && !clock.running && (
              <button onClick={clock.reset} aria-label="إعادة المؤقت" className="grid h-full w-7 place-items-center border-s border-ink-600 text-ink-300">
                <RotateCcw size={13} />
              </button>
            )}
          </div>

          <button
            onClick={toggleBookmark}
            aria-label="علامة مرجعية"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full active:bg-ink-700"
          >
            {hereMark ? <BookmarkCheck size={21} className="fill-amber-400/30 text-amber-400" /> : <BookmarkIcon size={21} />}
          </button>
          <button
            onClick={() => openSheet("ai")}
            aria-label="المساعد الذكي"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-ink-950 active:scale-95"
          >
            <Sparkles size={19} />
          </button>
        </div>
      </div>

      {/* زر الملاحظة العائم */}
      <button
        onClick={() => openSheet("note")}
        aria-label="ملاحظة سريعة"
        className={cn(
          "absolute z-30 grid place-items-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-ink-950 shadow-xl shadow-amber-500/30 transition-all duration-300 active:scale-90",
          shortScreen ? "h-11 w-11" : "h-14 w-14",
          chrome
            ? shortScreen
              ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]"
              : "bottom-[calc(8.5rem+env(safe-area-inset-bottom,0px))]"
            : shortScreen
              ? "bottom-3 opacity-60"
              : "bottom-10 opacity-60",
        )}
        style={{ left: "max(1rem, env(safe-area-inset-left, 0px))" }}
      >
        <PenLine size={24} />
      </button>

      {/* الشريط السفلي */}
      <div
        className={cn(
          "glass pb-safe absolute inset-x-0 bottom-0 z-30 border-t border-ink-700/60 transition-transform duration-300",
          chrome ? "translate-y-0" : "translate-y-full",
        )}
      >
        <div
          className={cn("mx-auto max-w-3xl px-4", shortScreen ? "pt-1" : "pt-2")}
          style={{
            paddingLeft: "max(1rem, env(safe-area-inset-left, 0px))",
            paddingRight: "max(1rem, env(safe-area-inset-right, 0px))",
          }}
        >
          <div className="flex items-center gap-3">
            <span className="w-9 text-center text-xs font-bold tabular-nums text-amber-300">{fmtNum(sliderVal)}</span>
            <input
              type="range"
              className="slider flex-1"
              min={1}
              max={sliderMax}
              step={1}
              value={sliderVal}
              disabled={total < 2}
              style={{
                ["--track" as string]: `linear-gradient(to left, #fbbf24 ${pct}%, var(--color-ink-700) ${pct}%)`,
              }}
              onChange={(e) => setSlide(+e.target.value)}
              onPointerUp={commitSlide}
              onTouchEnd={commitSlide}
              onKeyUp={commitSlide}
              aria-label="الانتقال إلى صفحة"
            />
            <span className="w-9 text-center text-xs tabular-nums text-ink-500">
              {total > 0 ? fmtNum(total) : <Loader2 size={13} className="mx-auto animate-spin" />}
            </span>
          </div>
          <div className={cn("flex items-center justify-between", shortScreen ? "pb-1 pt-0" : "pb-2 pt-0.5")}>
            <ToolBtn icon={<BookmarkIcon size={20} />} label="السابق" onClick={prev} />
            <ToolBtn icon={<Play size={20} />} label="التالي" onClick={next} />
            <ToolBtn icon={<BookmarkIcon size={20} />} label="العلامات" badge={pageBookmarks.length} onClick={() => openSheet("marks")} />
            <ToolBtn icon={<StickyNote size={20} />} label="ملاحظاتي" badge={bookNotes.length} onClick={() => openSheet("notes")} />
            {!shortScreen && (
              <>
                <ToolBtn icon={<Minus size={20} />} label="تصغير" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))} />
                <ToolBtn icon={<Plus size={20} />} label={`${fmtNum(zoom * 100)}٪`} onClick={() => setZoom((z) => Math.min(format === "pdf" ? 3 : 2, +(z + 0.1).toFixed(2)))} />
              </>
            )}
            <ToolBtn icon={<Settings2 size={20} />} label="إعدادات" onClick={() => openSheet("settings")} />
          </div>
        </div>
      </div>

      {/* الأوراق */}
      <NoteSheet
        open={sheet === "note"}
        onClose={() => setSheet(null)}
        context={`${book.title} · صفحة ${fmtNum(cur.page)}${cur.chapter ? ` · ${cur.chapter}` : ""}`}
        initialSelection={selection}
        onSave={(text, tags) => {
          store.addNote({ bookId, page: cur.page, location: cur.location, chapter: cur.chapter, text, tags });
          showToast("✍️ حُفظت الملاحظة في الخزنة");
        }}
        z={70}
      />
      <BookmarksSheet
        open={sheet === "marks"}
        onClose={() => setSheet(null)}
        bookmarks={pageBookmarks}
        currentPage={cur.page}
        onJump={(b) => jumpTo(b.page, b.location)}
        onRemove={store.removeBookmark}
        onAddHere={addMarkHere}
      />
      <BookNotesSheet
        open={sheet === "notes"}
        onClose={() => setSheet(null)}
        notes={bookNotes}
        onJump={(n) => jumpTo(n.page, n.location)}
      />
      <SettingsSheet
        open={sheet === "settings"}
        onClose={() => setSheet(null)}
        zoom={zoom}
        onZoom={setZoom}
        night={night}
        onNight={(v) => {
          setNight(v);
          localStorage.setItem("kb-pdf-night", v ? "1" : "0");
        }}
        isPdf={format === "pdf"}
        prefs={prefs}
        setPrefs={store.setPrefs}
      />
      <AIDrawer
        open={sheet === "ai"}
        onClose={() => setSheet(null)}
        bookTitle={book.title}
        page={cur.page}
        total={total}
        viewerRef={viewerRef}
        readSelection={() => window.getSelection()?.toString().trim() ?? ""}
        onSaveNote={(text, label) => {
          store.addNote({
            bookId,
            page: cur.page,
            location: cur.location,
            chapter: cur.chapter,
            text: `**${label}**\n\n${text}`,
            tags: ["مساعد_ذكي"],
          });
          showToast("✍️ حُفظ في الخزنة");
        }}
      />
      <Toast message={toast} />
    </div>
  );
}

function ToolBtn({
  icon,
  label,
  onClick,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button onClick={onClick} className="relative flex min-w-14 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-ink-200 active:bg-ink-700/70">
      {icon}
      <span className="text-[10px] text-ink-300">{label}</span>
      {!!badge && (
        <span className="absolute end-1 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-ink-950">
          {fmtNum(badge)}
        </span>
      )}
    </button>
  );
}
