import { useRef, useState } from "react";
import { FilePlus2, FileUp, Link2, Loader2, Play, Trash2 } from "lucide-react";
import { Cover, ProgressBar, Sheet } from "./ui";
import { useStore } from "../lib/store";
import type { Book, BookStatus, ReaderTarget } from "../types";
import { detectFormat } from "../lib/files";
import { fmtNum } from "../lib/utils";
import { cn } from "../utils/cn";

const STATUSES: { id: BookStatus; label: string }[] = [
  { id: "want", label: "أريد قراءته" },
  { id: "reading", label: "أقرأه الآن" },
  { id: "completed", label: "مكتمل" },
];

const FORMAT_LABEL = { pdf: "PDF", epub: "EPUB", summary: "ملخص أفكار" } as const;

/* ---------------- تفاصيل كتاب ---------------- */
export function BookDetailSheet({
  bookId,
  onClose,
  onOpen,
}: {
  bookId: string | null;
  onClose: () => void;
  onOpen: (t: ReaderTarget) => void;
}) {
  const { books, notes, bookmarks, setStatus, removeBook, attachFile } = useStore();
  const book = books.find((b) => b.id === bookId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  const close = () => {
    setConfirmDel(false);
    setError("");
    onClose();
  };

  if (!book) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const nNotes = notes.filter((n) => n.bookId === book.id).length;
  const nMarks = bookmarks.filter((n) => n.bookId === book.id).length;

  const onFile = async (f?: File) => {
    if (!f) return;
    setError("");
    if (!detectFormat(f)) return setError("اختر ملف PDF أو EPUB فقط.");
    setBusy(true);
    try {
      await attachFile(book.id, f);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر قراءة الملف.");
    } finally {
      setBusy(false);
    }
  };

  const canAttach = book.format === "summary" || !book.hasFile;

  return (
    <Sheet open={!!bookId} onClose={close} title="تفاصيل الكتاب">
      <div className="space-y-5">
        <div className="flex gap-4">
          <Cover book={book} className="w-24 shrink-0" />
          <div className="min-w-0 flex-1">
            <h4 className="font-read text-xl font-semibold leading-snug text-balance">{book.title}</h4>
            <p className="mt-1 text-sm text-ink-300">{book.author}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-ink-700 px-2.5 py-1 text-ink-200">{FORMAT_LABEL[book.format]}</span>
              {book.totalPages > 0 && (
                <span className="rounded-full bg-ink-700 px-2.5 py-1 text-ink-200">{fmtNum(book.totalPages)} صفحة</span>
              )}
              <span className="rounded-full bg-ink-700 px-2.5 py-1 text-ink-200">{fmtNum(nNotes)} ملاحظة</span>
              <span className="rounded-full bg-ink-700 px-2.5 py-1 text-ink-200">{fmtNum(nMarks)} علامة</span>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-sm">
            <span className="text-ink-300">
              صفحة {fmtNum(book.currentPage)}
              {book.totalPages > 0 && ` من ${fmtNum(book.totalPages)}`}
            </span>
            <b className="text-amber-300">{fmtNum(book.progress)}٪</b>
          </div>
          <ProgressBar value={book.progress} />
        </div>

        <div className="grid grid-cols-3 gap-2">
          {STATUSES.map((s) => (
            <button
              key={s.id}
              onClick={() => setStatus(book.id, s.id)}
              className={cn(
                "rounded-xl border py-2.5 text-sm font-medium transition active:scale-95",
                book.status === s.id
                  ? s.id === "completed"
                    ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                    : "border-amber-400/60 bg-amber-400/15 text-amber-300"
                  : "border-ink-700 bg-ink-800 text-ink-300",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        {book.format !== "summary" && !book.hasFile ? (
          <p className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm leading-relaxed text-amber-200">
            هذا الكتاب مُزامَن من جهاز آخر، ملفه غير موجود على هذا الجهاز. اربط الملف لمتابعة القراءة.
          </p>
        ) : (
          <button
            onClick={() => {
              close();
              onOpen({ bookId: book.id });
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-amber-300 to-amber-500 py-3.5 font-bold text-ink-950 active:scale-[0.98]"
          >
            <Play size={18} fill="currentColor" />
            {book.lastOpenedAt ? "استئناف القراءة" : "ابدأ القراءة"}
          </button>
        )}

        {canAttach && (
          <div className="rounded-2xl border border-ink-700 bg-ink-800/60 p-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-400/12 text-emerald-300">
                <Link2 size={19} />
              </div>
              <div className="flex-1">
                <div className="font-bold">ربط ملف الكتاب الكامل</div>
                <p className="mt-1 text-sm leading-relaxed text-ink-300">
                  {book.format === "summary"
                    ? "هذه نسخة ملخّص أفكار مضمّنة. ارفع ملف PDF أو EPUB الخاص بك لقراءة الكتاب كاملًا (يُخزَّن على جهازك فقط)."
                    : "ارفع ملف الكتاب لحفظه على هذا الجهاز."}
                </p>
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.epub,application/pdf,application/epub+zip"
              className="hidden"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/10 py-2.5 text-sm font-bold text-emerald-300 active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}
              {busy ? "جارٍ المعالجة..." : "اختيار ملف PDF / EPUB"}
            </button>
            {error && <p className="mt-2 text-sm text-rose-400">{error}</p>}
          </div>
        )}

        <div className="pt-1">
          {confirmDel ? (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3">
              <span className="flex-1 text-sm text-rose-200">حذف الكتاب وملاحظاته وعلاماته؟</span>
              <button
                onClick={async () => {
                  await removeBook(book.id);
                  close();
                }}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-sm font-bold text-white"
              >
                حذف
              </button>
              <button onClick={() => setConfirmDel(false)} className="rounded-lg bg-ink-700 px-3 py-1.5 text-sm">
                تراجع
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDel(true)}
              className="flex items-center gap-2 text-sm text-rose-400/80 hover:text-rose-400"
            >
              <Trash2 size={15} /> حذف من المكتبة
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/* ---------------- إضافة كتاب ---------------- */
export function AddBookSheet({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (b: Book) => void;
}) {
  const { addBookFromFile } = useStore();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);

  const handle = async (files?: FileList | null) => {
    if (!files?.length) return;
    setError("");
    setBusy(true);
    let last: Book | null = null;
    try {
      for (const f of Array.from(files)) {
        if (!detectFormat(f)) {
          setError(`الملف «${f.name}» غير مدعوم — PDF أو EPUB فقط.`);
          continue;
        }
        last = await addBookFromFile(f);
      }
      if (last) {
        onAdded(last);
        onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر قراءة الملف. قد يكون تالفًا أو محميًا بكلمة مرور.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="إضافة كتاب">
      <div className="space-y-4">
        <input
          ref={ref}
          type="file"
          multiple
          accept=".pdf,.epub,application/pdf,application/epub+zip"
          className="hidden"
          onChange={(e) => {
            void handle(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          disabled={busy}
          onClick={() => ref.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void handle(e.dataTransfer.files);
          }}
          className={cn(
            "flex w-full flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-6 py-10 text-center transition active:scale-[0.99]",
            drag ? "border-amber-400 bg-amber-400/10" : "border-ink-600 bg-ink-800/50",
          )}
        >
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-amber-400/12 text-amber-300">
            {busy ? <Loader2 size={30} className="animate-spin" /> : <FilePlus2 size={30} />}
          </div>
          <div className="text-lg font-bold">{busy ? "جارٍ تجهيز الكتاب..." : "اختر ملف PDF أو EPUB"}</div>
          <p className="max-w-xs text-sm leading-relaxed text-ink-300">
            يُحفَظ الملف داخل جهازك (IndexedDB) ليُفتح فورًا ودون اتصال، ويُستخرَج الغلاف والعنوان تلقائيًا.
          </p>
        </button>
        {error && <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}
        <p className="text-xs leading-relaxed text-ink-500">
          نصيحة: الكتب الأربعة الموجودة في مكتبتك تحتوي ملخصات أفكار؛ افتح «⋯» على أي كتاب لربط ملفه الكامل.
        </p>
      </div>
    </Sheet>
  );
}
