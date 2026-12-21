/* ============================================================
   منجز — Service Worker
   ------------------------------------------------------------
   بيخزّن «قشرة التطبيق» (الصفحة والسكربتات والأيقونات) عشان
   التطبيق يفتح فورًا ويفتح كمان من غير إنترنت.
   نداءات الموديل والبحث بتروح للشبكة عادي — مفيش تخزين ليها.
   ============================================================ */

const VERSION = "munjiz-v2";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "store.js",
  "tools.js",
  "llm.js",
  "agent.js",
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

  // التنقل بين الشاشات: الشبكة الأول، ولو مفيش نت نرجّع الصفحة المخزّنة
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")))
    );
    return;
  }

  // الملفات: من الكاش الأول، وبعدها الشبكة
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
    })
  );
});
