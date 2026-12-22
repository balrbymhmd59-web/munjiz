/* ============================================================
   منجز — Service Worker
   ------------------------------------------------------------
   بيخزّن «قشرة التطبيق» (الصفحة والسكربتات والأيقونات) عشان
   التطبيق يفتح فورًا ويفتح كمان من غير إنترنت.
   نداءات الموديل والبحث بتروح للشبكة عادي — مفيش تخزين ليها.
   ============================================================ */

const VERSION = "munjiz-v16";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "store.js",
  "firebase.js",
  "tools.js",
  "llm.js",
  "agent.js",
  "artifacts.js",
  "app.js",
  "manifest.webmanifest",
  "icon.svg",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
  "favicon-32.png"
];

// تثبيت: نحمّل القشرة كلها
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

// تنشيط: نمسح النسخ القديمة
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // الموديل والبحث: شبكة فقط

  const refresh = (res) => {
    if (res && res.status === 200) {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  };

  // الصفحة: الشبكة الأول، ولو مفيش نت نرجّع المخزّن
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(refresh).catch(() =>
        caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html"))
      )
    );
    return;
  }

  // السكربتات والتنسيقات: الشبكة الأول برضه — التطبيق صغير وأي تحديث يظهر فورًا
  if (req.destination === "script" || req.destination === "style" || req.destination === "document") {
    event.respondWith(
      fetch(req).then(refresh).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // الصور والأيقونات: من الكاش الأول
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then(refresh).catch(() => hit))
  );
});
