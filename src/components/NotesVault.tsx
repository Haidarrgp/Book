import { useMemo, useState } from "react";
import { CornerUpLeft, Download, NotebookPen, Pencil, Search, Trash2, X } from "lucide-react";
import { useStore } from "../lib/store";
import type { Note, ReaderTarget } from "../types";
import { Chip, EmptyState } from "./ui";
import { NoteSheet } from "./NoteSheet";
import { downloadText, fmtDate, fmtNum, todayKey } from "../lib/utils";

export function NotesVault({ onJump }: { onJump: (t: ReaderTarget) => void }) {
  const { notes, books, removeNote, updateNote } = useStore();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [bookId, setBookId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Note | null>(null);
  const [delId, setDelId] = useState<string | null>(null);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    notes.forEach((n) => n.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [notes]);

  const booksWithNotes = useMemo(
    () => books.filter((b) => notes.some((n) => n.bookId === b.id)),
    [books, notes],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/^#/, "");
    return notes
      .filter((n) => {
        if (tag && !n.tags.includes(tag)) return false;
        if (bookId && n.bookId !== bookId) return false;
        if (!needle) return true;
        const title = bookMap.get(n.bookId)?.title ?? "";
        return (
          n.text.toLowerCase().includes(needle) ||
          n.tags.some((t) => t.toLowerCase().includes(needle)) ||
          title.toLowerCase().includes(needle) ||
          (n.chapter ?? "").toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [notes, q, tag, bookId, bookMap]);

  const exportMd = () => {
    const byBook = new Map<string, Note[]>();
    filtered.forEach((n) => byBook.set(n.bookId, [...(byBook.get(n.bookId) ?? []), n]));
    let md = `# خزنة الملاحظات\n\n> تم التصدير بتاريخ ${todayKey()} — ${filtered.length} ملاحظة\n\n`;
    for (const [id, list] of byBook) {
      const b = bookMap.get(id);
      md += `## ${b?.title ?? "كتاب محذوف"}${b?.author ? ` — ${b.author}` : ""}\n\n`;
      list
        .sort((a, b) => a.page - b.page || a.createdAt - b.createdAt)
        .forEach((n) => {
          md += `### صفحة ${n.page}${n.chapter ? ` · ${n.chapter}` : ""}\n\n`;
          md += n.text
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n");
          md += "\n\n";
          if (n.tags.length) md += `${n.tags.map((t) => `#${t.replace(/\s+/g, "_")}`).join(" ")}\n\n`;
          md += `<sub>${new Date(n.createdAt).toLocaleString("ar-EG")}</sub>\n\n---\n\n`;
        });
    }
    downloadText(`notes-${todayKey()}.md`, md);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pb-32 pt-safe">
      <header className="flex items-center justify-between pt-5">
        <div>
          <h1 className="text-2xl font-bold">خزنة الملاحظات</h1>
          <p className="text-sm text-ink-300">{fmtNum(notes.length)} ملاحظة من {fmtNum(booksWithNotes.length)} كتاب</p>
        </div>
        <button
          onClick={exportMd}
          disabled={filtered.length === 0}
          className="flex h-10 items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-4 text-sm font-bold text-emerald-300 active:scale-95 disabled:opacity-40"
        >
          <Download size={16} />
          تصدير MD
        </button>
      </header>

      <div className="sticky top-0 z-10 -mx-4 space-y-3 bg-ink-900/90 px-4 pb-3 pt-2 backdrop-blur">
        <div className="relative">
          <Search size={18} className="absolute start-4 top-1/2 -translate-y-1/2 text-ink-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث في كل ملاحظاتك…"
            className="w-full rounded-2xl border border-ink-700 bg-ink-800 py-3 pe-10 ps-11 outline-none placeholder:text-ink-500 focus:border-amber-400/60"
          />
          {q && (
            <button onClick={() => setQ("")} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-500">
              <X size={18} />
            </button>
          )}
        </div>

        {tagCounts.length > 0 && (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            <Chip active={!tag} onClick={() => setTag(null)}>
              كل الوسوم
            </Chip>
            {tagCounts.map(([t, c]) => (
              <Chip key={t} tone="emerald" active={tag === t} onClick={() => setTag(tag === t ? null : t)}>
                #{t} <span className="ms-1 text-xs opacity-60">{fmtNum(c)}</span>
              </Chip>
            ))}
          </div>
        )}

        {booksWithNotes.length > 1 && (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            <Chip active={!bookId} onClick={() => setBookId(null)}>
              كل الكتب
            </Chip>
            {booksWithNotes.map((b) => (
              <Chip key={b.id} active={bookId === b.id} onClick={() => setBookId(bookId === b.id ? null : b.id)}>
                {b.title.length > 22 ? b.title.slice(0, 22) + "…" : b.title}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {notes.length === 0 ? (
        <EmptyState
          icon={<NotebookPen />}
          title="خزنتك فارغة"
          text="أثناء القراءة اضغط زر الملاحظة العائم (✎) لحفظ فكرة مرتبطة بالصفحة نفسها."
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Search />} title="لا نتائج" text="جرّب كلمات أخرى أو أزل التصفية." />
      ) : (
        <ul className="space-y-3">
          {filtered.map((n, i) => {
            const b = bookMap.get(n.bookId);
            return (
              <li
                key={n.id}
                className="animate-rise rounded-3xl border border-ink-700/70 bg-ink-800/70 p-4"
                style={{ animationDelay: `${Math.min(i, 6) * 35}ms` }}
              >
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-amber-300">{b?.title ?? "كتاب محذوف"}</span>
                  <span className="shrink-0 text-ink-500">{fmtDate(n.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap font-read text-[17px] leading-loose text-ink-100">{n.text}</p>
                {n.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {n.tags.map((t) => (
                      <button
                        key={t}
                        onClick={() => setTag(t)}
                        className="rounded-full bg-emerald-400/12 px-2.5 py-1 text-xs text-emerald-300"
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center gap-2 border-t border-ink-700/60 pt-3">
                  {b && (
                    <button
                      onClick={() => onJump({ bookId: n.bookId, page: n.page, location: n.location })}
                      className="flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 text-sm font-bold text-ink-950 active:scale-95"
                    >
                      <CornerUpLeft size={15} />
                      اذهب إلى صفحة {fmtNum(n.page)}
                    </button>
                  )}
                  <div className="flex-1" />
                  {delId === n.id ? (
                    <>
                      <button
                        onClick={() => {
                          removeNote(n.id);
                          setDelId(null);
                        }}
                        className="rounded-full bg-rose-500 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        تأكيد الحذف
                      </button>
                      <button onClick={() => setDelId(null)} className="text-xs text-ink-300">
                        إلغاء
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => setEditing(n)}
                        aria-label="تعديل"
                        className="grid h-9 w-9 place-items-center rounded-full bg-ink-700/60 text-ink-300"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => setDelId(n.id)}
                        aria-label="حذف"
                        className="grid h-9 w-9 place-items-center rounded-full bg-ink-700/60 text-rose-400"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <NoteSheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title="تعديل الملاحظة"
        context={editing ? `${bookMap.get(editing.bookId)?.title ?? ""} · صفحة ${fmtNum(editing.page)}` : undefined}
        initialText={editing?.text}
        initialTags={editing?.tags}
        onSave={(text, tags) => editing && updateNote(editing.id, { text, tags })}
        z={60}
      />
    </div>
  );
}
