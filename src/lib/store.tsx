import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Book,
  BookStatus,
  Bookmark,
  Note,
  Prefs,
  ReadingSession,
} from "../types";
import {
  deleteFile,
  deleteItem,
  hasStorage,
  loadAll,
  putItem,
  saveFile,
  type StoreName,
} from "./db";
import { SEED_BOOKS } from "./seed";
import { inspectFile } from "./files";
import { queueDelete, runSync } from "./sync";
import { syncEnabled } from "./supabase";
import { todayKey, uid } from "./utils";

export type SyncStatus = "off" | "idle" | "syncing" | "ok" | "error" | "offline";

export interface ProgressPatch {
  page: number;
  total?: number;
  /** نسبة دقيقة (0-100) إن توفرت */
  progress?: number;
  scrollTop?: number;
  zoom?: number;
  location?: string;
}

interface StoreValue {
  ready: boolean;
  books: Book[];
  notes: Note[];
  bookmarks: Bookmark[];
  sessions: ReadingSession[];
  prefs: Prefs;
  syncStatus: SyncStatus;
  lastSync: number | null;
  setPrefs: (p: Partial<Prefs>) => void;
  addBookFromFile: (file: File) => Promise<Book>;
  attachFile: (bookId: string, file: File) => Promise<void>;
  updateBook: (id: string, patch: Partial<Book>) => void;
  setStatus: (id: string, status: BookStatus) => void;
  removeBook: (id: string) => Promise<void>;
  touchBook: (id: string) => void;
  saveProgress: (id: string, p: ProgressPatch) => void;
  addNote: (n: Omit<Note, "id" | "createdAt" | "updatedAt">) => Note;
  updateNote: (id: string, patch: Partial<Note>) => void;
  removeNote: (id: string) => void;
  addBookmark: (b: Omit<Bookmark, "id" | "createdAt" | "updatedAt">) => void;
  removeBookmark: (id: string) => void;
  addSeconds: (bookId: string, seconds: number, kind: "focus" | "free") => void;
  syncNow: () => Promise<void>;
}

const Ctx = createContext<StoreValue | null>(null);

const PREFS_KEY = "kb-prefs";
const SEEDED_KEY = "kb-seeded";
const defaultPrefs: Prefs = { dailyGoalMin: 20, swipeDir: "rtl" };

function loadPrefs(): Prefs {
  try {
    return { ...defaultPrefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return defaultPrefs;
  }
}

function seedBooks(existing: Book[]): Book[] {
  let seeded: string[] = [];
  try {
    seeded = JSON.parse(localStorage.getItem(SEEDED_KEY) || "[]");
  } catch {
    /* تجاهل */
  }
  const now = Date.now();
  const created: Book[] = [];
  SEED_BOOKS.forEach((s, i) => {
    if (seeded.includes(s.key) || existing.some((b) => b.seedKey === s.key)) return;
    created.push({
      id: uid(),
      title: s.title,
      author: s.author,
      format: "summary",
      status: "want",
      seedKey: s.key,
      hasFile: true,
      totalPages: s.pages.length,
      currentPage: 1,
      progress: 0,
      scrollTop: 0,
      zoom: 1,
      hue: s.hue,
      addedAt: now - i,
      lastOpenedAt: 0,
      updatedAt: now - i,
    });
  });
  localStorage.setItem(SEEDED_KEY, JSON.stringify(SEED_BOOKS.map((s) => s.key)));
  return created;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(syncEnabled ? "idle" : "off");
  const [lastSync, setLastSync] = useState<number | null>(null);

  const snap = useRef({ books, notes, bookmarks, sessions });
  snap.current = { books, notes, bookmarks, sessions };
  const syncTimer = useRef<number | null>(null);
  const syncing = useRef(false);

  // ---------- تحميل أولي من IndexedDB ----------
  // إن رفض المتصفح التخزين (تصفح خاص/WebView مقيّد) نعمل بذاكرة الجلسة بدل شاشة تحميل لا تنتهي.
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const data = hasStorage()
          ? await loadAll()
          : { books: [], notes: [], bookmarks: [], sessions: [] };
        if (off) return;
        const created = seedBooks(data.books);
        if (hasStorage()) {
          for (const b of created) {
            try {
              await putItem("books", b);
            } catch {
              /* حصة ممتلئة */
            }
          }
        }
        setBooks([...data.books, ...created]);
        setNotes(data.notes);
        setBookmarks(data.bookmarks);
        setSessions(data.sessions);
        setReady(true);
      } catch (e) {
        console.warn("storage unavailable", e);
        if (!off) {
          setBooks((prev) => (prev.length ? prev : seedBooks([])));
          setReady(true);
        }
      }
    })();
    return () => {
      off = true;
    };
  }, []);

  // ---------- المزامنة ----------
  const syncNow = useCallback(async () => {
    if (!syncEnabled || syncing.current) return;
    if (!navigator.onLine) {
      setSyncStatus("offline");
      return;
    }
    syncing.current = true;
    setSyncStatus("syncing");
    try {
      const { pulled } = await runSync(snap.current);
      if (pulled.books?.length) {
        const incoming = pulled.books as Book[];
        const merged = incoming.map((r) => {
          const local = snap.current.books.find((b) => b.id === r.id);
          return {
            ...r,
            cover: local?.cover,
            hasFile: local ? local.hasFile : r.format === "summary",
          } as Book;
        });
        for (const b of merged) await putItem("books", b);
        setBooks((prev) => {
          const map = new Map(prev.map((b) => [b.id, b]));
          merged.forEach((b) => map.set(b.id, b));
          return Array.from(map.values());
        });
      }
      const apply = async <T extends { id: string }>(
        store: StoreName,
        items: unknown[] | undefined,
        set: (fn: (p: T[]) => T[]) => void,
      ) => {
        if (!items?.length) return;
        for (const it of items) await putItem(store, it as never);
        set((prev) => {
          const map = new Map(prev.map((x) => [x.id, x]));
          (items as T[]).forEach((x) => map.set(x.id, x));
          return Array.from(map.values());
        });
      };
      await apply<Note>("notes", pulled.notes, setNotes);
      await apply<Bookmark>("bookmarks", pulled.bookmarks, setBookmarks);
      await apply<ReadingSession>("sessions", pulled.sessions, setSessions);
      setLastSync(Date.now());
      setSyncStatus("ok");
    } catch (e) {
      console.warn("sync failed", e);
      setSyncStatus("error");
    } finally {
      syncing.current = false;
    }
  }, []);

  const scheduleSync = useCallback(() => {
    if (!syncEnabled) return;
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => void syncNow(), 5000);
  }, [syncNow]);

  useEffect(() => {
    if (!ready || !syncEnabled) return;
    void syncNow();
    const on = () => void syncNow();
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [ready, syncNow]);

  // ---------- أدوات داخلية ----------
  const persistBook = useCallback(
    (b: Book) => {
      void putItem("books", b);
      scheduleSync();
    },
    [scheduleSync],
  );

  const updateBook = useCallback(
    (id: string, patch: Partial<Book>) => {
      const cur = snap.current.books.find((b) => b.id === id);
      if (!cur) return;
      const next: Book = { ...cur, ...patch, updatedAt: Date.now() };
      snap.current = {
        ...snap.current,
        books: snap.current.books.map((b) => (b.id === id ? next : b)),
      };
      setBooks((prev) => prev.map((b) => (b.id === id ? next : b)));
      persistBook(next);
    },
    [persistBook],
  );

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    setPrefsState((prev) => {
      const next = { ...prev, ...p };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const addBookFromFile = useCallback(
    async (file: File) => {
      const info = await inspectFile(file);
      const now = Date.now();
      const book: Book = {
        id: uid(),
        title: info.title,
        author: info.author,
        format: info.format,
        status: "want",
        hasFile: true,
        totalPages: info.totalPages,
        currentPage: 1,
        progress: 0,
        scrollTop: 0,
        zoom: 1,
        hue: Math.floor(Math.random() * 360),
        cover: info.cover,
        addedAt: now,
        lastOpenedAt: 0,
        updatedAt: now,
      };
      await saveFile(book.id, file);
      await putItem("books", book);
      setBooks((p) => [book, ...p]);
      scheduleSync();
      return book;
    },
    [scheduleSync],
  );

  const attachFile = useCallback(
    async (bookId: string, file: File) => {
      const info = await inspectFile(file);
      await saveFile(bookId, file);
      updateBook(bookId, {
        format: info.format,
        hasFile: true,
        totalPages: info.totalPages,
        currentPage: 1,
        progress: 0,
        scrollTop: 0,
        location: undefined,
        cover: info.cover ?? undefined,
        seedKey: undefined,
      });
    },
    [updateBook],
  );

  const setStatus = useCallback(
    (id: string, status: BookStatus) => {
      updateBook(id, {
        status,
        ...(status === "completed" ? { progress: 100 } : {}),
      });
    },
    [updateBook],
  );

  const removeBook = useCallback(
    async (id: string) => {
      const ns = snap.current.notes.filter((n) => n.bookId === id);
      const bs = snap.current.bookmarks.filter((n) => n.bookId === id);
      const ss = snap.current.sessions.filter((n) => n.bookId === id);
      await deleteItem("books", id);
      await deleteFile(id);
      queueDelete("books", id);
      for (const n of ns) {
        await deleteItem("notes", n.id);
        queueDelete("notes", n.id);
      }
      for (const n of bs) {
        await deleteItem("bookmarks", n.id);
        queueDelete("bookmarks", n.id);
      }
      for (const n of ss) {
        await deleteItem("sessions", n.id);
        queueDelete("sessions", n.id);
      }
      setBooks((p) => p.filter((b) => b.id !== id));
      setNotes((p) => p.filter((n) => n.bookId !== id));
      setBookmarks((p) => p.filter((n) => n.bookId !== id));
      setSessions((p) => p.filter((n) => n.bookId !== id));
      scheduleSync();
    },
    [scheduleSync],
  );

  const touchBook = useCallback(
    (id: string) => {
      updateBook(id, { lastOpenedAt: Date.now() });
    },
    [updateBook],
  );

  const saveProgress = useCallback(
    (id: string, p: ProgressPatch) => {
      const cur = snap.current.books.find((b) => b.id === id);
      if (!cur) return;
      const total = p.total ?? cur.totalPages;
      let progress =
        p.progress ?? (total > 0 ? Math.min(100, Math.round((p.page / total) * 100)) : cur.progress);
      if (p.page >= total && total > 0 && p.progress === undefined) progress = 100;
      let status = cur.status;
      if (progress >= 100) status = "completed";
      else if (status === "want") status = "reading";
      const next: Book = {
        ...cur,
        totalPages: total,
        currentPage: p.page,
        progress,
        scrollTop: p.scrollTop ?? cur.scrollTop,
        zoom: p.zoom ?? cur.zoom,
        location: p.location ?? cur.location,
        status,
        lastOpenedAt: Date.now(),
        updatedAt: Date.now(),
      };
      snap.current = { ...snap.current, books: snap.current.books.map((b) => (b.id === id ? next : b)) };
      setBooks((prev) => prev.map((b) => (b.id === id ? next : b)));
      persistBook(next);
    },
    [persistBook],
  );

  // ---------- الملاحظات ----------
  const addNote = useCallback(
    (n: Omit<Note, "id" | "createdAt" | "updatedAt">) => {
      const now = Date.now();
      const note: Note = { ...n, id: uid(), createdAt: now, updatedAt: now };
      void putItem("notes", note);
      setNotes((p) => [note, ...p]);
      scheduleSync();
      return note;
    },
    [scheduleSync],
  );

  const updateNote = useCallback(
    (id: string, patch: Partial<Note>) => {
      const cur = snap.current.notes.find((n) => n.id === id);
      if (!cur) return;
      const next = { ...cur, ...patch, updatedAt: Date.now() };
      void putItem("notes", next);
      setNotes((p) => p.map((n) => (n.id === id ? next : n)));
      scheduleSync();
    },
    [scheduleSync],
  );

  const removeNote = useCallback(
    (id: string) => {
      void deleteItem("notes", id);
      queueDelete("notes", id);
      setNotes((p) => p.filter((n) => n.id !== id));
      scheduleSync();
    },
    [scheduleSync],
  );

  // ---------- العلامات المرجعية ----------
  const addBookmark = useCallback(
    (b: Omit<Bookmark, "id" | "createdAt" | "updatedAt">) => {
      const now = Date.now();
      const bm: Bookmark = { ...b, id: uid(), createdAt: now, updatedAt: now };
      void putItem("bookmarks", bm);
      setBookmarks((p) => [...p, bm]);
      scheduleSync();
    },
    [scheduleSync],
  );

  const removeBookmark = useCallback(
    (id: string) => {
      void deleteItem("bookmarks", id);
      queueDelete("bookmarks", id);
      setBookmarks((p) => p.filter((b) => b.id !== id));
      scheduleSync();
    },
    [scheduleSync],
  );

  // ---------- جلسات القراءة ----------
  const addSeconds = useCallback(
    (bookId: string, seconds: number, kind: "focus" | "free") => {
      if (seconds <= 0) return;
      const date = todayKey();
      const id = `${date}:${bookId}:${kind}`;
      const cur = snap.current.sessions.find((s) => s.id === id);
      const next: ReadingSession = {
        id,
        bookId,
        date,
        kind,
        seconds: (cur?.seconds ?? 0) + seconds,
        updatedAt: Date.now(),
      };
      snap.current = {
        ...snap.current,
        sessions: cur
          ? snap.current.sessions.map((s) => (s.id === id ? next : s))
          : [...snap.current.sessions, next],
      };
      void putItem("sessions", next);
      setSessions((p) => (cur ? p.map((s) => (s.id === id ? next : s)) : [...p, next]));
      scheduleSync();
    },
    [scheduleSync],
  );

  const value = useMemo<StoreValue>(
    () => ({
      ready,
      books,
      notes,
      bookmarks,
      sessions,
      prefs,
      syncStatus,
      lastSync,
      setPrefs,
      addBookFromFile,
      attachFile,
      updateBook,
      setStatus,
      removeBook,
      touchBook,
      saveProgress,
      addNote,
      updateNote,
      removeNote,
      addBookmark,
      removeBookmark,
      addSeconds,
      syncNow,
    }),
    [
      ready, books, notes, bookmarks, sessions, prefs, syncStatus, lastSync, setPrefs,
      addBookFromFile, attachFile, updateBook, setStatus, removeBook, touchBook, saveProgress,
      addNote, updateNote, removeNote, addBookmark, removeBookmark, addSeconds, syncNow,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error("StoreProvider missing");
  return v;
}
