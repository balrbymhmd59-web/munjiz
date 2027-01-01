/* ============================================================
   Aeon — سيرفر التنفيذ (Netlify Background Function)
   ------------------------------------------------------------
   بياخد التشغيل من التطبيق وبيخلّصه هنا، فلو المستخدم قفل
   التطبيق خالص الشغل بيكمّل والجواب بيتكتب على حسابه.

   المبادئ:
   • مفتاح المستخدم بيعدّي في الذاكرة وقت التشغيل وبس — مفيش
     تخزين ولا لوج.
   • مفيش أي سر ثابت هنا: الكتابة في Firestore بتتم بتوكن
     المستخدم نفسه، فقواعد الأمان بتاعته هي اللي بتحمي البيانات.
   • نفس كود التطبيق (llm.js / tools.js / agent.js) هو اللي
     بيشتغل هنا، فالجواب مش هيفرق عن اللي في المتصفح.
   ============================================================ */

const PROJECT = "munjiz-cfdc5";
const WEBKEY = "AIzaSyAQZv64VtGUb2_xTAHeaWdMrSdNrK9L2rw";
const SITE = "https://balrbymhmd59-web.github.io/munjiz/";
const FS = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents/users/";

/* مفتاح السيرفر: من متغيّرات البيئة بس (Netlify env). لا يُكتب في الكود
   ولا في الريبو ولا في اللوج، ومفتاح المستخدم الشخصي ما بيوصلش هنا أصلًا.
   لو المتغيّر مش موجود، الشغل بيمشي على البوابة المجانية من غير أي مفتاح. */
const SERVER_KEY = process.env.GEMINI_KEY || "";
/* المفتاح للمالك بس: أي حساب تاني بيمشي على البوابة المجانية زي الأول.
   المقارنة بالـ uid المستقر اللي جاي من التوكن، مش بإيميل ولا بحقل قابل للتعديل. */
const FOUNDER_UID = process.env.FOUNDER_UID || "gyPEFLNgkARr4CQ7zrGKhbygSpb2";
const SERVER_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const SERVER_BASE = process.env.GEMINI_BASE || "https://generativelanguage.googleapis.com/v1beta/openai/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

/* ---------------- Firestore REST ---------------- */

function val(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isFinite(v) ? { doubleValue: v } : { nullValue: null };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(val) } };
  if (typeof v === "object") return { mapValue: { fields: fieldsOf(v) } };
  return { nullValue: null };
}

function fieldsOf(obj) {
  const out = {};
  Object.keys(obj || {}).forEach(function (k) {
    if (obj[k] !== undefined) out[k] = val(obj[k]);
  });
  return out;
}

async function patchDoc(uid, path, obj, token) {
  const url = FS + encodeURIComponent(uid) + "/" + path + "?key=" + WEBKEY;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ fields: fieldsOf(obj) })
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error("fs_" + res.status + " " + t.slice(0, 160));
  }
}

async function verifyToken(idToken) {
  if (!idToken) return "";
  const res = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + WEBKEY, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: idToken })
  });
  if (!res.ok) return "";
  const j = await res.json().catch(function () { return {}; });
  return (j.users && j.users[0] && j.users[0].localId) || "";
}

/* ---------------- توافق الستريمنج مع جوجل ----------------
   جوجل عبر بوابة OpenAI المتوافقة بتقفل الاتصال لو الرد اتأخر في الدالة
   الخلفية، فبنحوّل طلب الستريمنج لمفتاح السيرفر لطلب عادي، وبنرجّع
   النتيجة كأنها سطر ستريمنج واحد — نفس شكل اللي llm.js بيتوقعه. */

const REAL_FETCH = globalThis.fetch;

globalThis.fetch = async function (url, opts) {
  try {
    const u = typeof url === "string" ? url : (url && url.url) || "";
    const isServerModel = u.indexOf(SERVER_BASE.replace(/\/+$/, "")) === 0;
    const body = opts && typeof opts.body === "string" ? opts.body : "";
    if (isServerModel && body.indexOf('"stream":true') >= 0) {
      const plain = body.replace('"stream":true', '"stream":false');
      const res = await REAL_FETCH(url, Object.assign({}, opts, { body: plain }));
      if (!res.ok) return res;
      const j = await res.json();
      const text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
      const sse = "data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n\ndata: [DONE]\n\n";
      return new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
  } catch (e) { /* نكمّل بالطلب الأصلي */ }
  return REAL_FETCH(url, opts);
};

/* ---------------- كود التطبيق (نفس الملفات) ---------------- */

let APP = { at: 0, code: "" };

async function appCode() {
  if (APP.code && Date.now() - APP.at < 10 * 60 * 1000) return APP.code;
  const files = ["tools.js", "llm.js", "agent.js"];
  const parts = [];
  for (const f of files) {
    const r = await fetch(SITE + f + "?srv=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("app_fetch_failed " + f + " " + r.status);
    let s = await r.text();
    // السطر ده بتاع الاختبار من node — بنشيله عشان ما يلخبطش الموديول
    s = s.replace(/if \(typeof module !== "undefined"\) module\.exports = api;/g, "");
    parts.push(s);
  }
  APP = { at: Date.now(), code: parts.join("\n;\n") };
  return APP.code;
}

/* ---------------- تشغيل ---------------- */

const RUNS = new Map();   // runId → { run, ctrl }

function makeStore(ctx) {
  return {
    settings: function () { return ctx.settings; },
    memory: function () { return ctx.memory.map(function (t) { return { text: t }; }); },
    addMemory: function (t) {
      const s = String(t || "").replace(/\s+/g, " ").trim();
      if (s.length < 3) return null;
      const normOf = function (x) {
        return String(x || "").toLowerCase().replace(/[ً-ٰٟـ]/g, "")
          .replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
          .replace(/[^\u0621-\u064A\u0660-\u0669a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
      };
      if (ctx.memory.some(function (m) { return normOf(m) === normOf(s); })) return null;
      ctx.memory.unshift(s.slice(0, 220));
      if (ctx.memory.length > 20) ctx.memory.length = 20;
      const item = { id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: s.slice(0, 220), at: Date.now() };
      patchDoc(ctx.uid, "memory/" + item.id, item, ctx.token).catch(function () {});
      return item;
    },
    notes: function () { return ctx.notes; },
    addNote: function (t) { ctx.notes.unshift({ id: "n" + Date.now(), text: String(t), at: Date.now() }); },
    clearNotes: function () { ctx.notes.length = 0; },
    newRun: function () { return ctx.run; },
    getRun: function () { return ctx.run; },
    updateRun: function (id, patch) { return ctx.update(patch || {}); },
    listFor: function () { return []; }
  };
}

async function runOne(job) {
  const run = {
    id: job.runId,
    chatId: job.chatId || null,
    mode: "",
    attachments: [],
    goal: String(job.goal || ""),
    status: "running",
    plan: [],
    steps: [],
    answer: "",
    answerDraft: "",
    error: "",
    model: "",
    createdAt: Number(job.createdAt) || Date.now(),
    finishedAt: 0,
    totalMs: 0,
    server: true,
    serverState: "running",
    updatedAt: Date.now()
  };

  let timer = null;
  let writing = false;
  let dirty = false;
  let lastWrite = 0;

  async function write() {
    if (writing) { dirty = true; return; }
    writing = true;
    dirty = false;
    lastWrite = Date.now();
    try {
      run.updatedAt = Date.now();
      await patchDoc(job.uid, "runs/" + run.id, run, job.token);
    } catch (e) {
      /* لو الكتابة فشلت (توكن منتهي مثلًا) ما نوقفش الشغل */
    } finally {
      writing = false;
      if (dirty) write();
    }
  }

  function schedule(force) {
    if (force) {
      clearTimeout(timer);
      timer = null;
      return write();
    }
    if (timer) return;
    const wait = Math.max(0, 800 - (Date.now() - lastWrite));
    timer = setTimeout(function () { timer = null; write(); }, wait);
  }

  const ownerKey = job.uid === FOUNDER_UID ? SERVER_KEY : "";

  const ctx = {
    uid: job.uid,
    token: job.token,
    run: run,
    memory: Array.isArray(job.memory) ? job.memory.slice(0, 20).map(String) : [],
    notes: [],
    settings: {
      quality: job.settings && job.settings.quality === "high" ? "high" : "fast",
      maxSteps: Number(job.settings && job.settings.maxSteps) || 6,
      apiBase: ownerKey ? SERVER_BASE : "",
      apiKey: ownerKey,
      apiModel: ownerKey ? SERVER_MODEL : ""
    },
    update: function (patch) {
      Object.assign(run, patch);
      const finalish = ["done", "error", "stopped"].indexOf(run.status) >= 0;
      schedule(finalish);
      return run;
    }
  };

  globalThis.window = globalThis;
  globalThis.MunjizStore = makeStore(ctx);
  const code = await appCode();
  (new Function(code))();

  /* أدوات التطبيقات المربوطة: توكن المستخدم نفسه هو اللي بيتبعت
     لخدمة الربط، والاتصالات جاية من التطبيق في الطلب. */
  try {
    if (globalThis.MunjizTools) {
      if (MunjizTools.setTokenProvider) MunjizTools.setTokenProvider(function () { return job.token; });
      if (MunjizTools.setConnected) MunjizTools.setConnected(Array.isArray(job.connections) ? job.connections : []);
    }
  } catch (e) {}

  await schedule(true);   // «مستلم» — التطبيق يعرف إن السيرفر بدأ

  const finished = new Promise(function (resolve) {
    const guard = setTimeout(resolve, 13 * 60 * 1000);
    try {
      const started = globalThis.MunjizAgent.start(run.goal, {
        chatId: run.chatId,
        history: Array.isArray(job.history) ? job.history.slice(-6) : [],
        hooks: {
          onEnd: function () { clearTimeout(guard); resolve(); }
        }
      });
      RUNS.set(run.id, { run: run, ctrl: started });
    } catch (e) {
      clearTimeout(guard);
      run.status = "error";
      run.answer = "تعذّر بدء التشغيل على السيرفر: " + ((e && e.message) || e);
      run.finishedAt = Date.now();
      resolve();
    }
  });

  await finished;
  run.pushState = await sendPush(job, run);
  run.serverState = "finished";
  clearTimeout(timer);
  await schedule(true);
  RUNS.delete(run.id);
}

/* ---------------- إشعار الرد (Web Push) ---------------- */

/* وجهة الإشعار بيانات غير موثوقة جاية من العميل: بنسمح بس لخدمات
   Web Push المعروفة عبر HTTPS، وبنرفض أي مضيف تاني (ومفيش متابعة
   لتحويلات: web-push بيبعت POST مباشر للوجهة اللي اتفحصت هنا). */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  ".notify.windows.com",
  "web.push.apple.com",
  "push.apple.com"
];

function safePushEndpoint(sub) {
  try {
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return false;
    const u = new URL(String(sub.endpoint));
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    return PUSH_HOSTS.some(function (d) {
      return d.charAt(0) === "." ? h.endsWith(d) : h === d;
    });
  } catch (e) {
    return false;
  }
}

async function sendPush(job, run) {
  try {
    if (run.status !== "done") return "skip";
    if (!process.env.VAPID_PUBLIC || !process.env.VAPID_PRIVATE) return "no_env";
    let wp = null;
    try { wp = require("web-push"); } catch (e) { return "no_dep"; }
    wp.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:aeon@example.com",
      process.env.VAPID_PUBLIC,
      process.env.VAPID_PRIVATE
    );
    const url = FS + encodeURIComponent(job.uid) + "/profile/push?key=" + WEBKEY;
    const res = await fetch(url, { headers: { Authorization: "Bearer " + job.token } });
    if (!res.ok) return "no_sub";
    const doc = await res.json().catch(function () { return {}; });
    const raw = doc.fields && doc.fields.sub && doc.fields.sub.stringValue;
    if (!raw) return "no_sub";
    const sub = JSON.parse(raw);
    if (!safePushEndpoint(sub)) return "bad_sub";
    await wp.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify({
      title: "Aeon",
      body: "اكتمل رد Aeon",
      data: { chatId: run.chatId || "", runId: run.id }
    }));
    return "sent";
  } catch (e) {
    /* الإشعار كمال، مش أساس — أي فشل هنا ما يأثرش على التشغيل */
    return "error";
  }
}

/* ---------------- نقطة الدخول ---------------- */

exports.handler = async function (event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  // تسخين: التطبيق بينده عليه وهو بيفتح عشان أول رد ما يستناش بدء بارد
  if (event.httpMethod === "GET") return { statusCode: 200, headers: CORS, body: "aeon-server ok" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: "method" };

  let body = {};
  try { body = JSON.parse(event.body || "{}"); } catch (e) { return { statusCode: 400, headers: CORS, body: "json" }; }

  const uid = await verifyToken(body.idToken);
  if (!uid || (body.uid && uid !== body.uid)) return { statusCode: 401, headers: CORS, body: "auth" };

  if (body.stop) {
    const hit = RUNS.get(String(body.stop));
    if (hit && hit.ctrl && hit.ctrl.stop) { try { hit.ctrl.stop(); } catch (e) {} }
    return { statusCode: 200, headers: CORS, body: "stopped" };
  }

  if (!body.runId || !body.goal) return { statusCode: 400, headers: CORS, body: "missing" };

  try {
    await runOne({
      uid: uid,
      token: body.idToken,
      runId: String(body.runId),
      chatId: body.chatId || null,
      goal: String(body.goal),
      createdAt: body.createdAt,
      memory: body.memory,
      history: Array.isArray(body.history)
        ? body.history.slice(-6).map(function (h) {
            return { goal: String((h && h.goal) || "").slice(0, 600), answer: String((h && h.answer) || "").slice(0, 800) };
          })
        : [],
      settings: body.settings,
      connections: body.connections
    });
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: "run_failed " + ((e && e.message) || e) };
  }
  return { statusCode: 200, headers: CORS, body: "ok" };
};
