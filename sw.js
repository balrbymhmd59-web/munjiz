/* ============================================================
   Aeon — Service Worker
   ------------------------------------------------------------
   بيخزّن «قشرة التطبيق» (الصفحة والسكربتات والأيقونات) عشان
   التطبيق يفتح فورًا ويفتح كمان من غير إنترنت.
   نداءات الموديل والبحث بتروح للشبكة عادي — مفيش تخزين ليها.
   ============================================================ */

const VERSION = "aeon-v72";
const SHELL = [
  "./",
  "index.html",
  "fonts.css",
  "styles.css",
  "store.js",
  "guest.js",
  "firebase.js",
  "tools.js",
  "llm.js",
  "agent.js",
  "bg.js",
  "connectors.js",
  "srv.js",
  "notify.js",
  "cron.js",
  "artifacts.js",
  "app.js",
  "skills.js",
  "skills.css",
  "manifest.webmanifest",
  "icon.svg",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
  "favicon-32.png",
  "fonts/ibm-plex-sans-arabic-arabic-400.woff2",
  "fonts/ibm-plex-sans-arabic-arabic-500.woff2",
  "fonts/ibm-plex-sans-arabic-arabic-600.woff2",
  "fonts/ibm-plex-sans-arabic-latin-400.woff2",
  "fonts/ibm-plex-sans-arabic-latin-500.woff2",
  "fonts/ibm-plex-sans-arabic-latin-600.woff2",
  "fonts/ibm-plex-sans-arabic-latin-ext-400.woff2",
  "fonts/ibm-plex-sans-arabic-latin-ext-500.woff2",
  "fonts/ibm-plex-sans-arabic-latin-ext-600.woff2"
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
  // ملف النسخة: شبكة فقط، بلا كاش — عشان التحديث التلقائي يشتغل
  if (url.pathname.indexOf("version.json") > -1) return;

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

/* ============================================================
   الإشعارات: ضغط الإشعار يفتح المحادثة بتاعته
   ============================================================ */

/* ============================================================
   إشعار الرد من السيرفر (Web Push) — نص عام بدون أي محتوى المحادثة
   ============================================================ */

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = {}; }
  const title = d.title || "Aeon";
  const body = d.body || "اكتمل رد Aeon";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: "icon-192.png",
      badge: "favicon-32.png",
      tag: "aeon-done",
      data: d.data || {}
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  const data = (event.notification && event.notification.data) || {};
  const target = data.url || "./";
  try { event.notification.close(); } catch (e) {}
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if ("focus" in c) {
          try { c.postMessage({ type: "aeon-open", runId: data.runId || "", chatId: data.chatId || "" }); } catch (e) {}
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return null;
    })
  );
});
