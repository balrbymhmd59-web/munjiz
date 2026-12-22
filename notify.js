/* ============================================================
   Aeon — إشعار الرد لما التطبيق مقفول (notify.js)
   ------------------------------------------------------------
   إشعار Web Push حقيقي: بيوصل من السيرفر بعد ما التشغيل يخلص،
   حتى لو التطبيق مقفول خالص (متصفح/PWA مثبّت).
   • نص عام: «Aeon خلّص الرد» — مفيش أي كلام من السؤال أو الجواب.
   • اختياري بالكامل: مفيش اشتراك غير لما المستخدم يدوس بنفسه.
   • الـ APK (WebView) مش بيدعم Push — الدالة بترجّع unsupported.
   ============================================================ */

(function () {
  const VAPID = "BB3bpqsOECNvbtuCVD1p6FQLzzN2UkwJW-DUssrdqM-20BcPsVzvu3wfkq9Z-Ql0w8seiQ8ecjFH862OoK_gvn4";
  const S = () => window.MunjizStore;

  function supported() {
    return ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window);
  }

  function keyBytes(b64) {
    const pad = "=".repeat((4 - (b64.length % 4)) % 4);
    const s = (b64 + pad).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(s);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function enable() {
    if (!supported()) return "unsupported";
    let perm = Notification.permission;
    if (perm !== "granted") {
      try { perm = await Notification.requestPermission(); } catch (e) { perm = "denied"; }
    }
    if (perm !== "granted") return perm;
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) });
      }
      const ok = await window.MunjizCloud.savePush(JSON.stringify(sub.toJSON()));
      S().setSettings({ push: !!ok });
      return ok ? "on" : "save_failed";
    } catch (e) {
      return "failed";
    }
  }

  async function disable() {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { try { await sub.unsubscribe(); } catch (e) {} }
      await window.MunjizCloud.savePush("");
      S().setSettings({ push: false });
      return "off";
    } catch (e) { return "failed"; }
  }

  function on() {
    const s = (S() && S().settings()) || {};
    return !!s.push && supported();
  }

  window.AeonNotify = { supported: supported, enable: enable, disable: disable, on: on };
})();
