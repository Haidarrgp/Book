/**
 * تسجيل Service Worker وإدارة تحديث الـ PWA.
 *
 * السلوك:
 *  - عند وجود نسخة جديدة: لا نبدّلها تحت أصابع المستخدم أثناء القراءة؛
 *    نعرض إشعارًا «تحديث متاح» ثم نبدّل عند الضغط.
 *  - فحص التحديث دوريًا وعند العودة للواجهة، مع كشف انقطاع الاتصال.
 *  - مسح الكاش اليدوي متاح من الإعدادات (بعد التحديث أو عند تعطّل شيء).
 */

export type PWAState = {
  supported: boolean;
  /** نسخة جديدة جاهزة للتفعيل */
  updateReady: boolean;
  /** التطبيق يعمل من ذاكرة التخزين المؤقت (لم يُحدَّث) */
  offlineReady: boolean;
  online: boolean;
  /** آخر فحص */
  checkedAt: number | null;
  version: string;
};

type Listener = (s: PWAState) => void;

const state: PWAState = {
  supported: typeof navigator !== "undefined" && "serviceWorker" in navigator,
  updateReady: false,
  offlineReady: false,
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  checkedAt: null,
  version: "",
};

const listeners = new Set<Listener>();
let registration: ServiceWorkerRegistration | null = null;

function emit(patch: Partial<PWAState> = {}) {
  Object.assign(state, patch);
  listeners.forEach((fn) => fn({ ...state }));
}

export function subscribePWA(fn: Listener) {
  listeners.add(fn);
  fn({ ...state });
  return () => listeners.delete(fn);
}

export function getPWAState() {
  return { ...state };
}

/** يفعّل النسخة الجديدة ويعيد تحميل الصفحة مرة واحدة */
export async function applyUpdate() {
  const reg = registration;
  const waiting = reg?.waiting;
  if (!waiting) {
    // لا نسخة منتظرة: تحديث قسري
    await clearCachesOnly();
    location.reload();
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    navigator.serviceWorker.addEventListener("controllerchange", finish, { once: true });
    waiting.postMessage({ type: "SKIP_WAITING" });
    setTimeout(finish, 2500);
  });
  location.reload();
}

/** امسح كل الكاش وأعد التسجيل (إصلاح أعطال التحديث) */
export async function clearCachesOnly() {
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  }
}

export async function hardReset() {
  try {
    await clearCachesOnly();
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map((r) => r.unregister()));
  } finally {
    location.reload();
  }
}

export async function checkForUpdate() {
  if (!registration) return false;
  try {
    await registration.update();
    emit({ checkedAt: Date.now() });
    return !!registration.installing || !!registration.waiting;
  } catch {
    return false;
  }
}

export function registerPWA() {
  if (!state.supported) return;
  if (!import.meta.env.PROD || !location.protocol.startsWith("http")) return;

  const boot = async () => {
    try {
      registration = await navigator.serviceWorker.register("./sw.js", { scope: "./" });

      const sync = () => {
        const installing = !!registration?.installing;
        const waiting = !!registration?.waiting;
        const active = !!registration?.active;
        emit({
          updateReady: waiting && !!navigator.serviceWorker.controller,
          offlineReady: active && !waiting && !installing,
        });
        void installing;
      };
      sync();
      registration.addEventListener("updatefound", () => {
        const sw = registration?.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) emit({ updateReady: true });
          if (sw.state === "activated") emit({ updateReady: false, offlineReady: true });
        });
      });

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        emit({ updateReady: false, offlineReady: true });
      });

      navigator.serviceWorker.addEventListener("message", (e) => {
        if (e.data?.type === "SW_VERSION") emit({ version: String(e.data.version || "") });
        if (e.data?.type === "SW_ACTIVATED") emit({ offlineReady: true });
      });

      // فحص عند العودة للواجهة (مرة كل 6 ساعات كحد أقصى)
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible") return;
        const last = state.checkedAt ?? 0;
        if (Date.now() - last > 6 * 60 * 60 * 1000) void checkForUpdate();
      });

      navigator.serviceWorker.ready.then((r) => {
        r.active?.postMessage({ type: "GET_VERSION" });
      });
    } catch {
      /* فشل التسجيل لا يمنع الاستخدام */
    }
  };

  const onOnline = () => emit({ online: true });
  const onOffline = () => emit({ online: false });
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);

  if (document.readyState === "complete") void boot();
  else window.addEventListener("load", () => void boot(), { once: true });
}
