import { useCallback, useEffect, useState } from "react";
import { BarChart3, BookOpen, Home as HomeIcon, NotebookPen, Brain } from "lucide-react";
import { LearningHub } from "./components/LearningHub";
import { StoreProvider, useStore } from "./lib/store";
import type { ReaderTarget } from "./types";
import { Home } from "./components/Home";
import { NotesVault } from "./components/NotesVault";
import { Activity } from "./components/Activity";
import { AddBookSheet, BookDetailSheet } from "./components/BookSheets";
import { Reader } from "./reader/Reader";
import { cn } from "./utils/cn";
import { Banner } from "./components/ui";
import { applyUpdate, checkForUpdate, subscribePWA, type PWAState } from "./lib/pwa";

type Tab = "home" | "notes" | "activity" | "learn";

const TABS: { id: Tab; label: string; icon: typeof HomeIcon }[] = [
  { id: "home", label: "الرئيسية", icon: HomeIcon },
  { id: "notes", label: "الملاحظات", icon: NotebookPen },
  { id: "activity", label: "نشاطي", icon: BarChart3 },
  { id: "learn", label: "المختبر", icon: Brain },
];

function Shell() {
  const { ready, notes } = useStore();
  const [tab, setTab] = useState<Tab>("home");
  const [reader, setReader] = useState<ReaderTarget | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [pwa, setPwa] = useState<PWAState | null>(null);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    const off = subscribePWA(setPwa);
    return () => {
      off();
    };
  }, []);
  useEffect(() => {
    if (!pwa?.online) setOfflineDismissed(false);
  }, [pwa?.online]);

  const doUpdate = async () => {
    setUpdating(true);
    await applyUpdate();
  };

  const openReader = useCallback((t: ReaderTarget) => {
    history.pushState({ reader: true }, "");
    setReader(t);
  }, []);

  // فحص هادئ للتحديثات عند العودة للرئيسية
  useEffect(() => {
    if (tab !== "home" || reader) return;
    void checkForUpdate();
  }, [tab, reader]);

  const closeReader = useCallback(() => {
    if (history.state?.reader) history.back();
    else setReader(null);
  }, []);

  useEffect(() => {
    const pop = () => setReader(null);
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);

  if (!ready) {
    return (
      <div className="grid h-full place-items-center">
        <div className="flex flex-col items-center gap-3 text-amber-400">
          <BookOpen size={40} className="animate-pulse" />
          <span className="text-sm text-ink-300">جارٍ تحميل مكتبتك…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative mx-auto h-full max-w-3xl">
      <main className="app-main h-full overflow-y-auto">
        {tab === "home" && (
          <Home onOpen={openReader} onDetail={(b) => setDetailId(b.id)} onAdd={() => setAddOpen(true)} />
        )}
        {tab === "notes" && <NotesVault onJump={openReader} />}
        {tab === "activity" && <Activity />}\n        {tab === "learn" && <LearningHub />}
      </main>

      <nav className="app-nav glass pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-ink-700/60">
        <div className="mx-auto flex max-w-3xl items-stretch justify-around px-3 pt-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "relative flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium transition",
                  active ? "text-amber-300" : "text-ink-500",
                )}
              >
                <span
                  className={cn(
                    "grid h-8 w-14 place-items-center rounded-full transition",
                    active && "bg-amber-400/15",
                  )}
                >
                  <Icon size={21} strokeWidth={active ? 2.4 : 1.9} />
                </span>
                {t.label}
                {t.id === "notes" && notes.length > 0 && (
                  <span className="absolute end-[28%] top-1 grid h-4 min-w-4 place-items-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-white">
                    {notes.length > 99 ? "٩٩+" : notes.length.toLocaleString("ar-EG")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <BookDetailSheet bookId={detailId} onClose={() => setDetailId(null)} onOpen={openReader} />
      <AddBookSheet open={addOpen} onClose={() => setAddOpen(false)} onAdded={(b) => setDetailId(b.id)} />

      {/* إشعار تحديث التطبيق — لا يقطع القراءة، ويُطبّق بقرار المستخدم */}
      {pwa?.updateReady && (
        <Banner
          message={updating ? "جارٍ تحديث التطبيق…" : "تحديث جديد جاهز — أعد التشغيل لتحصل عليه."}
          action={updating ? undefined : "تحديث الآن"}
          onAction={() => void doUpdate()}
          onDismiss={() => setUpdating(false)}
        />
      )}
      {pwa && !pwa.online && !offlineDismissed && (
        <Banner
          tone="rose"
          message="لا يوجد اتصال — القراءة والملاحظات تعمل، والمزامنة تتوقف مؤقتًا."
          onDismiss={() => setOfflineDismissed(true)}
        />
      )}

      {reader && <Reader key={reader.bookId + (reader.page ?? "") + (reader.location ?? "")} target={reader} onClose={closeReader} />}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
