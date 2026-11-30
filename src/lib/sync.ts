import { supabase } from "./supabase";
import type { StoreName } from "./db";
import type { Book, Bookmark, Note, ReadingSession } from "../types";

/**
 * مزامنة بسيطة بنمط "الأحدث يفوز":
 * كل جدول في Supabase يخزن (id, user_id, data jsonb, updated_at).
 * راجع supabase/schema.sql
 */
const TABLES: Record<StoreName, string> = {
  books: "kb_books",
  notes: "kb_notes",
  bookmarks: "kb_bookmarks",
  sessions: "kb_sessions",
};

interface Snapshot {
  books: Book[];
  notes: Note[];
  bookmarks: Bookmark[];
  sessions: ReadingSession[];
}

type Row = { id: string; data: Record<string, unknown>; updated_at: number };
type Item = { id: string; updatedAt: number };

const PENDING_KEY = "kb-pending-deletes";

interface PendingDelete {
  store: StoreName;
  id: string;
}

function readPending(): PendingDelete[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || "[]");
  } catch {
    return [];
  }
}

export function queueDelete(store: StoreName, id: string) {
  if (!supabase) return;
  const list = readPending();
  list.push({ store, id });
  localStorage.setItem(PENDING_KEY, JSON.stringify(list));
}

async function ensureUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  const res = await supabase.auth.signInAnonymously();
  if (res.error) throw res.error;
  return res.data.user?.id ?? null;
}

export interface SyncResult {
  pulled: Partial<Record<StoreName, unknown[]>>;
}

export async function runSync(local: Snapshot): Promise<SyncResult> {
  if (!supabase) return { pulled: {} };
  const userId = await ensureUser();
  if (!userId) throw new Error("no-user");

  // 1) تنفيذ الحذف المعلّق
  const pending = readPending();
  const remaining: PendingDelete[] = [];
  for (const p of pending) {
    const { error } = await supabase
      .from(TABLES[p.store])
      .delete()
      .eq("id", p.id)
      .eq("user_id", userId);
    if (error) remaining.push(p);
  }
  localStorage.setItem(PENDING_KEY, JSON.stringify(remaining));
  const deleted = new Set(remaining.map((p) => `${p.store}:${p.id}`));

  const pulled: SyncResult["pulled"] = {};

  for (const store of Object.keys(TABLES) as StoreName[]) {
    const table = TABLES[store];
    const { data, error } = await supabase
      .from(table)
      .select("id,data,updated_at")
      .eq("user_id", userId);
    if (error) throw error;
    const remote = new Map<string, Row>((data as Row[]).map((r) => [r.id, r]));
    const localItems = local[store] as unknown as Item[];
    const localMap = new Map(localItems.map((i) => [i.id, i]));

    // سحب الأحدث من السحابة
    const toApply: unknown[] = [];
    for (const r of remote.values()) {
      if (deleted.has(`${store}:${r.id}`)) continue;
      const l = localMap.get(r.id);
      if (!l || Number(r.updated_at) > l.updatedAt) toApply.push(r.data);
    }
    if (toApply.length) pulled[store] = toApply;

    // دفع الأحدث من الجهاز
    const toPush = localItems
      .filter((l) => {
        const r = remote.get(l.id);
        return !r || l.updatedAt > Number(r.updated_at);
      })
      .map((l) => {
        const copy: Record<string, unknown> = { ...(l as unknown as Record<string, unknown>) };
        if (store === "books") delete copy.cover;
        return {
          id: l.id,
          user_id: userId,
          data: copy,
          updated_at: l.updatedAt,
        };
      });
    if (toPush.length) {
      const { error: upErr } = await supabase
        .from(table)
        .upsert(toPush, { onConflict: "user_id,id" });
      if (upErr) throw upErr;
    }
  }
  return { pulled };
}
