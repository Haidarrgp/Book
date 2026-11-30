import { useEffect, type RefObject } from "react";

export interface GestureCallbacks {
  /** ratio: موضع النقر الأفقي نسبةً لعرض منطقة القراءة (0 يسار – 1 يمين) */
  onTap: (ratio: number) => void;
  /** dir: اتجاه حركة الإصبع */
  onSwipe: (dir: "left" | "right") => void;
  canSwipe?: () => boolean;
}

/** منطق لمس مشترك بين PDF / EPUB (داخل iframe) / الملخص */
export function makeGestureHandler(cb: () => GestureCallbacks) {
  let sx = 0;
  let sy = 0;
  let st = 0;
  let active = false;
  let lastTouchAt = 0;
  return {
    start(x: number, y: number) {
      sx = x;
      sy = y;
      st = Date.now();
      active = true;
      lastTouchAt = Date.now();
    },
    cancel() {
      active = false;
    },
    /** يعيد "tap" أو "swipe" أو null؛ ratioOf تحوّل x إلى نسبة */
    end(x: number, y: number, ratioOf: (x: number) => number) {
      if (!active) return null;
      active = false;
      lastTouchAt = Date.now();
      const dx = x - sx;
      const dy = y - sy;
      const dt = Date.now() - st;
      const c = cb();
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 500) {
        c.onTap(ratioOf(x));
        return "tap" as const;
      }
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6 && dt < 900) {
        if (!c.canSwipe || c.canSwipe()) {
          c.onSwipe(dx > 0 ? "right" : "left");
          return "swipe" as const;
        }
      }
      return null;
    },
    /** النقرات الناتجة عن اللمس تُتجاهل (نعالجها في touchend) */
    isGhostClick() {
      return Date.now() - lastTouchAt < 700;
    },
  };
}

export function useGestures(ref: RefObject<HTMLElement | null>, cbRef: RefObject<GestureCallbacks>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = makeGestureHandler(() => cbRef.current!);
    const ratioOf = (x: number) => {
      const r = el.getBoundingClientRect();
      return (x - r.left) / r.width;
    };
    const ts = (e: TouchEvent) => {
      if (e.touches.length > 1) return h.cancel();
      h.start(e.touches[0].clientX, e.touches[0].clientY);
    };
    const te = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      const res = h.end(t.clientX, t.clientY, ratioOf);
      if (res === "tap" && e.cancelable) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      if (h.isGhostClick()) return;
      const target = e.target as HTMLElement;
      if (target.closest("a,button,input,textarea")) return;
      cbRef.current!.onTap(ratioOf(e.clientX));
    };
    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchend", te, { passive: false });
    el.addEventListener("touchcancel", h.cancel, { passive: true });
    el.addEventListener("click", click);
    return () => {
      el.removeEventListener("touchstart", ts);
      el.removeEventListener("touchend", te);
      el.removeEventListener("touchcancel", h.cancel);
      el.removeEventListener("click", click);
    };
  }, [ref, cbRef]);
}
