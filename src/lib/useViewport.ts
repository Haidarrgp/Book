import { useEffect, useState } from "react";

export interface Viewport {
  width: number;
  height: number;
  landscape: boolean;
  /** شاشة قصيرة (هاتف أفقي) — نقلّل الهوامش الرأسية */
  short: boolean;
  /** شاشة ضيقة جدًا (هواتف صغيرة) */
  narrow: boolean;
}

function read(): Viewport {
  if (typeof window === "undefined") {
    return { width: 1024, height: 768, landscape: true, short: false, narrow: false };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  return {
    width,
    height,
    landscape: width > height,
    short: height <= 560,
    narrow: width <= 360,
  };
}

/**
 * يراقب دوران الجهاز وتغيّر المقاس أثناء التشغيل.
 * يعتمد على visualViewport عند توفره لأنه أدق مع لوحات المفاتيح والمتصفحات الجوّالة.
 */
export function useViewport(): Viewport {
  const [vp, setVp] = useState<Viewport>(read);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setVp(read()));
    };
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    const mqls = [window.matchMedia("(orientation: landscape)"), window.matchMedia("(max-height: 560px)")];
    mqls.forEach((m) => m.addEventListener?.("change", update));
    update();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      vv?.removeEventListener("resize", update);
      mqls.forEach((m) => m.removeEventListener?.("change", update));
    };
  }, []);
  return vp;
}
