/* ============================================================
   Aeon — الربط بتطبيقات خارجية (Connectors)
   ------------------------------------------------------------
   الفكرة مثل روابط Claude: المستخدم يدخل مرة واحدة على حسابه،
   وبعدها يستطيع Aeon أن يقرأ من التطبيق وينفّذ فيه داخل المحادثة.

   • لا يوجد أي سر هنا: هذا الملف يعرف عناوين فقط.
   • تبادل الكود مع مزوّد الخدمة، وتجديد الرموز، وحفظها مشفّرة،
     كل ذلك في دالة السيرفر (netlify/functions/connector.js).
   • المتصفح لا يرى أي رمز دائم: يرسل توكن حساب Firebase فقط،
     والسيرفر يعرف صاحب الحساب من التوكن.
   ============================================================ */

(function () {
  const PROXY = "https://aeon-server.netlify.app/.netlify/functions/connector";

  /* ---------- قائمة التطبيقات المعروضة في شاشة الربط ---------- */

  const PROVIDERS = [
    {
      id: "google",
      name: "Google",
      sub: "درايف، جيميل، كالندر",
      what: "يقرأ ملفات درايف ومستنداته، ورسائل جيميل، ومواعيد الكالندر، ويستطيع إنشاء موعد جديد.",
      color: "#4285F4"
    },
    {
      id: "github",
      name: "GitHub",
      sub: "المستودعات والملفات",
      what: "يقرأ مستودعاتك وملفاتها داخل المحادثة.",
      color: "#24292f",
      mark: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.73.5.5 5.73.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.55v-2.1c-3.2.7-3.88-1.4-3.88-1.4-.53-1.35-1.3-1.7-1.3-1.7-1.06-.72.08-.7.08-.7 1.17.08 1.79 1.2 1.79 1.2 1.04 1.78 2.73 1.27 3.4.97.1-.75.4-1.27.73-1.56-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.18-1.49 3.14-1.18 3.14-1.18.63 1.59.23 2.76.12 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.4-5.26 5.69.41.36.78 1.06.78 2.14v3.17c0 .3.2.66.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5z"/></svg>',
      soon: true
    }
  ];

  let status = {};        // id → { provider, status, account, at }
  let ready = {};         // id → هل الإعداد موجود على السيرفر
  let loadedAt = 0;
  let loading = null;
  const listeners = [];

  /* ---------- عنوان العودة (لازم يكون مسجّلًا عند المزوّد) ---------- */

  function redirectUri() {
    try {
      const u = new URL("oauth.html", location.href);
      u.hash = "";
      u.search = "";
      return u.href;
    } catch (e) {
      return location.origin + "/munjiz/oauth.html";
    }
  }

  /* ---------- النداء إلى السيرفر ---------- */

  async function token() {
    try {
      if (window.MunjizCloud && window.MunjizCloud.idToken) return await window.MunjizCloud.idToken();
    } catch (e) {}
    return "";
  }

  async function post(body, timeoutMs) {
    const t = await token();
    if (!t) {
      const e = new Error("no_auth");
      e.code = "no_auth";
      throw e;
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = setTimeout(() => { try { if (ctrl) ctrl.abort(); } catch (e) {} }, timeoutMs || 25000);
    try {
      const res = await fetch(PROXY, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ idToken: t }, body)),
        signal: ctrl ? ctrl.signal : undefined
      });
      const data = await res.json().catch(() => null);
      if (!data) {
        const e = new Error("bad_response");
        e.code = "bad_response";
        throw e;
      }
      if (!res.ok) {
        const e = new Error(data.error || "http_" + res.status);
        e.code = data.error || "http_" + res.status;
        e.message_ar = data.message || "";
        throw e;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- الحالة ---------- */

  function notify() {
    listeners.forEach((f) => { try { f(status); } catch (e) {} });
  }

  function onChange(fn) { listeners.push(fn); try { fn(status); } catch (e) {} }

  async function load(force) {
    if (!force && Date.now() - loadedAt < 30000) return status;
    if (loading) return loading;
    loading = (async () => {
      try {
        const j = await post({ action: "status" }, 15000);
        const next = {};
        (j.connectors || []).forEach((c) => { if (c && c.provider) next[c.provider] = c; });
        status = next;
        ready = {};
        (j.providers || []).forEach((p) => { if (p && p.id) ready[p.id] = !!p.configured; });
        loadedAt = Date.now();
        notify();
        syncTools();
      } catch (e) {
        /* بلا شبكة أو بلا حساب: نعرض آخر حالة معروفة */
      } finally {
        loading = null;
      }
      return status;
    })();
    return loading;
  }

  function isConnected(id) { return !!(status[id] && status[id].status === "connected"); }
  function connectedIds() { return Object.keys(status).filter((k) => isConnected(k)); }

  /* أدوات المحادثة تظهر للموديل بعد الربط فقط */
  function syncTools() {
    try {
      if (window.MunjizTools && window.MunjizTools.setConnected) window.MunjizTools.setConnected(connectedIds());
    } catch (e) {}
  }
  function isReady(id) { return ready[id] !== false; }
  function info(id) { return status[id] || null; }

  /* ---------- الربط والفصل ---------- */

  async function connect(id) {
    const j = await post({ action: "start", provider: id, redirect: redirectUri() });
    if (!j || !j.url) {
      const e = new Error(j && j.error ? j.error : "no_url");
      e.code = e.message;
      e.message_ar = (j && j.message) || "";
      throw e;
    }
    try {
      sessionStorage.setItem("aeon_conn_pending", JSON.stringify({ provider: id, state: j.state, at: Date.now() }));
    } catch (e) {}
    location.href = j.url;
    return j;
  }

  async function disconnect(id) {
    await post({ action: "disconnect", provider: id });
    delete status[id];
    loadedAt = 0;
    notify();
    syncTools();
    await load(true);
    return true;
  }

  /* ---------- نتيجة العودة من المزوّد (تكتبها صفحة oauth) ---------- */

  function takeResult() {
    let raw = "";
    try { raw = sessionStorage.getItem("aeon_conn_result") || ""; } catch (e) {}
    if (!raw) return null;
    try { sessionStorage.removeItem("aeon_conn_result"); } catch (e) {}
    try { sessionStorage.removeItem("aeon_conn_pending"); } catch (e) {}
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function label(id) {
    const p = PROVIDERS.filter((x) => x.id === id)[0];
    return p ? p.name : id;
  }

  window.AeonConn = {
    proxy: PROXY,
    providers: PROVIDERS,
    redirectUri: redirectUri,
    load: load,
    onChange: onChange,
    status: () => status,
    info: info,
    isConnected: isConnected,
    isReady: isReady,
    connectedIds: connectedIds,
    connect: connect,
    disconnect: disconnect,
    takeResult: takeResult,
    label: label
  };
})();
