import { useEffect, useState } from "react";
import {
  Bookmark as BookmarkIcon,
  CheckCircle2,
  CornerUpLeft,
  DownloadCloud,
  Loader2,
  Minus,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  WifiOff,
} from "lucide-react";
import { Sheet, EmptyState, Chip } from "../components/ui";
import type { Bookmark, Note, Prefs } from "../types";
import { fmtNum, relativeTime } from "../lib/utils";
import { cn } from "../utils/cn";
import { applyUpdate, checkForUpdate, clearCachesOnly, getPWAState, subscribePWA, type PWAState } from "../lib/pwa";

export function BookmarksSheet({
  open,
  onClose,
  bookmarks,
  currentPage,
  onJump,
  onRemove,
  onAddHere,
}: {
  open: boolean;
  onClose: () => void;
  bookmarks: Bookmark[];
  currentPage: number;
  onJump: (b: Bookmark) => void;
  onRemove: (id: string) => void;
  onAddHere: () => void;
}) {
  const sorted = [...bookmarks].sort((a, b) => a.page - b.page);
  return (
    <Sheet open={open} onClose={onClose} title="العلامات المرجعية" z={75}>
      <div className="space-y-3">
        <button
          onClick={onAddHere}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 py-3 font-bold text-amber-300 active:scale-[0.98]"
        >
          <BookmarkIcon size={17} /> أضف علامة عند صفحة {fmtNum(currentPage)}
        </button>
        {sorted.length === 0 ? (
          <EmptyState icon={<BookmarkIcon />} title="لا علامات بعد" text="ضع علامات متعددة على المواضع المهمة للعودة إليها بلمسة." />
        ) : (
          <ul className="space-y-2">
            {sorted.map((b) => (
              <li key={b.id} className="flex items-center gap-2 rounded-2xl border border-ink-700 bg-ink-800 p-2 ps-4">
                <button onClick={() => onJump(b)} className="flex flex-1 items-center gap-3 py-1.5 text-start">
                  <BookmarkIcon size={18} className={cn(b.page === currentPage ? "fill-amber-400 text-amber-400" : "text-ink-300")} />
                  <span>
                    <span className="block font-bold">صفحة {fmtNum(b.page)}</span>
                    <span className="text-xs text-ink-500">
                      {b.label} · {relativeTime(b.createdAt)}
                    </span>
                  </span>
                </button>
                <button
                  onClick={() => onRemove(b.id)}
                  aria-label="حذف"
                  className="grid h-10 w-10 place-items-center rounded-full text-rose-400"
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

export function BookNotesSheet({
  open,
  onClose,
  notes,
  onJump,
}: {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  onJump: (n: Note) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="ملاحظات هذا الكتاب" z={75}>
      {notes.length === 0 ? (
        <EmptyState icon={<BookmarkIcon />} title="لا ملاحظات" text="اضغط زر ✎ العائم لإضافة أول ملاحظة." />
      ) : (
        <ul className="space-y-3">
          {[...notes]
            .sort((a, b) => a.page - b.page)
            .map((n) => (
              <li key={n.id} className="rounded-2xl border border-ink-700 bg-ink-800 p-3.5">
                <p className="line-clamp-4 whitespace-pre-wrap font-read text-base leading-loose">{n.text}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {n.tags.map((t) => (
                    <span key={t} className="rounded-full bg-emerald-400/12 px-2 py-0.5 text-xs text-emerald-300">
                      #{t}
                    </span>
                  ))}
                  <button
                    onClick={() => onJump(n)}
                    className="ms-auto flex items-center gap-1 rounded-full bg-ink-700 px-3 py-1.5 text-xs"
                  >
                    <CornerUpLeft size={13} /> صفحة {fmtNum(n.page)}
                  </button>
                </div>
              </li>
            ))}
        </ul>
      )}
    </Sheet>
  );
}

export function SettingsSheet({
  open,
  onClose,
  zoom,
  onZoom,
  night,
  onNight,
  isPdf,
  prefs,
  setPrefs,
}: {
  open: boolean;
  onClose: () => void;
  zoom: number;
  onZoom: (z: number) => void;
  night: boolean;
  onNight: (v: boolean) => void;
  isPdf: boolean;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="إعدادات القراءة" z={75}>
      <div className="space-y-6">
        <div>
          <div className="mb-3 flex items-center justify-between">
            <span className="font-bold">{isPdf ? "التكبير" : "حجم الخط"}</span>
            <span className="text-amber-300">{fmtNum(zoom * 100)}٪</span>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => onZoom(Math.max(0.6, +(zoom - 0.1).toFixed(2)))} className="grid h-11 w-11 place-items-center rounded-xl bg-ink-700 active:scale-95">
              <Minus size={18} />
            </button>
            <input
              type="range"
              className="slider flex-1"
              min={0.6}
              max={isPdf ? 3 : 2}
              step={0.05}
              value={zoom}
              onChange={(e) => onZoom(+e.target.value)}
            />
            <button onClick={() => onZoom(Math.min(isPdf ? 3 : 2, +(zoom + 0.1).toFixed(2)))} className="grid h-11 w-11 place-items-center rounded-xl bg-ink-700 active:scale-95">
              <Plus size={18} />
            </button>
            <button onClick={() => onZoom(1)} aria-label="إعادة" className="grid h-11 w-11 place-items-center rounded-xl bg-ink-800 text-ink-300">
              <RotateCcw size={16} />
            </button>
          </div>
        </div>

        {isPdf && (
          <button
            onClick={() => onNight(!night)}
            className="flex w-full items-center justify-between rounded-2xl border border-ink-700 bg-ink-800 p-4"
          >
            <span className="flex items-center gap-3">
              <Moon size={19} className="text-amber-400" />
              <span className="text-start">
                <span className="block font-bold">وضع ليلي لصفحات PDF</span>
                <span className="text-xs text-ink-300">عكس الألوان لراحة العين</span>
              </span>
            </span>
            <span className={cn("h-7 w-12 rounded-full p-1 transition", night ? "bg-amber-400" : "bg-ink-600")}>
              <span className={cn("block h-5 w-5 rounded-full bg-white transition", night ? "-translate-x-5" : "")} />
            </span>
          </button>
        )}

        <PwaSection />

        <div>
          <div className="mb-2 font-bold">اتجاه التقليب بالسحب</div>
          <div className="flex flex-wrap gap-2">
            <Chip active={prefs.swipeDir === "rtl"} onClick={() => setPrefs({ swipeDir: "rtl" })}>
              عربي: يمينًا ← التالي
            </Chip>
            <Chip active={prefs.swipeDir === "ltr"} onClick={() => setPrefs({ swipeDir: "ltr" })}>
              لاتيني: يسارًا ← التالي
            </Chip>
          </div>
          <p className="mt-2 text-xs text-ink-500">يمكنك أيضًا النقر على حافتَي الشاشة لتقليب الصفحات، وعلى الوسط لإخفاء الأشرطة.</p>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------------- حالة التطبيق (PWA) ---------------- */
function PwaSection() {
  const [pwa, setPwa] = useState<PWAState | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "confirm-clear">("");
  const [done, setDone] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const off = subscribePWA(setPwa);
    return () => {
      off();
    };
  }, []);

  const state = pwa ?? getPWAState();
  const supported = state.supported;

  const check = async () => {
    setBusy("check");
    setDone("");
    setFailed(false);
    const found = await checkForUpdate();
    setBusy("");
    setDone(found ? "توجد نسخة جديدة — ستظهر رسالة التحديث." : "أنت على أحدث نسخة.");
    window.setTimeout(() => setDone(""), 4000);
  };

  const clear = async () => {
    if (busy !== "confirm-clear") {
      setBusy("confirm-clear");
      window.setTimeout(() => setBusy((b) => (b === "confirm-clear" ? "" : b)), 5000);
      return;
    }
    setBusy("check");
    await clearCachesOnly();
    // إعادة جلب البيانات عند التحميل القادم
    setBusy("");
    setDone("تم مسح الملفات المؤقتة. الكتب وملاحظاتك في أمان على جهازك.");
    window.setTimeout(() => setDone(""), 5000);
  };

  return (
    <div className="rounded-2xl border border-ink-700 bg-ink-800/60 p-4">
      <div className="mb-1 flex items-center gap-2 font-bold">
        <DownloadCloud size={18} className="text-emerald-300" />
        التطبيق والعمل دون اتصال
      </div>
      <div className="mb-3 space-y-1 text-xs text-ink-300">
        {!supported ? (
          <p>هذا المتصفح لا يدعم التثبيت والعمل دون اتصال.</p>
        ) : state.updateReady ? (
          <p className="text-amber-300">نسخة جديدة جاهزة للتفعيل.</p>
        ) : state.offlineReady ? (
          <p className="flex items-center gap-1.5 text-emerald-300">
            <CheckCircle2 size={13} /> جاهز للعمل دون اتصال
          </p>
        ) : (
          <p>جارٍ تجهيز النسخة المحلية…</p>
        )}
        {!state.online && (
          <p className="flex items-center gap-1.5 text-rose-300">
            <WifiOff size={13} /> لا يوجد اتصال الآن
          </p>
        )}
        {state.version && <p className="text-ink-500">إصدار الملفات: {state.version}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {supported && state.updateReady && (
          <button
            onClick={() => void applyUpdate()}
            className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-ink-950 active:scale-95"
          >
            <RotateCcw size={14} /> تطبيق التحديث وإعادة التشغيل
          </button>
        )}
        <button
          disabled={!supported || busy === "check"}
          onClick={() => void check()}
          className="flex items-center gap-1.5 rounded-xl bg-ink-700 px-3 py-2 text-xs font-bold text-ink-100 active:scale-95 disabled:opacity-50"
        >
          {busy === "check" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          فحص التحديثات
        </button>
        <button
          disabled={!supported || busy === "check"}
          onClick={() => void clear()}
          className={cn(
            "flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold active:scale-95 disabled:opacity-50",
            busy === "confirm-clear" ? "bg-rose-500 text-white" : "bg-ink-700 text-rose-200",
          )}
        >
          <Trash2 size={14} /> {busy === "confirm-clear" ? "تأكيد المسح" : "مسح الملفات المؤقتة"}
        </button>
      </div>
      {done && <p className={cn("mt-2 text-xs", failed ? "text-rose-300" : "text-emerald-300")}>{done}</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
        مسح الملفات المؤقتة لا يحذف كتبك أو ملاحظاتك؛ فقط نسخة التطبيق المحلية (يُعاد تحميلها قبل الاستخدام دون اتصال).
      </p>
    </div>
  );
}
