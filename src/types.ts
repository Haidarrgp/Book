export type BookFormat = "pdf" | "epub" | "summary";
export type BookStatus = "want" | "reading" | "completed";

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  status: BookStatus;
  /** مفتاح الكتاب المضمّن (ملخصات المعرفة) */
  seedKey?: string;
  hasFile: boolean;
  totalPages: number;
  currentPage: number;
  /** 0 - 100 */
  progress: number;
  /** موضع التمرير الرأسي داخل الصفحة */
  scrollTop: number;
  /** PDF: التكبير، EPUB/ملخص: مقياس الخط */
  zoom: number;
  /** EPUB CFI */
  location?: string;
  hue: number;
  cover?: string;
  addedAt: number;
  lastOpenedAt: number;
  updatedAt: number;
}

export interface Note {
  id: string;
  bookId: string;
  page: number;
  location?: string;
  chapter?: string;
  text: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  page: number;
  location?: string;
  label: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReadingSession {
  /** `${date}:${bookId}:${kind}` */
  id: string;
  bookId: string;
  date: string;
  seconds: number;
  kind: "focus" | "free";
  updatedAt: number;
}

export interface Prefs {
  dailyGoalMin: number;
  /** اتجاه التقليب: rtl = السحب لليمين للصفحة التالية */
  swipeDir: "rtl" | "ltr";
}

export interface ReaderTarget {
  bookId: string;
  page?: number;
  location?: string;
}

/** واجهة موحدة للعارضات (PDF / EPUB / ملخص) */
export interface ViewerHandle {
  getPageText: () => Promise<string>;
}
