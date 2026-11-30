/* Service Worker — يعمل دون اتصال مع تحديث آمن للنسخ
 *
 * الاستراتيجيات:
 *  - الصفحة (التطبيق كاملًا في HTML واحد): نعرض النسخة المخزنة فورًا ثم نحدّثها
 *    في الخلفية (stale-while-revalidate) — إقلاع سريع بلا انتظار تحميل 3MB.
 *  - الأصول الثابتة (خطوط/أيقونات/أجزاء مقسّمة): cache-first مع تحديث خلفي.
 *  - طلبات API: شبكة فقط، لا تُخزَّن أبدًا (ردود المساعد قد تكون خاصة).
 *  - تفعيل النسخة الجديدة يتم بطلب من الصفحة عبر SKIP_WAITING بعد إشعار المستخدم،
 *    حتى لا يختلط إصدار قديم من الصفحة بإصدار جديد من الأصول.
 */

// تُستبدل أثناء البناء ببصمة النسخة (انظر vite.config.ts)
const VERSION = "__SW_VERSION__";
const PRECACHE = `reader-precache-${VERSION}`;
const RUNTIME = `reader-runtime-${VERSION}`;
const KEEP = /^reader-(precache|runtime)-/;

const SHELL = ["./", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(PRECACHE);
      const runtime = await caches.open(RUNTIME);
      // cache: "reload" يتجاوز كاش HTTP حتى لا نثبّت نسخة قديمة
      await Promise.all(
        SHELL.map(async (url) => {
          try {
            const res = await fetch(new Request(url, { cache: "reload" }));
            if (!res.ok) return;
            await cache.put(url, res.clone());
            // الصفحة نفسها نحفظها بمفتاح "./" ليعمل الإقلاع دون اتصال مباشرة بعد التثبيت
            if (url === "./") await runtime.put("./", res.clone());
          } catch {
            /* الأصل غير متاح الآن */
          }
        }),
      );
      // لا نستدعي skipWaiting تلقائيًا: ننتظر قرار الصفحة (إشعار التحديث)
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => KEEP.test(k) && k !== PRECACHE && k !== RUNTIME).map((k) => caches.delete(k)));
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: "window" });
      clients.forEach((c) => c.postMessage({ type: "SW_ACTIVATED", version: VERSION }));
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (data.type === "GET_VERSION") {
    const reply = { type: "SW_VERSION", version: VERSION };
    if (event.ports && event.ports[0]) event.ports[0].postMessage(reply);
    else event.source?.postMessage(reply);
  }
});

/** هل الطلب داخلي وقابل للتخزين؟ */
function cacheable(url) {
  return url.origin === self.location.origin && !url.pathname.startsWith("/api/") && !url.pathname.includes("/functions/v1/");
}

/** أصل ثابت لا يتغيّر (خطوط/صور/أجزاء مُبصومة) */
function isStatic(url) {
  return /\.(?:woff2?|ttf|otf|png|jpe?g|webp|avif|svg|ico|css|js|mjs|map)$/i.test(url.pathname);
}

async function putSafe(cacheName, request, response) {
  if (!response || !response.ok || response.type === "opaque") return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch {
    /* تجاوز الحصة أو التخزين غير متاح */
  }
}

/** صفحة: من الكاش فورًا + تحديث بالخلفية، وعند تعذّر الشبكة نعتمد الكاش */
async function handleNavigation(request) {
  const cache = await caches.open(RUNTIME);
  const pre = await caches.open(PRECACHE);
  const cached = (await cache.match(request)) || (await cache.match("./")) || (await pre.match("./"));
  const network = fetch(new Request(request, { cache: "no-cache" }))
    .then(async (res) => {
      if (res && res.ok) await putSafe(RUNTIME, "./", res);
      return res;
    })
    .catch(() => null);

  if (cached) {
    // تحديث صامت لاستخدامه في الإقلاع التالي
    network.catch(() => {});
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  return (await caches.match("./")) || Response.error();
}

async function handleStatic(request) {
  const cache = await caches.open(PRECACHE);
  const cached = await cache.match(request);
  if (cached) {
    fetch(request)
      .then((res) => putSafe(PRECACHE, request, res))
      .catch(() => {});
    return cached;
  }
  const runtime = await caches.open(RUNTIME);
  const inRuntime = await runtime.match(request);
  try {
    const res = await fetch(request);
    await putSafe(PRECACHE, request, res);
    return res;
  } catch {
    if (inRuntime) return inRuntime;
    return cached || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!cacheable(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (isStatic(url)) {
    event.respondWith(handleStatic(request));
  }
});
