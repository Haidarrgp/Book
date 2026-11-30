import { useCallback, useEffect, useRef, useState } from "react";

export const FOCUS_SECONDS = 25 * 60;

/**
 * ساعة القراءة:
 *  - جلسة تركيز 25 دقيقة (تُسجَّل كـ focus)
 *  - القراءة الحرة تُسجَّل (free) فقط عند وجود نشاط خلال آخر دقيقتين
 *  - يُحفظ الوقت تلقائيًا كل 15 ثانية وعند الخروج/إخفاء التبويب
 */
export function useReadingClock(
  bookId: string,
  addSeconds: (bookId: string, s: number, kind: "focus" | "free") => void,
  onFocusDone: () => void,
) {
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(FOCUS_SECONDS);
  const pending = useRef({ focus: 0, free: 0 });
  const lastActivity = useRef(Date.now());
  const addRef = useRef(addSeconds);
  addRef.current = addSeconds;
  const doneRef = useRef(onFocusDone);
  doneRef.current = onFocusDone;
  const runningRef = useRef(false);
  runningRef.current = running;

  const flush = useCallback(() => {
    const p = pending.current;
    if (p.focus > 0) addRef.current(bookId, p.focus, "focus");
    if (p.free > 0) addRef.current(bookId, p.free, "free");
    pending.current = { focus: 0, free: 0 };
  }, [bookId]);

  useEffect(() => {
    const bump = () => {
      lastActivity.current = Date.now();
    };
    const events = ["touchstart", "pointerdown", "keydown", "scroll", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true, capture: true }));

    let ticks = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      if (runningRef.current) {
        pending.current.focus += 1;
        setRemaining((r) => {
          if (r <= 1) {
            setTimeout(() => {
              setRunning(false);
              flush();
              doneRef.current();
            }, 0);
            return FOCUS_SECONDS;
          }
          return r - 1;
        });
      } else if (Date.now() - lastActivity.current < 120000) {
        pending.current.free += 1;
      }
      ticks += 1;
      if (ticks % 15 === 0) flush();
    }, 1000);

    const onHide = () => document.hidden && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, bump, { capture: true }));
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const toggle = useCallback(() => setRunning((r) => !r), []);
  const reset = useCallback(() => {
    setRunning(false);
    setRemaining(FOCUS_SECONDS);
    flush();
  }, [flush]);

  return { running, remaining, toggle, reset };
}
