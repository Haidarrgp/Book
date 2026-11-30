import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Check, ClipboardCopy, Lightbulb, ListChecks, Loader2, NotebookPen, Sparkles, TextQuote } from "lucide-react";
import { Sheet } from "../components/ui";
import { AI_ACTIONS, askAI, type AIAction } from "../lib/ai";
import { fmtNum } from "../lib/utils";
import { cn } from "../utils/cn";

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

export function AIDrawer({
  open,
  onClose,
  bookTitle,
  page,
  getText,
  onSaveNote,
}: {
  open: boolean;
  onClose: () => void;
  bookTitle: string;
  page: number;
  getText: () => Promise<string>;
  onSaveNote: (text: string, label: string) => void;
}) {
  const [active, setActive] = useState<AIAction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cache, setCache] = useState<Record<string, string>>({});
  const [source, setSource] = useState("");
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setActive(null);
    setError("");
    setSaved(false);
    getText().then((t) => setSource(t)).catch(() => setSource(""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, page]);

  const key = (a: AIAction) => `${page}:${a}`;
  const result = active ? cache[key(active)] : "";

  const run = async (a: AIAction) => {
    setActive(a);
    setError("");
    setSaved(false);
    if (cache[key(a)]) return;
    setLoading(true);
    try {
      const text = (await getText()) || source;
      setSource(text);
      if (!text || text.length < 20) {
        throw new Error("لم أجد نصًا كافيًا في هذه الصفحة (قد تكون صفحة صورة ممسوحة ضوئيًا). حدّد نصًا أو انتقل لصفحة أخرى.");
      }
      const r = await askAI(a, text, { bookTitle, page });
      setCache((c) => ({ ...c, [key(a)]: r }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      setLoading(false);
    }
  };

  const label = AI_ACTIONS.find((x) => x.id === active)?.label ?? "";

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
        <div className="rounded-2xl border border-ink-700 bg-ink-900/70 p-3.5">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-emerald-300">سياق التحليل · صفحة {fmtNum(page)}</span>
            <span className="text-ink-500">{source ? `${fmtNum(source.length)} حرف` : "—"}</span>
          </div>
          <p className="line-clamp-3 font-read text-sm leading-relaxed text-ink-300">
            {source || "لا يوجد نص قابل للاستخراج في هذه الصفحة."}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-500">حدّد نصًا في الصفحة قبل فتح الدرج لتحليل المقطع المحدد فقط.</p>
        </div>

        <div className="space-y-2.5">
          {AI_ACTIONS.map((a) => (
            <button
              key={a.id}
              onClick={() => void run(a.id)}
              disabled={loading}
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
            <div className="flex items-center gap-2 text-sm text-amber-300">
              <Loader2 size={16} className="animate-spin" /> يفكّر المساعد…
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
            <div className="mb-3 text-xs font-bold text-emerald-300">{label}</div>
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
                  onSaveNote(result, label);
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
