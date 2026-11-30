import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Book, Bookmark, Note, ReadingSession } from "../types";

interface KBDB extends DBSchema {
  books: { key: string; value: Book };
  notes: { key: string; value: Note; indexes: { bookId: string } };
  bookmarks: { key: string; value: Bookmark; indexes: { bookId: string } };
  sessions: { key: string; value: ReadingSession };
  files: { key: string; value: Blob };
}

let dbPromise: Promise<IDBPDatabase<KBDB>> | null = null;

/** هل IndexedDB متاح؟ (المتصفح الخاص/بعض WebViews يحجب التخزين) */
export function hasStorage() {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

export function getDB() {
  if (!hasStorage()) return Promise.reject(new Error("التخزين المحلي غير متاح على هذا المتصفح."));
  if (!dbPromise) {
    dbPromise = openDB<KBDB>("knowledge-hub", 1, {
      upgrade(db) {
        db.createObjectStore("books", { keyPath: "id" });
        const n = db.createObjectStore("notes", { keyPath: "id" });
        n.createIndex("bookId", "bookId");
        const b = db.createObjectStore("bookmarks", { keyPath: "id" });
        b.createIndex("bookId", "bookId");
        db.createObjectStore("sessions", { keyPath: "id" });
        db.createObjectStore("files");
      },
    });
  }
  return dbPromise;
}

export type StoreName = "books" | "notes" | "bookmarks" | "sessions";

export async function loadAll() {
  const db = await getDB();
  const [books, notes, bookmarks, sessions] = await Promise.all([
    db.getAll("books"),
    db.getAll("notes"),
    db.getAll("bookmarks"),
    db.getAll("sessions"),
  ]);
  return { books, notes, bookmarks, sessions };
}

export async function putItem<T extends StoreName>(
  store: T,
  value: KBDB[T]["value"],
) {
  const db = await getDB();
  await db.put(store, value as never);
}

export async function deleteItem(store: StoreName, id: string) {
  const db = await getDB();
  await db.delete(store, id);
}

export async function saveFile(id: string, blob: Blob) {
  const db = await getDB();
  await db.put("files", blob, id);
}

export async function getFile(id: string) {
  const db = await getDB();
  return db.get("files", id);
}

export async function deleteFile(id: string) {
  const db = await getDB();
  await db.delete("files", id);
}
