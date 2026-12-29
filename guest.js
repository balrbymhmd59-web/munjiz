/* ============================================================
   Aeon — باب الضيف (guest.js)
   ------------------------------------------------------------
   • رابط واحد يُستخدم مرة واحدة. بداخل الرابط بريد وكلمة سر
     لحساب ضيف مخفي: أول من يفتحه يدخل به، ثم تُغيَّر كلمة السر
     في اللحظة نفسها، فيصير الرابط ميتًا لكل من بعده.
   • الضيف لا يكتب إيميلًا ولا كلمة سر ولا أي شيء: يفتح الرابط
     فيدخل على المحادثة مباشرة.
   • جلسة قصيرة (٢٤ ساعة) وحد يومي (٢٠ رسالة). العدّاد محفوظ في
     مستند الضيف على Firestore أيضًا، فلا يُصفَّر بمسح المتصفح.
   • التسجيل يحتفظ بالمحادثة: بيانات الضيف تنتقل إلى الحساب
     الجديد عند أول تسجيل (انظر store.signIn).
   ============================================================ */

(function () {
  const API = "https://identitytoolkit.googleapis.com/v1/accounts:";
  const FS = "https://firestore.googleapis.com/v1/projects/munjiz-cfdc5/databases/(default)/documents/users/";
  const KEY = "AIzaSyAQZv64VtGUb2_xTAHeaWdMrSdNrK9L2rw";
  const LS = "munjiz.guest.v1";          // uid, at, day, count
  const UIDKEY = "munjiz.guest.uid";     // علامة الجهاز: ده حساب ضيف
  const CAP = 20;                        // رسالة في اليوم للضيف
  const HOURS = 24;                      // طول جلسة الضيف

  let claiming = false;
  let dead = false;
  let initDone = false;

  /* ---------------- أدوات صغيرة ---------------- */

  function load() {
    try { return JSON.parse(localStorage.getItem(LS) || "null") || {}; } catch (e) { return {}; }
  }
  function save(st) {
    try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {}
  }
  function ar(n) {
    return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }
  function today() {
    const d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }
  function rnd(n) {
    const abc = "abcdefghijkmnpqrstuvwxyz23456789";
    let out = "";
    try {
      const buf = new Uint8Array(n);
      crypto.getRandomValues(buf);
      for (let i = 0; i < n; i++) out += abc[buf[i] % abc.length];
    } catch (e) {
      for (let i = 0; i < n; i++) out += abc[Math.floor(Math.random() * abc.length)];
    }
    return out;
  }
  function b64u(s) {
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64u(s) {
    try { return atob(String(s).replace(/-/g, "+").replace(/_/g, "/")); } catch (e) { return ""; }
  }
  function tokenFor(email, pass) {
    return b64u(JSON.stringify({ e: email, p: pass }));
  }
  function parseToken(t) {
    const raw = unb64u(t);
    if (!raw) return null;
    try {
      const o = JSON.parse(raw);
      if (o && o.e && o.p) return o;
    } catch (e) {}
    return null;
  }
  const cloud = () => window.MunjizCloud;
  const view = () => document.getElementById("view");

  /* ---------------- الحالة ---------------- */

  function isGuest() {
    const st = load();
    const C = cloud();
    return !!(st.uid && C && C.uid && C.uid() === st.uid);
  }
  function expired() {
    const st = load();
    return !!(st.uid && Date.now() - Number(st.at || 0) > HOURS * 3600 * 1000);
  }
  function left() {
    const st = load();
    if (st.day !== today()) return CAP;
    return Math.max(0, CAP - Number(st.count || 0));
  }
  function info() {
    return {
      left: ar(left()),
      cap: ar(CAP),
      hours: ar(HOURS),
      used: ar(CAP - left()),
      expired: expired(),
      guest: isGuest()
    };
  }
  /** الحالة اللي بتمنع التطبيق من الفتح: جارٍ الفتح، رابط مستعمل، جلسة منتهية */
  function blocking() {
    if (claiming) return "claiming";
    if (dead) return "dead";
    if (isGuest() && expired() && !/^#\/account/.test(location.hash || "")) return "ended";
    return "";
  }

  /* ---------------- المطالبة بالرابط ---------------- */

  async function claim(token) {
    const C = cloud();
    const t = parseToken(token);
    if (!C || !t) return false;
    let p = null;
    try { p = await C.emailSignIn(t.e, t.p); } catch (e) { return false; }
    if (!p || !p.uid) return false;

    // بنحفظ كلمة السر الحالية مع الحالة، عشان نقدر نرجّع الجلسة بعد تحديث الصفحة
    const st = { uid: p.uid, at: Date.now(), day: today(), count: 0, em: t.e, pw: t.p };
    save(st);
    try { localStorage.setItem(UIDKEY, p.uid); } catch (e) {}

    // إغلاق الباب: كلمة السر تتغيّر في اللحظة نفسها، فالرابط ما ينفعش لحد تاني
    const fresh = "x" + rnd(30);
    try {
      const idToken = await C.idToken(true);
      if (idToken) {
        const res = await fetch(API + "update?key=" + KEY, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: idToken, password: fresh })
        });
        if (res && res.ok) {
          st.pw = fresh;
          save(st);
          // تغيير كلمة السر بيُلغي جلسة الجهاز نفسه، فبندخل تاني بالجديدة
          // حتى تفضل جلسة الضيف شغالة بعد أي تحديث للصفحة
          try { await C.emailSignIn(t.e, fresh); } catch (e) {}
        }
      }
    } catch (e) {}
    return true;
  }

  /* ---------------- صناعة رابط جديد (للمؤسس) ---------------- */

  async function mint() {
    const email = "g" + rnd(12) + "@guest.aeon.app";
    const pass = rnd(28);
    const res = await fetch(API + "signUp?key=" + KEY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: pass, returnSecureToken: true })
    });
    const j = await res.json().catch(function () { return null; });
    if (!res.ok || !j || !j.localId) {
      throw new Error((j && j.error && j.error.message) || "mint_failed");
    }
    return location.origin + location.pathname + "#/g/" + tokenFor(email, pass);
  }

  function mintSheet() {
    const app = window.MunjizApp || {};
    if (!app.openSheet) return;
    const html =
      '<p class="acc-p">الرابط يفتح جلسة ضيف بلا حساب، ويعمل <b>مرة واحدة فقط</b>: ' +
      "أول من يفتحه يدخل، وبعده يصير الرابط منتهيًا. أنشئ رابطًا جديدًا لكل شخص.</p>" +
      '<div id="guest-mint-out" class="acc-note" style="margin-top:8px"><span>جارٍ إنشاء الرابط…</span></div>';
    app.openSheet("رابط ضيف", html);
    mint().then(function (url) {
      const out = document.getElementById("guest-mint-out");
      if (!out) return;
      out.innerHTML = '<div style="word-break:break-all;font-family:var(--mono);font-size:12px;line-height:1.9">' +
        url.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</div>";
      const b = document.createElement("button");
      b.className = "btn-wide";
      b.style.marginTop = "10px";
      b.textContent = "انسخ الرابط";
      b.addEventListener("click", function () {
        if (app.copy) app.copy(url);
        if (app.toast) app.toast("نُسخ الرابط");
      });
      out.parentNode.insertBefore(b, out.nextSibling);
    }).catch(function (e) {
      const out = document.getElementById("guest-mint-out");
      if (out) out.innerHTML = "<span>تعذّر إنشاء الرابط الآن. جرّب بعد قليل.</span>";
    });
  }

  /* ---------------- الحد اليومي ---------------- */

  function allow() {
    if (!isGuest()) return true;
    const st = load();
    const day = today();
    if (st.day !== day) { st.day = day; st.count = 0; save(st); }
    if (Number(st.count || 0) >= CAP) {
      const app = window.MunjizApp || {};
      if (app.toast) app.toast("انتهى حدّ اليوم في جلسة الضيف. أنشئ حسابًا لتكمل.");
      setTimeout(function () { location.hash = "#/account"; }, 700);
      return false;
    }
    st.count = Number(st.count || 0) + 1;
    save(st);
    pushQuota(st);
    bar();
    return true;
  }

  async function pushQuota(st) {
    try {
      const C = cloud();
      if (!C || !C.idToken) return;
      const tok = await C.idToken();
      if (!tok) return;
      await fetch(FS + st.uid + "/profile/guest?key=" + KEY, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
        body: JSON.stringify({
          fields: {
            day: { stringValue: st.day },
            count: { integerValue: String(st.count) },
            at: { integerValue: String(st.at || Date.now()) }
          }
        })
      });
    } catch (e) {}
  }

  async function pullQuota() {
    try {
      const st = load();
      const C = cloud();
      if (!st.uid || !C || !C.idToken) return;
      const tok = await C.idToken();
      if (!tok) return;
      const res = await fetch(FS + st.uid + "/profile/guest?key=" + KEY, {
        headers: { Authorization: "Bearer " + tok }
      });
      if (!res.ok) return;
      const j = await res.json();
      const f = (j && j.fields) || {};
      const day = f.day && f.day.stringValue;
      const count = Number((f.count && f.count.integerValue) || 0);
      if (day === today() && count > Number(load().count || 0)) {
        const s2 = load();
        s2.count = count;
        save(s2);
        bar();
      }
    } catch (e) {}
  }

  /* ---------------- الشريط ---------------- */

  function bar() {
    const el = document.getElementById("guest-bar");
    if (!el) return;
    if (!isGuest()) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    el.innerHTML =
      "<span>جلسة ضيف · متبقٍ <b>" + ar(left()) + "</b> من " + ar(CAP) + " رسالة اليوم</span>" +
      '<a href="#/account">احتفظ بمحادثتك</a>';
  }

  /* ---------------- شاشات ---------------- */

  function gateHTML(title, sub, body, foot) {
    return '<section class="gate">' +
      '<div class="gate-brand">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17.5h9.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-1A4 4 0 0 0 7 17.5z"/></svg>' +
      "</div>" +
      '<h1 class="gate-name">' + title + "</h1>" +
      '<p class="gate-sub">' + sub + "</p>" +
      body +
      (foot ? '<p class="gate-foot">' + foot + "</p>" : "") +
      "</section>";
  }

  function renderBlock() {
    const v = view();
    if (!v) return;
    const tb = document.getElementById("topbar");
    if (tb) tb.innerHTML = "";
    const comp = document.getElementById("composer");
    if (comp) comp.hidden = true;
    const k = blocking();

    if (k === "claiming") {
      v.innerHTML = gateHTML("جارٍ فتح جلسة الضيف…", "لحظة واحدة، نفتح لك إيون.", "", "");
      return;
    }

    if (k === "dead") {
      const st = load();
      const C = cloud();
      const same = !!(st.uid && C && C.uid && C.uid() === st.uid);
      v.innerHTML = gateHTML(
        "هذا الرابط انتهى",
        "روابط الضيف تُستخدم مرة واحدة فقط. أول من فتح هذا الرابط استخدمه، ولم يبقَ صالحًا لغيره.",
        '<div class="acc-card">' +
          (same
            ? '<button class="btn-wide" id="guest-continue">تابِع جلستك في هذا المتصفح</button>'
            : "") +
          '<button class="btn-' + (same ? "check" : "wide") + '" id="guest-dead-go"' +
            (same ? ' style="margin-top:10px"' : "") + ">الدخول إلى إيون بحساب</button>" +
        "</div>",
        "إذا أرسل لك الرابط شخص، اطلب منه رابطًا جديدًا."
      );
      const cont = document.getElementById("guest-continue");
      if (cont) cont.addEventListener("click", function () {
        dead = false;
        try { history.replaceState(null, "", "#/new"); } catch (e) {}
        route();
      });
      const go = document.getElementById("guest-dead-go");
      if (go) go.addEventListener("click", function () {
        dead = false;
        try { history.replaceState(null, "", "#/account"); } catch (e) {}
        route();
      });
      return;
    }

    if (k === "ended") {
      v.innerHTML = gateHTML(
        "انتهت جلسة الضيف",
        "جلسة الضيف " + ar(HOURS) + " ساعة. أنشئ حسابًا، وتنتقل محادثاتك كما هي إلى حسابك، وتكمل بلا حد يومي.",
        '<div class="acc-card"><button class="btn-wide" id="guest-ended-go">أنشئ حسابًا واحتفظ بالمحادثة</button></div>',
        ""
      );
      const b = document.getElementById("guest-ended-go");
      if (b) b.addEventListener("click", function () {
        try { history.replaceState(null, "", "#/account"); } catch (e) {}
        route();
      });
    }
  }

  function route() {
    if (window.MunjizApp && window.MunjizApp.route) window.MunjizApp.route();
    else window.dispatchEvent(new Event("hashchange"));
  }

  /* ---------------- الإقلاع ---------------- */

  async function init() {
    if (initDone) return;
    initDone = true;
    const C = cloud();
    if (!C) return;
    const m = (location.hash || "").match(/^#\/g\/([A-Za-z0-9_-]+)/);
    const token = m ? m[1] : "";

    if (!token) {
      // رجوع عادي: لو الجهاز عليه جلسة ضيف، نكمّل بيها
      if (isGuest()) { on(); return; }
      const st = load();
      if (st.uid && st.pw) {
        // الجلسة مش موجودة في Firebase (تحديث صفحة مثلًا): نرجّعها بكلمة السر المحفوظة
        try { await C.emailSignIn(st.em || "", st.pw); } catch (e) {}
        if (isGuest()) on();
      }
      return;
    }

    // الرابط موجود: نقفل الشاشة فورًا (قبل أي انتظار) حتى لا ترسم بوابة
    // الدخول وتكتب #/account في العنوان فيضيع الرابط
    claiming = true;
    route();

    // لازم نعرف الأول مين داخل، قبل ما نستهلك الرابط
    let p = null;
    try { p = await C.whenAuth(); } catch (e) { p = null; }

    if (p && p.uid && p.uid !== load().uid) {
      // داخل بحساب حقيقي: الرابط ما يتحرقش، ونروح للرئيسية
      claiming = false;
      try { history.replaceState(null, "", "#/new"); } catch (e) {}
      route();
      return;
    }
    if (p && p.uid && p.uid === load().uid) {
      // نفس الضيف فتح رابطه تاني: الرابط خلص، نقولها له بوضوح
      claiming = false;
      dead = true;
      try { history.replaceState(null, "", "#/g/used"); } catch (e) {}
      route();
      return;
    }

    let ok = false;
    try { ok = await claim(token); } catch (e) { ok = false; }
    claiming = false;

    if (!ok) {
      dead = true;
      try { history.replaceState(null, "", "#/g/used"); } catch (e) {}
      route();
      return;
    }
    try { history.replaceState(null, "", "#/new"); } catch (e) {}
    on();
    route();
  }

  /** بعد أي دخول: نثبّت وضع الضيف أو نشيل الشريط */
  function afterAuth(p) {
    const st = load();
    if (p && st.uid && p.uid === st.uid) on();
    else bar();
  }

  function on() {
    try {
      const S = window.MunjizStore;
      if (S && S.setSettings) {
        // الضيف ما يشغّلش التشغيل في الخلفية على سيرفر المالك
        if (S.settings().server !== false) S.setSettings({ server: false });
      }
    } catch (e) {}
    bar();
    pullQuota();
  }

  window.AeonGuest = {
    init: init,
    afterAuth: afterAuth,
    isGuest: isGuest,
    expired: expired,
    blocking: blocking,
    renderBlock: renderBlock,
    allow: allow,
    bar: bar,
    info: info,
    mint: mint,
    mintSheet: mintSheet,
    cap: CAP,
    hours: HOURS
  };
})();
