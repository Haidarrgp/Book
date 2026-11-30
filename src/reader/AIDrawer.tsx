import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ClipboardCopy,
  Image as ImageIcon,
  Lightbulb,
  ListChecks,
  Loader2,
  NotebookPen,
  ScanLine,
  Sparkles,
  TextQuote,
  X,
} from "lucide-react";
import { Sheet, Chip } from "../components/ui";
import { AI_ACTIONS, askAI, AIError, type AIAction } from "../lib/ai";
import {
  aiLimits,
  composeContextText,
  fitImages,
  MAX_PAGES,
  payloadBytes,
  pickPages,
  type PageExtract,
} from "../lib/aiContext";
import { stripDataUrl } from "../lib/pageImage";
import { fmtNum } from "../lib/utils";
import { cn } from "../utils/cn";
import type { ViewerApi } from "./types";

const ICONS: Record<AIAction, ReactNode> = {
  summarize: <TextQuote size={20} />,
  scenario: <Lightbulb size={20} />,
  takeaways: <ListChecks size={20} />,
};

/** عرض Markdown مبسّط (عناوين/قوائم/خط عريض) بدون مكتبات */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-bold text-amber-200">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={i}>{part.replace(/\*/g, "")}</Fragment>
    ),
  );
}

function Markdown({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`u${out.length}`} className="space-y-2 ps-1">
          {list.map((l, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              <span>{inline(l)}</span>
            </li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  lines.forEach((l) => {
    const m = l.match(/^([*\-•]|\d+[.)])\s+(.*)$/);
    if (m) list.push(m[2]);
    else {
      flush();
      const h = l.match(/^#{1,4}\s+(.*)$/);
      out.push(
        h ? (
          <h4 key={out.length} className="pt-1 font-bold text-amber-300">
            {inline(h[1])}
          </h4>
        ) : (
          <p key={out.length}>{inline(l)}</p>
        ),
      );
    }
  });
  flush();
  return <div className="space-y-3 font-read text-[17px] leading-loose">{out}</div>;
}

/** شريحة نطاق الصفحات */
const RANGES = [0, 2, 4, 7]; // 0 = الصفحة الحالية فقط

export function AIDrawer({
  open,
  onClose,
  bookTitle,
  page,
  total,
  viewerRef,
  readSelection,
  onSaveNote,
}: {
  open: boolean;
  onClose: () => void;
  bookTitle: string;
  page: number;
  total: number;
  viewerRef: React.RefObject<ViewerApi | null>;
  /** يقرأ النص المحدد حاليًا في الصفحة (إن وجد) */
  readSelection: () => string;
  onSaveNote: (text: string, label: string) => void;
}) {
  const [active, setActive] = useState<AIAction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cache, setCache] = useState<Record<string, { text: string; images: number }>>({});
  const [context, setContext] = useState<PageExtract[]>([]);
  const [contextLoading, setContextLoading] = useState(false);
  const [range, setRange] = useState(0);
  const [includeImages, setIncludeImages] = useState(true);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [trimmed, setTrimmed] = useState(false);
  const [usedImages, setUsedImages] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const canImage = !!viewerRef.current?.canImage;
  const pagesToUse = useMemo(() => {
    const from = Math.max(1, page - range);
    const to = Math.min(total || page + range, page + range);
    return pickPages(page, from, to, total || page, MAX_PAGES);
  }, [page, range, total]);

  /** عدد الصفحات الفعلي لنطاق معيّن (محدودًا بحدود الكتاب) */
  const rangeCount = (r: number) => {
    if (r === 0) return 1;
    const from = Math.max(1, page - r);
    const to = Math.min(total || page + r, page + r);
    return Math.max(1, to - from + 1);
  };
  const rangeLabel =
    range === 0 || rangeCount(range) === 1
      ? `صفحة ${fmtNum(page)}`
      : `الصفحات ${fmtNum(Math.max(1, page - range))}–${fmtNum(Math.min(total || page + range, page + range))}`;

  // استخراج السياق عند الفتح أو تغيّر النطاق
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setContextLoading(true);
    setError("");
    (async () => {
      const api = viewerRef.current;
      if (!api?.getTextAt) {
        const t = (await api?.getPageText()) ?? "";
        if (!cancelled) {
          setContext([
            {
              page,
              kind: t.trim().length > 40 ? "digital" : "empty",
              text: t,
              chars: t.replace(/\s/g, "").length,
              columns: 1,
            },
          ]);
          setContextLoading(false);
        }
        return;
      }
      const out: PageExtract[] = [];
      for (const p of pagesToUse) {
        const pageText = await api.getTextAt(p);
        const ext: PageExtract = {
          page: p,
          kind: pageText.scanned ? (api.canImage ? "scanned" : "empty") : pageText.chars > 0 ? "digital" : "empty",
          text: pageText.text,
          chars: pageText.chars,
          columns: pageText.columns,
          note: pageText.scanned ? "صورة ممسوحة" : undefined,
        };
        // الصور للصفحات الممسوحة فقط (أو عند طلب المستخدم لصفحة بلا نص)
        if (includeImages && api.canImage && api.getPageImage && (pageText.scanned || pageText.chars === 0)) {
          const img = await api.getPageImage(p);
          if (img) {
            ext.image = img;
            ext.kind = "scanned";
          }
        }
        if (cancelled) return;
        out.push(ext);
      }
      if (cancelled) return;
      setContext(out);
      setContextLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, page, range, includeImages]);

  useEffect(() => {
    if (!open) return;
    setActive(null);
    setError("");
    setSaved(false);
    setUsedImages(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, page, range]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const key = (a: AIAction) => `${page}:${range}:${includeImages ? 1 : 0}:${a}`;
  const result = active ? cache[key(active)]?.text ?? "" : "";
  const selection = open ? readSelection() : "";

  /** الصور المرسلة: عدة صفحات بتقليل الحجم لتبقى ضمن حدود الطلب */
  async function buildImages(): Promise<{ data: string; mime: string }[]> {
    if (!includeImages) return [];
    const api = viewerRef.current;
    if (!api?.getPageImage) return [];
    const urls = context.filter((c) => c.image).map((c) => c.image!);
    if (!urls.length) return [];
    const { shrinkDataUrl } = await import("../lib/pageImage");
    const target = Math.max(640, Math.round(1180 / Math.max(1, Math.min(urls.length, aiLimits.maxImages))));
    const shrunk = await Promise.all(urls.map((u) => shrinkDataUrl(u, target, 0.74)));
    const fitted = fitImages(shrunk);
    return fitted.map((u) => ({ data: stripDataUrl(u), mime: "image/jpeg" }));
  }

  const run = async (a: AIAction) => {
    setActive(a);
    setError("");
    setSaved(false);
    if (cache[key(a)]) {
      setUsedImages(cache[key(a)].images);
      return;
    }
    setLoading(true);
    setUsedImages(0);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const images = await buildImages();
      const { text, trimmed: cut } = composeContextText(context, {
        bookTitle,
        selection: selection.length > 20 ? selection : undefined,
      });
      setTrimmed(cut);
      const digital = context.filter((c) => c.kind === "digital").reduce((n, c) => n + c.chars, 0);
      if (digital < 20 && !images.length && !selection.trim()) {
        throw new AIError(
          "empty",
          "الصفحات المحددة لا تحتوي نصًا رقميًا ولا صورًا قابلة للقراءة. جرّب صفحة أخرى أو ارفع ملفًا أوضح.",
        );
      }
      const res = await askAI(
        a,
        text,
        { bookTitle, page },
        {
          from: pagesToUse[0],
          to: pagesToUse[pagesToUse.length - 1],
          images,
          selection: selection.length > 20 ? selection : undefined,
          signal: ctrl.signal,
        },
      );
      setUsedImages(res.imagesUsed);
      setCache((c) => ({ ...c, [key(a)]: { text: res.text, images: res.imagesUsed } }));
    } catch (e) {
      if (e instanceof AIError && e.code === "aborted") return;
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setLoading(false);
    }
  };

  const label = AI_ACTIONS.find((x) => x.id === active)?.label ?? "";
  const digitalPages = context.filter((c) => c.kind === "digital" || c.kind === "scanned").length;
  const scannedPages = context.filter((c) => c.kind === "scanned").length;
  const preview = context
    .filter((c) => c.text)
    .map((c) => (context.length > 1 ? `صفحة ${c.page}: ${c.text}` : c.text))
    .join("\n\n")
    .slice(0, 420);
  const chars = context.reduce((n, c) => n + c.chars, 0);
  const estBytes = payloadBytes(
    String(context.reduce((n, c) => n + c.text.length, 0)),
    context.filter((c) => c.image).map((c) => c.image!),
  );
  const tooBig = estBytes > aiLimits.maxPayload;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="side"
      z={80}
      title={
        <span className="flex items-center gap-2">
          <Sparkles size={19} className="text-amber-400" /> رفيق القراءة الذكي
        </span>
      }
    >
      <div className="space-y-4">
        {/* نطاق السياق */}
        <div className="rounded-2xl border border-ink-700 bg-ink-900/70 p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-emerald-300">سياق التحليل · {rangeLabel}</span>
            <span className="text-ink-500">
              {chars > 0 ? `${fmtNum(chars)} حرف` : "—"}
              {scannedPages > 0 && ` · ${fmtNum(scannedPages)} صورة`}
            </span>
          </div>
          <div className="no-scrollbar -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1">
            {RANGES.filter((r, i, arr) => i === 0 || rangeCount(r) !== rangeCount(arr[i - 1])).map((r) => (
              <Chip key={r} active={range === r} tone="emerald" onClick={() => setRange(r)} className="px-2.5 py-1 text-xs">
                {r === 0 ? "هذه الصفحة" : `${fmtNum(rangeCount(r))} صفحات`}
              </Chip>
            ))}
            {canImage && (
              <Chip
                active={includeImages}
                tone="emerald"
                onClick={() => setIncludeImages((v) => !v)}
                className="px-2.5 py-1 text-xs"
              >
                <span className="flex items-center gap-1">
                  <ImageIcon size={12} /> قراءة الصور
                </span>
              </Chip>
            )}
          </div>
          <p className="line-clamp-4 whitespace-pre-wrap font-read text-sm leading-relaxed text-ink-300">
            {contextLoading ? "جارٍ تجهيز السياق…" : preview || "لا يوجد نص قابل للاستخراج في هذه الصفحة."}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            {context.some((c) => c.kind === "scanned") && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/12 px-2 py-0.5 text-amber-300">
                <ScanLine size={11} /> {fmtNum(scannedPages)} صفحة ممسوحة تُقرأ بالصور
              </span>
            )}
            {context.some((c) => c.columns > 1) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/12 px-2 py-0.5 text-emerald-300">
                ترتيب أعمدة تلقائي
              </span>
            )}
            {trimmed && (
              <span className="rounded-full bg-ink-700 px-2 py-0.5 text-ink-300">اختُصر النص للحد الأقصى</span>
            )}
            {tooBig && (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-300">السياق كبير — قلّل الصفحات</span>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-ink-500">
            {selection.length > 20
              ? "سيُحلَّل المقطع المحدد أولًا إلى جانب سياق الصفحات."
              : "حدّد نصًا في الصفحة قبل فتح الدرج لتحليل المقطع المحدد فقط."}
          </p>
        </div>

        <div className="space-y-2.5">
          {AI_ACTIONS.map((a) => (
            <button
              key={a.id}
              onClick={() => void run(a.id)}
              disabled={loading || contextLoading || digitalPages === 0}
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl border p-3.5 text-start transition active:scale-[0.98] disabled:opacity-60",
                active === a.id
                  ? "border-amber-400/60 bg-amber-400/10"
                  : "border-ink-700 bg-ink-800 hover:border-ink-600",
              )}
            >
              <span
                className={cn(
                  "grid h-11 w-11 shrink-0 place-items-center rounded-xl",
                  active === a.id ? "bg-amber-400 text-ink-950" : "bg-ink-700 text-amber-300",
                )}
              >
                {ICONS[a.id]}
              </span>
              <span className="flex-1">
                <span className="block font-bold">{a.label}</span>
                <span className="text-xs text-ink-300">{a.hint}</span>
              </span>
            </button>
          ))}
        </div>

        {loading && (
          <div className="space-y-3 rounded-2xl border border-ink-700 p-4">
            <div className="flex items-center justify-between gap-2 text-sm text-amber-300">
              <span className="flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" /> يفكّر المساعد…
              </span>
              <button
                onClick={() => abortRef.current?.abort()}
                className="flex items-center gap-1 rounded-full bg-ink-700 px-2.5 py-1 text-xs text-ink-200"
              >
                <X size={12} /> إيقاف
              </button>
            </div>
            {[90, 100, 70].map((w, i) => (
              <div key={i} className="h-3 animate-pulse rounded-full bg-ink-700" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}

        {error && !loading && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm leading-relaxed text-rose-200">
            {error}
          </div>
        )}

        {result && !loading && (
          <div className="rounded-2xl border border-emerald-400/25 bg-ink-900/80 p-4">
            <div className="mb-3 flex items-center justify-between text-xs font-bold text-emerald-300">
              <span>{label}</span>
              <span className="font-medium text-ink-500">
                {usedImages > 0 ? `${fmtNum(usedImages)} صورة` : `${rangeLabel}`}
              </span>
            </div>
            <Markdown text={result} />
            <div className="mt-4 flex gap-2 border-t border-ink-700 pt-3">
              <button
                onClick={() => {
                  void navigator.clipboard?.writeText(result);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink-700 py-2.5 text-sm"
              >
                {copied ? <Check size={15} className="text-emerald-400" /> : <ClipboardCopy size={15} />}
                {copied ? "تم النسخ" : "نسخ"}
              </button>
              <button
                onClick={() => {
                  onSaveNote(result, `${label} · ${rangeLabel}`);
                  setSaved(true);
                }}
                disabled={saved}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-ink-950 disabled:opacity-60"
              >
                {saved ? <Check size={15} /> : <NotebookPen size={15} />}
                {saved ? "حُفظت" : "حفظ كملاحظة"}
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
