import type { ReadingSession } from "../types";

export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export const fmtNum = (n: number) =>
  Math.round(n).toLocaleString("ar-EG", { useGrouping: false });

export const todayKey = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export function fmtDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  if (mins < 1) return seconds > 0 ? "أقل من دقيقة" : "٠ دقيقة";
  if (mins < 60) return `${fmtNum(mins)} دقيقة`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${fmtNum(h)} ساعة و${fmtNum(m)} د` : `${fmtNum(h)} ساعة`;
}

export function fmtClock(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
    .replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

export function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString("ar-EG", {
    day: "numeric",
    month: "short",
  });
}

export function relativeTime(ts: number) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "الآن";
  if (min < 60) return `منذ ${fmtNum(min)} دقيقة`;
  const h = Math.floor(min / 60);
  if (h < 24) return `منذ ${fmtNum(h)} ساعة`;
  const d = Math.floor(h / 24);
  if (d < 7) return d === 1 ? "أمس" : `منذ ${fmtNum(d)} أيام`;
  return fmtDate(ts);
}

/** مجموع الثواني لكل يوم */
export function secondsByDay(sessions: ReadingSession[]) {
  const map = new Map<string, number>();
  for (const s of sessions) map.set(s.date, (map.get(s.date) ?? 0) + s.seconds);
  return map;
}

/** عدد الأيام المتتالية (قراءة ≥ دقيقة) */
export function computeStreak(sessions: ReadingSession[]) {
  const map = secondsByDay(sessions);
  const active = (d: Date) => (map.get(todayKey(d)) ?? 0) >= 60;
  const cursor = new Date();
  if (!active(cursor)) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (active(cursor)) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function lastNDays(n: number) {
  const out: { key: string; label: string }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push({
      key: todayKey(d),
      label: d.toLocaleDateString("ar-EG", { weekday: "short" }),
    });
  }
  return out;
}

export function downloadText(filename: string, text: string, type = "text/markdown") {
  const blob = new Blob(["\ufeff" + text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DEFAULT_TAGS = ["تطبيق", "فكرة", "مهم", "اقتباس", "سؤال"];

export function parseTags(input: string) {
  return Array.from(
    new Set(
      input
        .split(/[\s,،#]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  );
}
