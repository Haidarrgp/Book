import { useMemo } from "react";
import { Cloud, CloudOff, Flame, RefreshCw, Target, Timer, Trophy, Hand } from "lucide-react";
import { useStore } from "../lib/store";
import { syncEnabled } from "../lib/supabase";
import { computeStreak, fmtDuration, fmtNum, lastNDays, relativeTime, secondsByDay, todayKey } from "../lib/utils";
import { Chip } from "./ui";

const GOALS = [10, 20, 30, 45, 60];

export function Activity() {
  const { sessions, books, prefs, setPrefs, syncStatus, lastSync, syncNow } = useStore();

  const byDay = useMemo(() => secondsByDay(sessions), [sessions]);
  const week = useMemo(
    () => lastNDays(7).map((d) => ({ ...d, sec: byDay.get(d.key) ?? 0 })),
    [byDay],
  );
  const maxSec = Math.max(prefs.dailyGoalMin * 60, ...week.map((w) => w.sec));
  const streak = computeStreak(sessions);
  const total = sessions.reduce((a, s) => a + s.seconds, 0);
  const focus = sessions.filter((s) => s.kind === "focus").reduce((a, s) => a + s.seconds, 0);
  const today = byDay.get(todayKey()) ?? 0;

  const perBook = useMemo(() => {
    const m = new Map<string, number>();
    sessions.forEach((s) => m.set(s.bookId, (m.get(s.bookId) ?? 0) + s.seconds));
    return [...m.entries()]
      .map(([id, sec]) => ({ book: books.find((b) => b.id === id), sec }))
      .filter((x) => x.book)
      .sort((a, b) => b.sec - a.sec)
      .slice(0, 5);
  }, [sessions, books]);

  const statusText: Record<string, string> = {
    off: "المزامنة غير مفعّلة — البيانات محفوظة على جهازك فقط.",
    idle: "جاهز للمزامنة.",
    syncing: "جارٍ المزامنة…",
    ok: lastSync ? `آخر مزامنة ${relativeTime(lastSync)}` : "تمت المزامنة",
    error: "تعذّرت المزامنة. تحقق من إعدادات Supabase والجداول.",
    offline: "لا يوجد اتصال — ستتم المزامنة تلقائيًا عند عودته.",
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 pb-32 pt-safe">
      <header className="pt-5">
        <h1 className="text-2xl font-bold">نشاطي</h1>
        <p className="text-sm text-ink-300">تابع عاداتك القرائية وإعداداتك</p>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {[
          { icon: <Flame size={18} className="text-amber-400" />, v: `${fmtNum(streak)}`, l: "يوم متتالٍ" },
          { icon: <Timer size={18} className="text-emerald-400" />, v: fmtDuration(focus), l: "وقت التركيز" },
          { icon: <Trophy size={18} className="text-amber-300" />, v: fmtDuration(total), l: "إجمالي القراءة" },
        ].map((s) => (
          <div key={s.l} className="rounded-3xl border border-ink-700/70 bg-ink-800/70 p-3.5 text-center">
            <div className="mb-1.5 flex justify-center">{s.icon}</div>
            <div className="text-lg font-bold leading-tight">{s.v}</div>
            <div className="mt-0.5 text-[11px] text-ink-500">{s.l}</div>
          </div>
        ))}
      </div>

      <section className="rounded-3xl border border-ink-700/70 bg-ink-800/70 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold">آخر ٧ أيام</h2>
          <span className="text-xs text-ink-500">اليوم: {fmtDuration(today)}</span>
        </div>
        <div className="relative flex h-40 items-end justify-between gap-2">
          {week.map((d, i) => {
            const h = (d.sec / maxSec) * 100;
            const isToday = i === week.length - 1;
            const hit = d.sec >= prefs.dailyGoalMin * 60;
            return (
              <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className="text-[10px] text-ink-500">{d.sec >= 60 ? fmtNum(d.sec / 60) : ""}</div>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t-lg rounded-b-sm transition-all duration-700 ${
                      hit
                        ? "bg-gradient-to-t from-emerald-600 to-emerald-300"
                        : "bg-gradient-to-t from-amber-600 to-amber-300"
                    } ${d.sec === 0 ? "opacity-20" : ""}`}
                    style={{ height: `${Math.max(d.sec > 0 ? 6 : 3, h)}%` }}
                  />
                </div>
                <div className={`text-[11px] ${isToday ? "font-bold text-amber-300" : "text-ink-300"}`}>{d.label}</div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-ink-500">الأعمدة الخضراء = تحقيق الهدف اليومي · الأرقام بالدقائق</p>
      </section>

      {perBook.length > 0 && (
        <section className="rounded-3xl border border-ink-700/70 bg-ink-800/70 p-5">
          <h2 className="mb-3 font-bold">أكثر الكتب قراءة</h2>
          <ul className="space-y-3">
            {perBook.map(({ book, sec }) => (
              <li key={book!.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate font-read text-base">{book!.title}</span>
                <span className="shrink-0 text-ink-300">{fmtDuration(sec)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-4 rounded-3xl border border-ink-700/70 bg-ink-800/70 p-5">
        <div>
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            <Target size={17} className="text-emerald-400" />
            الهدف اليومي
          </h2>
          <div className="flex flex-wrap gap-2">
            {GOALS.map((g) => (
              <Chip key={g} tone="emerald" active={prefs.dailyGoalMin === g} onClick={() => setPrefs({ dailyGoalMin: g })}>
                {fmtNum(g)} دقيقة
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            <Hand size={17} className="text-amber-400" />
            اتجاه التقليب بالسحب
          </h2>
          <div className="flex gap-2">
            <Chip active={prefs.swipeDir === "rtl"} onClick={() => setPrefs({ swipeDir: "rtl" })}>
              عربي: اسحب يمينًا ← التالي
            </Chip>
            <Chip active={prefs.swipeDir === "ltr"} onClick={() => setPrefs({ swipeDir: "ltr" })}>
              لاتيني: اسحب يسارًا ← التالي
            </Chip>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-ink-700/70 bg-ink-800/70 p-5">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ink-700/70">
            {syncStatus === "off" || syncStatus === "error" || syncStatus === "offline" ? (
              <CloudOff size={20} className={syncStatus === "off" ? "text-ink-300" : "text-rose-400"} />
            ) : (
              <Cloud size={20} className="text-emerald-400" />
            )}
          </div>
          <div className="flex-1">
            <h2 className="font-bold">المزامنة السحابية (Supabase)</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-300">{statusText[syncStatus]}</p>
            {!syncEnabled && (
              <p className="mt-2 text-xs leading-relaxed text-ink-500">
                لتفعيلها اضبط <code className="rounded bg-ink-900 px-1">VITE_SUPABASE_URL</code> و
                <code className="rounded bg-ink-900 px-1">VITE_SUPABASE_ANON_KEY</code> ثم نفّذ ملف
                supabase/schema.sql.
              </p>
            )}
          </div>
        </div>
        {syncEnabled && (
          <button
            onClick={() => void syncNow()}
            disabled={syncStatus === "syncing"}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/10 py-2.5 text-sm font-bold text-emerald-300 disabled:opacity-60"
          >
            <RefreshCw size={15} className={syncStatus === "syncing" ? "animate-spin" : ""} />
            مزامنة الآن
          </button>
        )}
        <p className="mt-3 text-xs text-ink-500">ملفات الكتب نفسها لا تُرفع للسحابة — تبقى على جهازك.</p>
      </section>
    </div>
  );
}
