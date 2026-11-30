import { useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  Clock,
  Flame,
  MoreHorizontal,
  Play,
  Plus,
  Sparkles,
  Library,
  Cloud,
  CloudOff,
  RefreshCw,
} from "lucide-react";
import { useStore } from "../lib/store";
import type { Book, BookStatus, ReaderTarget } from "../types";
import { Chip, Cover, EmptyState, ProgressBar } from "./ui";
import { computeStreak, fmtDuration, fmtNum, relativeTime, secondsByDay, todayKey } from "../lib/utils";
import { cn } from "../utils/cn";

type Filter = "all" | BookStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "reading", label: "أقرأها الآن" },
  { id: "completed", label: "مكتملة" },
  { id: "want", label: "أريد قراءتها" },
];

const STATUS_LABEL: Record<BookStatus, string> = {
  reading: "أقرأه الآن",
  completed: "مكتمل",
  want: "أريد قراءته",
};

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "ليلة هادئة";
  if (h < 12) return "صباح الخير";
  if (h < 17) return "مرحبًا بك";
  if (h < 21) return "مساء الخير";
  return "ليلة هادئة";
}

export function Home({
  onOpen,
  onDetail,
  onAdd,
}: {
  onOpen: (t: ReaderTarget) => void;
  onDetail: (b: Book) => void;
  onAdd: () => void;
}) {
  const { books, sessions, prefs, syncStatus, syncNow } = useStore();
  const [filter, setFilter] = useState<Filter>("all");

  const hero = useMemo(() => {
    const opened = books.filter((b) => b.lastOpenedAt > 0).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    return (
      opened[0] ??
      books.find((b) => b.status === "reading") ??
      [...books].sort((a, b) => b.addedAt - a.addedAt)[0]
    );
  }, [books]);

  const streak = useMemo(() => computeStreak(sessions), [sessions]);
  const todaySec = secondsByDay(sessions).get(todayKey()) ?? 0;
  const goalSec = prefs.dailyGoalMin * 60;
  const goalPct = Math.min(100, (todaySec / goalSec) * 100);

  const filtered = books
    .filter((b) => filter === "all" || b.status === filter)
    .sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt));

  const counts = useMemo(
    () => ({
      all: books.length,
      reading: books.filter((b) => b.status === "reading").length,
      completed: books.filter((b) => b.status === "completed").length,
      want: books.filter((b) => b.status === "want").length,
    }),
    [books],
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pb-6 pt-safe landscape:space-y-3">
      {/* الترويسة */}
      <header className="flex items-center justify-between pt-5 landscape:pt-1">
        <div>
          <p className="text-sm text-ink-300">{greeting()} 👋</p>
          <h1 className="text-2xl font-bold leading-tight">
            <span className="gold-text">رفيق القراءة</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {syncStatus !== "off" && (
            <button
              onClick={() => void syncNow()}
              aria-label="مزامنة"
              className="grid h-10 w-10 place-items-center rounded-full border border-ink-700 bg-ink-800/70 text-ink-300 active:scale-95"
            >
              {syncStatus === "syncing" ? (
                <RefreshCw size={17} className="animate-spin text-amber-400" />
              ) : syncStatus === "error" || syncStatus === "offline" ? (
                <CloudOff size={17} className="text-rose-400" />
              ) : (
                <Cloud size={17} className="text-emerald-400" />
              )}
            </button>
          )}
          <button
            onClick={onAdd}
            className="flex h-10 items-center gap-1.5 rounded-full bg-amber-400 px-4 text-sm font-bold text-ink-950 shadow-lg shadow-amber-500/20 active:scale-95"
          >
            <Plus size={18} strokeWidth={2.6} />
            إضافة كتاب
          </button>
        </div>
      </header>

      {/* بطاقة متابعة القراءة */}
      {hero ? (
        <section className="animate-rise">
          <HeroCard
            book={hero}
            onResume={() => onOpen({ bookId: hero.id })}
          />
        </section>
      ) : (
        <EmptyState
          icon={<BookOpen />}
          title="ابدأ رحلتك"
          text="أضف أول كتاب ليظهر هنا مع موضع قراءتك."
          action={
            <button onClick={onAdd} className="rounded-full bg-amber-400 px-5 py-2 text-sm font-bold text-ink-950">
              إضافة كتاب
            </button>
          }
        />
      )}

      {/* الإحصاءات */}
      <section className="grid grid-cols-2 gap-3">
        <div className="relative overflow-hidden rounded-3xl border border-ink-700/70 bg-ink-800/70 p-4">
          <div className="absolute -left-6 -top-6 h-24 w-24 rounded-full bg-amber-500/10 blur-2xl" />
          <div className="flex items-center gap-2 text-sm text-ink-300">
            <Flame size={16} className={streak > 0 ? "text-amber-400" : "text-ink-500"} />
            سلسلة القراءة
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-4xl font-bold text-amber-300">{fmtNum(streak)}</span>
            <span className="text-sm text-ink-300">{streak === 1 ? "يوم" : "أيام"}</span>
          </div>
          <p className="mt-1 text-xs text-ink-500">
            {streak > 0 ? "حافظ عليها اليوم 🔥" : "اقرأ دقيقة لتبدأ سلسلتك"}
          </p>
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-ink-700/70 bg-ink-800/70 p-4">
          <div className="absolute -left-6 -top-6 h-24 w-24 rounded-full bg-emerald-500/10 blur-2xl" />
          <div className="flex items-center gap-2 text-sm text-ink-300">
            <Clock size={16} className="text-emerald-400" />
            قراءة اليوم
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-300">{fmtDuration(todaySec)}</div>
          <ProgressBar value={goalPct} tone="emerald" className="mt-3" />
          <p className="mt-1.5 text-xs text-ink-500">
            الهدف {fmtNum(prefs.dailyGoalMin)} دقيقة {goalPct >= 100 && "✓"}
          </p>
        </div>
      </section>

      {/* المكتبة */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Library size={19} className="text-amber-400" />
            مكتبتي
          </h2>
          <span className="text-xs text-ink-500">{fmtNum(filtered.length)} كتاب</span>
        </div>

        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {FILTERS.map((f) => (
            <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
              <span className="ms-1.5 text-xs opacity-60">{fmtNum(counts[f.id])}</span>
            </Chip>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Sparkles />}
            title="لا توجد كتب هنا"
            text="غيّر التصنيف أو أضف كتابًا جديدًا."
          />
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
            {filtered.map((b, i) => (
              <BookCard
                key={b.id}
                book={b}
                index={i}
                onOpen={() => onOpen({ bookId: b.id })}
                onDetail={() => onDetail(b)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function HeroCard({ book, onResume }: { book: Book; onResume: () => void }) {
  const started = book.lastOpenedAt > 0;
  return (
    <div className="hero-glow relative overflow-hidden rounded-[28px] border border-ink-700/70 p-4 shadow-xl shadow-black/30">
      <div className="mb-3 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/12 px-3 py-1 text-xs font-bold text-amber-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
          {started ? "تابع القراءة" : "ابدأ من هنا"}
        </span>
        {started && <span className="text-xs text-ink-500">{relativeTime(book.lastOpenedAt)}</span>}
      </div>

      <div className="flex gap-4">
        <Cover book={book} className="w-[92px] shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="font-read text-xl font-semibold leading-snug text-balance">{book.title}</h2>
          <p className="mt-0.5 text-sm text-ink-300">{book.author}</p>

          <div className="mt-auto pt-3">
            <div className="mb-1.5 flex items-end justify-between text-sm">
              <span className="text-ink-200">
                صفحة <b className="text-amber-300">{fmtNum(book.currentPage)}</b>
                {book.totalPages > 0 && <span className="text-ink-500"> من {fmtNum(book.totalPages)}</span>}
              </span>
              <b className="text-lg text-amber-300">{fmtNum(book.progress)}٪</b>
            </div>
            <ProgressBar value={book.progress} />
          </div>
        </div>
      </div>

      <button
        onClick={onResume}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-amber-300 to-amber-500 py-3.5 text-base font-bold text-ink-950 shadow-lg shadow-amber-500/25 transition active:scale-[0.98]"
      >
        <Play size={18} fill="currentColor" />
        {started ? "استئناف الآن" : "ابدأ القراءة"}
      </button>
    </div>
  );
}

function BookCard({
  book,
  index,
  onOpen,
  onDetail,
}: {
  book: Book;
  index: number;
  onOpen: () => void;
  onDetail: () => void;
}) {
  return (
    <div className="animate-rise" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
      <div className="relative">
        <button onClick={onOpen} className="block w-full text-start transition active:scale-[0.97]" aria-label={`فتح ${book.title}`}>
          <Cover book={book} className="w-full" />
        </button>
        {book.status === "completed" && (
          <span className="absolute start-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white shadow">
            <Check size={14} strokeWidth={3} />
          </span>
        )}
        <button
          onClick={onDetail}
          aria-label="تفاصيل الكتاب"
          className="absolute bottom-2 end-2 grid h-8 w-8 place-items-center rounded-full bg-black/55 text-white backdrop-blur active:scale-90"
        >
          <MoreHorizontal size={16} />
        </button>
        {book.progress > 0 && book.status !== "completed" && (
          <div className="absolute inset-x-2 bottom-2 me-10">
            <ProgressBar value={book.progress} className="h-1 bg-black/50" />
          </div>
        )}
      </div>
      <div className="mt-2 px-0.5">
        <div className="line-clamp-2 text-sm font-bold leading-snug">{book.title}</div>
        <div className="mt-0.5 flex items-center justify-between text-xs">
          <span className="truncate text-ink-500">{book.author}</span>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5",
              book.status === "reading" && "bg-amber-400/12 text-amber-300",
              book.status === "completed" && "bg-emerald-400/12 text-emerald-300",
              book.status === "want" && "bg-ink-700/70 text-ink-300",
            )}
          >
            {STATUS_LABEL[book.status]}
          </span>
        </div>
      </div>
    </div>
  );
}
