/* ============================================================
   Aeon — الحساب والمزامنة (Firebase)
   ------------------------------------------------------------
   • الدخول بحساب جوجل عبر Firebase Auth.
   • المزامنة عبر Firestore: محادثات، رسائل، ذاكرة، مقتطفات،
     مشاريع، ومعاينات — تحت مستند المستخدم وحده.
   • الكاش المحلي (localStorage) يفضل هو مصدر العرض، فالتطبيق
     يشتغل بلا إنترنت ويكتب في السحابة لما يرجع الاتصال.
   • مفتاح النموذج لا يُزامَن أبدًا: يفضل على الجهاز وحده.

   قواعد Firestore المطلوبة (تُنشر في الكونسول):
     match /users/{uid}/{document=**} {
       allow read, write: if request.auth != null && request.auth.uid == uid;
     }
   ============================================================ */

(function () {
  const CONFIG = {
    apiKey: "AIzaSyAQZv64VtGUb2_xTAHeaWdMrSdNrK9L2rw",
    authDomain: "munjiz-cfdc5.firebaseapp.com",
    projectId: "munjiz-cfdc5",
    storageBucket: "munjiz-cfdc5.firebasestorage.app",
    messagingSenderId: "292349292378",
    appId: "1:292349292378:web:7cc4ba45f0471338040d63"
  };
  const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  const COLLS = ["chats", "runs", "memory", "snippets", "projects", "artifacts", "projs", "scheds"];

  /* المؤسس: الإيميل هنا هو مفتاح الدور نفسه، مش خانة في قاعدة بيانات
     ممكن حد يعدّلها. أي حساب بالإيميل ده بيبقى مؤسسًا بمجرد ما يدخل. */
  const FOUNDERS = ["balrbymhmd59@gmail.com"];
  function roleOf(u) {
    const email = String((u && u.email) || "").toLowerCase().trim();
    return FOUNDERS.indexOf(email) >= 0 ? "founder" : "member";
  }

  let loading = null, app = null, auth = null, db = null;
  let currentUser = null;
  let authResolved = false;      // اتأكدنا من الجلسة (حساب أو مفيش)
  const firstCbs = [];           // مستنيين أول تأكيد للجلسة
  let store = null;
  let uid = null;
  let unsubs = [];
  let dirty = new Map();
  let timer = null;
  let connectCheck = null;
  let status = "local";   // local | connecting | syncing | synced | error | off
  let statusNote = "";
  const statusCbs = [];
  const authCbs = [];

  /* ---------------- الحالة ---------------- */

  function setStatus(s, note) {
    status = s;
    statusNote = note || "";
    statusCbs.forEach((f) => { try { f(status, statusNote); } catch (e) {} });
  }

  function onStatus(fn) {
    statusCbs.push(fn);
    try { fn(status, statusNote); } catch (e) {}
  }

  function statusInfo() { return { status: status, note: statusNote }; }

  function profileOf(u) {
    if (!u) return null;
    return {
      uid: u.uid,
      name: u.displayName || (u.email || "").split("@")[0] || "حساب جوجل",
      email: u.email || "",
      picture: u.photoURL || "",
      role: roleOf(u)
    };
  }

  function onAuth(fn) {
    authCbs.push(fn);
    // لو الجلسة كانت اتحلّت قبل ما الشاشة تسجّل، لازم نبلّغها فورًا؛
    // من غير كده التطبيق يفضل على «جارٍ الفتح…» للأبد.
    if (authResolved) {
      const p = profileOf(currentUser);
      try { fn(p); } catch (e) {}
    }
  }
  function emitAuth(user) {
    const p = profileOf(user);
    authCbs.forEach((f) => { try { f(p); } catch (e) {} });
  }

  /* ---------------- تحميل SDK ---------------- */

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("sdk_load_failed"));
      document.head.appendChild(s);
    });
  }

  async function ready() {
    if (auth) return true;
    if (loading) return loading;
    loading = (async () => {
      try {
      if (!window.firebase) {
        await loadScript(SDK + "firebase-app-compat.js");
        await loadScript(SDK + "firebase-auth-compat.js");
        await loadScript(SDK + "firebase-firestore-compat.js");
      }
      app = window.firebase.apps && window.firebase.apps.length
        ? window.firebase.app()
        : window.firebase.initializeApp(CONFIG);
      auth = window.firebase.auth();
      db = window.firebase.firestore();
      try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) {}
      try { await auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL); } catch (e) {}

      auth.onAuthStateChanged((u) => {
        currentUser = u || null;
        const p = profileOf(u);
        if (p) {
          if (store) store.signIn(p);
          startSync(p.uid);
        } else {
          stopSync();
          if (store) store.signOut();
        }
        emitAuth(p);
        markAuth();
      });
      return true;
      } catch (e) {
        loading = null;          // نجرب تاني بعدين (شبكة رجعت مثلًا)
        throw e;
      }
    })();
    return loading;
  }

  /** أول ما نعرف فيه حساب ولا لأ. بيرجع بروفايل الحساب أو null */
  function whenAuth() {
    return ready().then(() => new Promise((resolve) => {
      if (authResolved) { resolve(profileOf(currentUser)); return; }
      firstCbs.push(resolve);
    }));
  }

  function markAuth() {
    if (authResolved) return;
    authResolved = true;
    const p = profileOf(currentUser);
    firstCbs.splice(0).forEach((f) => { try { f(p); } catch (e) {} });
  }

  /* ---------------- الدخول والخروج ---------------- */

  async function signIn() {
    await ready();
    const provider = new window.firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const res = await auth.signInWithPopup(provider);
      return profileOf(res && res.user);
    } catch (e) {
      const code = String((e && e.code) || "");
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        const err = new Error("cancelled");
        err.code = code;
        throw err;
      }
      if (/popup|operation-not-supported|disallowed|web-storage/i.test(code)) {
        // بعض البيئات (تطبيق أندرويد) تمنع النوافذ: نجرّب التحويل الكامل
        await auth.signInWithRedirect(provider);
        return null;
      }
      const err = new Error("sign_in_failed");
      err.code = code;
      throw err;
    }
  }

  /* ---------------- الإيميل وكلمة السر ---------------- */

  async function emailSignUp(email, password, name) {
    await ready();
    const cred = await auth.createUserWithEmailAndPassword(String(email || "").trim(), password);
    if (name && cred && cred.user) {
      try { await cred.user.updateProfile({ displayName: String(name).trim() }); } catch (e) {}
    }
    const p = profileOf(auth.currentUser);
    if (p && store) store.signIn(p);
    return p;
  }

  async function emailSignIn(email, password) {
    await ready();
    const cred = await auth.signInWithEmailAndPassword(String(email || "").trim(), password);
    return profileOf(cred && cred.user);
  }

  async function resetPassword(email) {
    await ready();
    await auth.sendPasswordResetEmail(String(email || "").trim());
    return true;
  }

  async function signOutNow() {
    await ready();
    await auth.signOut();
    stopSync();
  }

  function isWebView() {
    const ua = navigator.userAgent || "";
    return /wv\)|MunjizApp\/|AeonApp\//i.test(ua);
  }

  /* ---------------- المزامنة ---------------- */

  function userDoc() { return db.collection("users").doc(uid); }
  function collRef(kind) { return userDoc().collection(kind); }

  function clean(item) {
    const out = {};
    Object.keys(item || {}).forEach((k) => {
      const v = item[k];
      if (v === undefined) return;
      out[k] = v;
    });
    return out;
  }

  function queue(kind, action, item) {
    if (!uid || !db) return;
    if (kind === "settings") {
      const s = Object.assign({}, item || {});
      delete s.apiKey;                 // المفتاح يفضل على الجهاز
      dirty.set("settings", { kind: kind, action: "upsert", item: s });
    } else if (item && item.id) {
      dirty.set(kind + ":" + item.id, { kind: kind, action: action, item: item });
    }
    setStatus("syncing");
    clearTimeout(timer);
    timer = setTimeout(flush, 900);
    schedulePublish();
  }

  async function flush() {
    if (!uid || !db) return;
    if (!navigator.onLine) { setStatus("local", "offline"); return; }
    const jobs = Array.from(dirty.values());
    dirty.clear();
    if (!jobs.length) return;
    try {
      let batch = db.batch(), n = 0;
      for (const j of jobs) {
        if (j.kind === "settings") {
          batch.set(userDoc().collection("profile").doc("settings"), { settings: clean(j.item), updatedAt: Date.now() }, { merge: true });
        } else if (j.action === "delete") {
          batch.delete(collRef(j.kind).doc(j.item.id));
        } else {
          batch.set(collRef(j.kind).doc(j.item.id), clean(j.item), { merge: true });
        }
        n++;
        if (n === 450) { await batch.commit(); batch = db.batch(); n = 0; }
      }
      if (n) await batch.commit();
      setStatus("synced");
      schedulePublish();
    } catch (e) {
      setStatus("error", (e && e.code) || "write_failed");
    }
  }

  /** يرفع كل ما على الجهاز أول مرة، عشان ما يضيعش شيء */
  function seed() {
    if (!store) return;
    COLLS.forEach((kind) => {
      const list = store.listFor(kind) || [];
      list.forEach((item) => queue(kind, "upsert", item));
    });
    const s = Object.assign({}, store.settings() || {});
    delete s.apiKey;
    queue("settings", "upsert", s);
  }

  function startSync(newUid) {
    if (!db || !newUid) return;
    if (uid === newUid && unsubs.length) return;
    stopSync();
    uid = newUid;
    setStatus("connecting");
    // أحيانًا تصل أول قراءة من الكاش فقط، فتظل الحالة «يتصل…» بلا نهاية.
    // نتحقق بقراءة حقيقية من السيرفر ونضبط الحالة على أساسها.
    if (connectCheck) clearTimeout(connectCheck);
    connectCheck = setTimeout(async () => {
      connectCheck = null;
      if (status !== "connecting" || !db || !uid) return;
      try {
        await userDoc().get({ source: "server" });
        if (status === "connecting") setStatus(navigator.onLine ? "synced" : "local", navigator.onLine ? "" : "offline");
      } catch (e) {
        if (status === "connecting") setStatus(navigator.onLine ? "error" : "local", (e && e.code) || "read_failed");
      }
    }, 4500);
    let first = {};
    COLLS.forEach((kind) => {
      first[kind] = true;
      const un = collRef(kind).onSnapshot((snap) => {
        snap.docChanges().forEach((ch) => {
          const item = Object.assign({ id: ch.doc.id }, ch.doc.data());
          if (ch.type === "removed") store.applyRemote(kind, "delete", item);
          else store.applyRemote(kind, "upsert", item);
        });
        if (first[kind]) { first[kind] = false; if (!snap.metadata.fromCache) seedCollection(kind); }
        if (!snap.metadata.fromCache) setStatus("synced");
      }, (err) => setStatus("error", (err && err.code) || "read_failed"));
      unsubs.push(un);
    });
    unsubs.push(userDoc().collection("profile").doc("settings").onSnapshot((snap) => {
      if (snap.exists && snap.data().settings) store.applyRemote("settings", "upsert", snap.data().settings);
      if (!snap.metadata.fromCache && status === "connecting") setStatus("synced");
    }, () => {}));
    publishDirectory(true);
  }

  function seedCollection(kind) {
    if (!store) return;
    (store.listFor(kind) || []).forEach((item) => queue(kind, "upsert", item));
  }

  function stopSync() {
    unsubs.forEach((u) => { try { u(); } catch (e) {} });
    unsubs = [];
    uid = null;
    dirty.clear();
    clearTimeout(timer);
    if (connectCheck) { clearTimeout(connectCheck); connectCheck = null; }
    setStatus("local");
  }

  async function pushNow() {
    clearTimeout(timer);
    await flush();
  }

  /* ---------------- المؤسس: دليل المستخدمين والملاحظات ---------------- */

  let dirTimer = null, dirLast = 0;

  /** مستند صغير لكل مستخدم: عدّادات فقط — مفيش أي محتوى محادثات */
  async function publishDirectory(force) {
    if (!uid || !db || !store) return;
    // حسابات الضيوف ما تدخلش دليل المستخدمين: مش حسابات حقيقية
    if (window.AeonGuest && window.AeonGuest.isGuest()) return;
    const now = Date.now();
    if (!force && now - dirLast < 45000) return;
    dirLast = now;
    try {
      const s = store.stats();
      const u = currentUser;
      await db.collection("directory").doc(uid).set({
        name: (u && u.displayName) || "",
        email: (u && u.email) || "",
        role: roleOf(u),
        chats: s.chats,
        messages: s.runs,
        artifacts: s.artifacts,
        updatedAt: now
      }, { merge: true });
      if (roleOf(u) === "founder") {
        await userDoc().collection("profile").doc("account").set({ role: "founder", at: now }, { merge: true });
      }
    } catch (e) {
      // لو القواعد لسه مش منشورة أو الشبكة قطعت: التطبيق يكمل عادي
    }
  }

  function schedulePublish() {
    clearTimeout(dirTimer);
    dirTimer = setTimeout(() => { publishDirectory(false); }, 4000);
  }

  /** اقتراح أو شكوى: بيتكتب في مجموعة واحدة المؤسس بس يقدر يقراها */
  async function sendFeedback(kind, text) {
    await ready();
    const u = auth.currentUser;
    if (!u) { const e = new Error("not_signed_in"); e.code = "not_signed_in"; throw e; }
    const body = String(text || "").trim().slice(0, 2000);
    if (body.length < 3) { const e = new Error("too_short"); e.code = "too_short"; throw e; }
    await db.collection("feedback").add({
      uid: u.uid,
      name: u.displayName || "",
      email: u.email || "",
      role: roleOf(u),
      kind: kind === "complaint" ? "complaint" : "suggestion",
      text: body,
      at: Date.now(),
      read: false
    });
    return true;
  }

  /** للمؤسس فقط: كل المستخدمين (عدّادات) وكل الاقتراحات والشكاوى */
  async function adminOverview() {
    await ready();
    if (roleOf(auth.currentUser) !== "founder") {
      const e = new Error("not_founder"); e.code = "not_founder"; throw e;
    }
    const dirSnap = await db.collection("directory").get();
    const users = dirSnap.docs.map((d) => Object.assign({ uid: d.id }, d.data()));
    let feedback = [];
    try {
      const fbSnap = await db.collection("feedback").orderBy("at", "desc").limit(200).get();
      feedback = fbSnap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    } catch (e) { feedback = []; }
    return { users: users, feedback: feedback };
  }

  async function markFeedbackRead(id, read) {
    await ready();
    if (roleOf(auth.currentUser) !== "founder") {
      const e = new Error("not_founder"); e.code = "not_founder"; throw e;
    }
    await db.collection("feedback").doc(String(id)).set({ read: read !== false }, { merge: true });
    return true;
  }

  window.MunjizCloud = {
    config: CONFIG,
    ready: ready,
    signIn: signIn,
    emailSignUp: emailSignUp,
    emailSignIn: emailSignIn,
    resetPassword: resetPassword,
    signOut: signOutNow,
    onAuth: onAuth,
    whenAuth: whenAuth,
    authResolved: () => authResolved,
    onStatus: onStatus,
    status: statusInfo,
    isWebView: isWebView,
    founders: FOUNDERS,
    role: () => (auth ? roleOf(auth.currentUser) : "member"),
    sendFeedback: sendFeedback,
    adminOverview: adminOverview,
    markFeedbackRead: markFeedbackRead,
    publishDirectory: publishDirectory,
    attachStore: (s) => { store = s; },
    uid: () => (currentUser ? currentUser.uid : ""),
    /** اشتراك إشعارات الرد: بيتحفظ تحت مستند المستخدم وحده. "" = إلغاء. */
    savePush: async (json) => {
      try {
        await ready();
        if (!currentUser) return false;
        const ref = userDoc().collection("profile").doc("push");
        if (!json) { await ref.delete(); return true; }
        await ref.set({ sub: String(json), at: Date.now() }, { merge: true });
        return true;
      } catch (e) { return false; }
    },
    refreshToken: () => {
      try {
        const u = auth && auth.currentUser;
        if (!u) return "";
        if (u.refreshToken) return u.refreshToken;   // متاح في نسخة compat
        return (u.stsTokenManager && u.stsTokenManager.refreshToken) || "";
      } catch (e) { return ""; }
    },
    idToken: async (force) => {
      try {
        await ready();
        if (!auth || !auth.currentUser) return "";
        return await auth.currentUser.getIdToken(!!force);
      } catch (e) { return ""; }
    },
    queue: queue,
    pushNow: pushNow
  };
})();
