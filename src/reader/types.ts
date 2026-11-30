import type { GestureCallbacks } from "./gestures";

export interface RelocateInfo {
  page: number;
  total?: number;
  progress?: number;
  scrollTop?: number;
  location?: string;
  chapter?: string;
}

/** نص صفحة منظم + معلومات التخطيط */
export interface PageText {
  page: number;
  text: string;
  chars: number;
  columns: number;
  /** هل الصفحة صورة ممسوحة (لا طبقة نص) */
  scanned: boolean;
}

export interface ViewerApi {
  next: () => void;
  prev: () => void;
  goToPage: (page: number) => void;
  goToLocation: (cfi: string) => void;
  /** نص الصفحة الحالية بعد التنظيم */
  getPageText: () => Promise<string>;
  /** نص صفحة محددة بالرقم (وإن لم تكن معروضة) */
  getTextAt?: (page: number) => Promise<PageText>;
  /** صورة صفحة محددة بصيغة data URL — للصفحات الممسوحة ضوئيًا */
  getPageImage?: (page: number) => Promise<string | null>;
  /** عرض الصفحة بالنقاط (PDF) */
  getPageWidth?: () => Promise<number | undefined>;
  /** هل المصدر يدعم القراءة بالصور */
  canImage?: boolean;
}

export interface ViewerProps extends GestureCallbacks {
  initialPage: number;
  initialScroll: number;
  initialLocation?: string;
  zoom: number;
  night?: boolean;
  /** شاشة قصيرة (هاتف أفقي): تقليل الهوامش الرأسية */
  compact?: boolean;
  onRelocate: (i: RelocateInfo) => void;
  onReady: (total: number) => void;
  onError: (msg: string) => void;
}
