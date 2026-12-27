/* ============================================================
   Aeon — المهام المجدولة (عميل العامل على السيرفر)
   ------------------------------------------------------------
   العامل: https://aeon-cron.balrbymhmd59.workers.dev/
   • التطبيق يبعت المهمة (وقت + طلب) مع توكن الحساب.
   • العامل ينفّذها في وقتها ويكتب النتيجة في حساب المستخدم،
     فالمحادثة تظهر حتى لو التطبيق كان مقفولًا.
   • لو العامل غير متاح: المهمة تفضل محفوظة على الجهاز، ونقول
     للمستخدم إن التشغيل على السيرفر يحتاج اتصالًا.
   ============================================================ */

(function () {
  const URL = "https://aeon-cron.balrbymhmd59.workers.dev/";
  const C = () => window.MunjizCloud;

  function ready() {
    const c = C();
    if (!c || !c.uid || !c.uid()) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    return true;
  }

  async function post(path, body, timeoutMs) {
    const c = C();
    let idToken = "";
    try { idToken = await c.idToken(); } catch (e) {}
    if (!idToken) return { ok: false, error: "no_token" };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 20000);
    try {
      const res = await fetch(URL.replace(/\/$/, "") + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ idToken: idToken }, body || {})),
        signal: ctrl.signal
      });
      const j = await res.json().catch(() => ({}));
      return Object.assign({ ok: res.ok }, j);
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    } finally {
      clearTimeout(timer);
    }
  }

  /** يحفظ/يحدّث المهمة على السيرفر */
  async function save(sched) {
    if (!ready() || !sched) return { ok: false, error: "offline" };
    let refreshToken = "";
    try { refreshToken = C().refreshToken ? C().refreshToken() : ""; } catch (e) {}
    return post("/sched", {
      refreshToken: refreshToken,
      schedule: {
        id: sched.id,
        title: sched.title,
        text: sched.text,
        hh: sched.hh,
        mm: sched.mm,
        days: sched.days || [],
        tz: sched.tz || "Africa/Cairo",
        enabled: sched.enabled !== false
      }
    });
  }

  async function remove(id) {
    if (!ready()) return { ok: false, error: "offline" };
    return post("/sched/delete", { id: id });
  }

  async function runNow(id) {
    if (!ready()) return { ok: false, error: "offline" };
    return post("/run-now", { id: id }, 60000);
  }

  async function list() {
    if (!ready()) return { ok: false, error: "offline" };
    return post("/list", {});
  }

  async function health() {
    try {
      const res = await fetch(URL, { cache: "no-store" });
      return await res.json();
    } catch (e) { return { ok: false }; }
  }

  /** ينشر محادثة كصفحة قراءة عامة، ويرجّع الرابط */
  async function share(chat) {
    if (!ready()) return { ok: false, error: "offline" };
    return post("/share", { chat: chat }, 25000);
  }

  /** يوقف المشاركة: الرابط يموت فورًا */
  async function unshare(token) {
    if (!ready()) return { ok: false, error: "offline" };
    return post("/share/delete", { token: token });
  }

  window.AeonCron = { save: save, remove: remove, runNow: runNow, list: list, health: health, ready: ready, share: share, unshare: unshare, url: URL };
})();
