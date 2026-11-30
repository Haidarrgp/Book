import { useEffect, useMemo, useState } from "react";
import { Check, Hash } from "lucide-react";
import { Sheet } from "./ui";
import { useStore } from "../lib/store";
import { DEFAULT_TAGS, parseTags } from "../lib/utils";
import { cn } from "../utils/cn";

export function NoteSheet({
  open,
  onClose,
  title = "ملاحظة جديدة",
  context,
  initialText = "",
  initialTags = [],
  initialSelection,
  onSave,
  z = 70,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  context?: string;
  initialText?: string;
  initialTags?: string[];
  initialSelection?: string;
  onSave: (text: string, tags: string[]) => void;
  z?: number;
}) {
  const { notes } = useStore();
  const [text, setText] = useState(initialText);
  const [tags, setTags] = useState<string[]>(initialTags);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    if (open) {
      setText(initialText || (initialSelection ? `«${initialSelection}»\n\n` : ""));
      setTags(initialTags);
      setCustom("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const suggestions = useMemo(() => {
    const freq = new Map<string, number>();
    notes.forEach((n) => n.tags.forEach((t) => freq.set(t, (freq.get(t) ?? 0) + 1)));
    const used = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    return Array.from(new Set([...DEFAULT_TAGS, ...used])).slice(0, 12);
  }, [notes]);

  const toggle = (t: string) =>
    setTags((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  const addCustom = () => {
    const parsed = parseTags(custom);
    if (parsed.length) setTags((p) => Array.from(new Set([...p, ...parsed])));
    setCustom("");
  };

  const save = () => {
    const extra = parseTags(custom);
    const finalTags = Array.from(new Set([...tags, ...extra]));
    if (!text.trim()) return;
    onSave(text.trim(), finalTags);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={title} z={z}>
      <div className="space-y-4">
        {context && <div className="text-sm text-amber-300/90">{context}</div>}
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="ماذا خطر ببالك؟ اكتب فكرة، اقتباسًا، أو خطوة تطبيقية… (يدعم Markdown)"
          className="w-full resize-none rounded-2xl border border-ink-700 bg-ink-900 p-4 text-base leading-relaxed outline-none placeholder:text-ink-500 focus:border-amber-400/60"
        />

        <div>
          <div className="mb-2 text-sm font-medium text-ink-300">الوسوم</div>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((t) => (
              <button
                key={t}
                onClick={() => toggle(t)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition active:scale-95",
                  tags.includes(t)
                    ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                    : "border-ink-700 bg-ink-800 text-ink-300",
                )}
              >
                #{t}
              </button>
            ))}
            {tags
              .filter((t) => !suggestions.includes(t))
              .map((t) => (
                <button
                  key={t}
                  onClick={() => toggle(t)}
                  className="rounded-full border border-emerald-400/60 bg-emerald-400/15 px-3 py-1.5 text-sm text-emerald-300"
                >
                  #{t}
                </button>
              ))}
          </div>
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <Hash size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustom())}
                placeholder="وسم مخصّص"
                className="w-full rounded-xl border border-ink-700 bg-ink-900 py-2.5 pe-3 ps-9 text-sm outline-none focus:border-amber-400/60"
              />
            </div>
            <button onClick={addCustom} className="rounded-xl bg-ink-700 px-4 text-sm">
              إضافة
            </button>
          </div>
        </div>

        <button
          onClick={save}
          disabled={!text.trim()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-amber-300 to-amber-500 py-3.5 font-bold text-ink-950 transition active:scale-[0.98] disabled:opacity-40"
        >
          <Check size={18} strokeWidth={3} />
          حفظ الملاحظة
        </button>
      </div>
    </Sheet>
  );
}
