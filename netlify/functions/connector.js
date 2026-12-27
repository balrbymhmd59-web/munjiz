/* ============================================================
   Aeon — خدمة الربط (Netlify Function: connector)
   ------------------------------------------------------------
   كل ما يخص أسرار التطبيقات يبقى هنا، لا في المتصفح ولا في الريبو:

   • تبادل كود التفويض مع المزوّد (Google / GitHub).
   • تجديد رموز الوصول عند الحاجة.
   • تشفير رمز التجديد قبل حفظه في Firestore (AES-256-GCM)،
     ومفتاح التشفير في متغيّر بيئة Netlify فقط (CONNECTOR_SECRET).
   • تمرير نداءات الأدوات (درايف/جيميل/كالندر) إلى واجهات المزوّد،
     فلا يصل أي رمز دائم إلى المتصفح.

   متغيّرات البيئة المطلوبة:
     GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, CONNECTOR_SECRET
   واختياريًا لاحقًا: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET

   هوية المستخدم تُثبت بتوكن Firebase، والقراءة والكتابة في Firestore
   تتم بتوكن المستخدم نفسه، فقواعد الأمان هي التي تحمي بياناته.
   ============================================================ */

const crypto = require("crypto");

const PROJECT = "munjiz-cfdc5";
const WEBKEY = "AIzaSyAQZv64VtGUb2_xTAHeaWdMrSdNrK9L2rw";
const FS = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents/";
const SITE = "https://balrbymhmd59-web.github.io/munjiz/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

/* عنوان العودة المسموح وحده — لا نقبل أي عنوان آخر */
const REDIRECTS = [SITE + "oauth.html"];

const PENDING_TTL = 20 * 60 * 1000;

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

function fromVal(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("doubleValue" in v) return v.doubleValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return ((v.arrayValue && v.arrayValue.values) || []).map(fromVal);
  if ("mapValue" in v) return fromFields((v.mapValue && v.mapValue.fields) || {});
  return null;
}

function fromFields(fields) {
  const out = {};
  Object.keys(fields || {}).forEach(function (k) { out[k] = fromVal(fields[k]); });
  return out;
}

function docUrl(uid, path) {
  return FS + encodeURIComponent(uid) + "/" + path + "?key=" + WEBKEY;
}

async function getDoc(uid, path, token) {
  const res = await fetch(docUrl(uid, path), { headers: { Authorization: "Bearer " + token } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("fs_read_" + res.status);
  const j = await res.json().catch(function () { return {}; });
  return fromFields((j && j.fields) || {});
}

async function patchDoc(uid, path, obj, token) {
  const res = await fetch(docUrl(uid, path), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ fields: fieldsOf(obj) })
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error("fs_write_" + res.status + " " + t.slice(0, 120));
  }
}

async function deleteDoc(uid, path, token) {
  const res = await fetch(docUrl(uid, path), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
  return res.ok || res.status === 404;
}

async function listDocs(uid, path, token) {
  const res = await fetch(docUrl(uid, path), { headers: { Authorization: "Bearer " + token } });
  if (!res.ok) return [];
  const j = await res.json().catch(function () { return {}; });
  return (j.documents || []).map(function (d) {
    const id = String(d.name || "").split("/").pop();
    return Object.assign({ id: id }, fromFields(d.fields || {}));
  });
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

/* ---------------- التشفير ---------------- */

function keyBytes() {
  const secret = String(process.env.CONNECTOR_SECRET || "");
  if (!secret) return null;
  return crypto.createHash("sha256").update(secret).digest();
}

function encrypt(text) {
  const key = keyBytes();
  if (!key) throw new Error("no_secret");
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return {
    iv: iv.toString("base64"),
    tag: c.getAuthTag().toString("base64"),
    data: data.toString("base64")
  };
}

function decrypt(box) {
  const key = keyBytes();
  if (!key) throw new Error("no_secret");
  if (!box || !box.iv || !box.tag || !box.data) throw new Error("bad_box");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"));
  d.setAuthTag(Buffer.from(box.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(box.data, "base64")), d.final()]).toString("utf8");
}

/* ---------------- مساعدات نصية ---------------- */

function stripHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function clip(text, max) {
  const s = String(text || "");
  return s.length > max ? s.slice(0, max) + "\n…(باقي النص مقطوع)" : s;
}

function b64url(str) {
  return Buffer.from(String(str), "utf8").toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  return Buffer.from(s + pad, "base64").toString("utf8");
}

function fmtDate(iso) {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo"
    }).format(new Date(iso));
  } catch (e) {
    return String(iso || "");
  }
}

/* ---------------- Google ---------------- */

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly"
];

async function gjson(url, access, opts) {
  const res = await fetch(url, Object.assign({ headers: { Authorization: "Bearer " + access } }, opts || {}));
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    const msg = (data && data.error && (data.error.message || data.error.status)) || ("HTTP " + res.status);
    const err = new Error("google_" + res.status + ": " + String(msg).slice(0, 160));
    err.status = res.status;
    throw err;
  }
  return { data: data, text: text };
}

const GDRIVE = "https://www.googleapis.com/drive/v3/files";
const GMAIL = "https://www.googleapis.com/gmail/v1/users/me";
const GCAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const EXPORT_MIME = {
  "application/vnd.google-apps.document": "text/plain",
  "application/vnd.google-apps.presentation": "text/plain",
  "application/vnd.google-apps.spreadsheet": "text/csv"
};

async function driveSearch(access, args) {
  const n = Math.min(Math.max(Number(args.max) || 8, 1), 20);
  const term = String(args.query || "").trim();
  const q = term
    ? "name contains '" + term.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "' and trashed = false"
    : "trashed = false";
  const url = GDRIVE + "?pageSize=" + n +
    "&orderBy=modifiedTime desc&fields=" + encodeURIComponent("files(id,name,mimeType,modifiedTime,webViewLink)") +
    "&q=" + encodeURIComponent(q);
  const r = await gjson(url, access);
  const files = (r.data && r.data.files) || [];
  if (!files.length) {
    return { ok: true, text: term ? "لا توجد ملفات في درايف باسم يحتوي «" + term + "»." : "لا توجد ملفات في درايف." };
  }
  const lines = files.map(function (f, i) {
    return (i + 1) + ") " + f.name + "\n   المعرّف: " + f.id +
      "\n   النوع: " + f.mimeType +
      "\n   آخر تعديل: " + fmtDate(f.modifiedTime) +
      (f.webViewLink ? "\n   الرابط: " + f.webViewLink : "");
  });
  return { ok: true, text: "ملفات درايف" + (term ? " المطابقة لـ«" + term + "»" : " (الأحدث)") + ":\n\n" + lines.join("\n\n") };
}

async function driveRead(access, args) {
  const id = String(args.fileId || args.id || "").trim();
  if (!id) return { ok: false, text: "يلزم معرّف الملف (fileId) لقراءته. استخدم البحث أولًا للحصول عليه." };
  const meta = await gjson(GDRIVE + "/" + encodeURIComponent(id) + "?fields=" + encodeURIComponent("id,name,mimeType,size,webViewLink"), access);
  const m = meta.data || {};
  const exportAs = EXPORT_MIME[m.mimeType];
  let body = "";
  if (exportAs) {
    const r = await gjson(GDRIVE + "/" + encodeURIComponent(id) + "/export?mimeType=" + encodeURIComponent(exportAs), access);
    body = r.text;
  } else {
    const res = await fetch(GDRIVE + "/" + encodeURIComponent(id) + "?alt=media", { headers: { Authorization: "Bearer " + access } });
    if (!res.ok) return { ok: false, text: "تعذّرت قراءة الملف (HTTP " + res.status + "). قد يكون ملفًا غير مدعوم للقراءة كنص." };
    body = await res.text();
  }
  body = stripHtml(body);
  if (!body.trim()) return { ok: false, text: "الملف «" + (m.name || id) + "» لا يحتوي نصًا مقروءًا (قد يكون صورة أو ملفًا ثنائيًا)." };
  return {
    ok: true,
    text: "الملف: " + (m.name || id) + "\nالنوع: " + (m.mimeType || "") + "\n\n" + clip(body, 12000)
  };
}

function gmailHeaders(payload) {
  const out = {};
  ((payload && payload.headers) || []).forEach(function (h) {
    if (h && h.name) out[String(h.name).toLowerCase()] = h.value;
  });
  return out;
}

function gmailText(payload) {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body && payload.body.data) return fromB64url(payload.body.data);
  const parts = payload.parts || [];
  for (const p of parts) {
    if (p.mimeType === "text/plain" && p.body && p.body.data) return fromB64url(p.body.data);
  }
  for (const p of parts) {
    const t = gmailText(p);
    if (t) return t;
  }
  if (payload.mimeType === "text/html" && payload.body && payload.body.data) return stripHtml(fromB64url(payload.body.data));
  return "";
}

async function gmailSearch(access, args) {
  const n = Math.min(Math.max(Number(args.max) || 6, 1), 12);
  const q = String(args.query || "").trim();
  const url = GMAIL + "/messages?maxResults=" + n + (q ? "&q=" + encodeURIComponent(q) : "");
  const r = await gjson(url, access);
  const ids = ((r.data && r.data.messages) || []).map(function (x) { return x.id; });
  if (!ids.length) return { ok: true, text: q ? "لا رسائل في جيميل مطابقة لـ«" + q + "»." : "لا رسائل في جيميل." };
  const details = await Promise.all(ids.map(function (id) {
    return gjson(GMAIL + "/messages/" + id + "?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date", access)
      .then(function (x) { return x.data; })
      .catch(function () { return null; });
  }));
  const lines = details.filter(Boolean).map(function (d, i) {
    const h = gmailHeaders(d.payload);
    return (i + 1) + ") " + (h.subject || "(بلا موضوع)") +
      "\n   من: " + (h.from || "") +
      "\n   التاريخ: " + (h.date || "") +
      "\n   المعرّف: " + d.id +
      (d.snippet ? "\n   مقتطف: " + d.snippet : "");
  });
  return { ok: true, text: "رسائل جيميل" + (q ? " المطابقة لـ«" + q + "»" : " (الأحدث)") + ":\n\n" + lines.join("\n\n") };
}

async function gmailRead(access, args) {
  const id = String(args.messageId || args.id || "").trim();
  if (!id) return { ok: false, text: "يلزم معرّف الرسالة (messageId). استخدم البحث أولًا للحصول عليه." };
  const r = await gjson(GMAIL + "/messages/" + encodeURIComponent(id) + "?format=full", access);
  const d = r.data || {};
  const h = gmailHeaders(d.payload);
  const body = gmailText(d.payload) || d.snippet || "";
  if (!body.trim()) return { ok: false, text: "هذه الرسالة لا تحتوي نصًا مقروءًا." };
  return {
    ok: true,
    text: "الموضوع: " + (h.subject || "(بلا موضوع)") +
      "\nمن: " + (h.from || "") +
      "\nإلى: " + (h.to || "") +
      "\nالتاريخ: " + (h.date || "") +
      "\n\n" + clip(body, 8000)
  };
}

async function gmailSend(access, args) {
  const to = String(args.to || "").trim();
  const subject = String(args.subject || "").trim();
  const body = String(args.body || args.text || "").trim();
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { ok: false, text: "عنوان المستلم غير صالح." };
  if (!subject && !body) return { ok: false, text: "لا يوجد موضوع ولا نص للإرسال." };
  const raw = [
    "To: " + to,
    "Subject: =?UTF-8?B?" + Buffer.from(subject || "(بلا موضوع)", "utf8").toString("base64") + "?=",
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(body, "utf8").toString("base64")
  ].join("\r\n");
  await gjson(GMAIL + "/messages/send", access, {
    method: "POST",
    headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: b64url(raw) })
  });
  return { ok: true, text: "أُرسلت الرسالة إلى " + to + " بعنوان «" + (subject || "(بلا موضوع)") + "»." };
}

async function calendarList(access, args) {
  const days = Math.min(Math.max(Number(args.days) || 7, 1), 60);
  const from = new Date();
  const to = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const url = GCAL + "?timeMin=" + encodeURIComponent(from.toISOString()) +
    "&timeMax=" + encodeURIComponent(to.toISOString()) +
    "&singleEvents=true&orderBy=startTime&maxResults=20";
  const r = await gjson(url, access);
  const items = (r.data && r.data.items) || [];
  if (!items.length) return { ok: true, text: "لا مواعيد في التقويم خلال " + days + " يومًا القادمة." };
  const lines = items.map(function (e, i) {
    const s = (e.start && (e.start.dateTime || e.start.date)) || "";
    const en = (e.end && (e.end.dateTime || e.end.date)) || "";
    return (i + 1) + ") " + (e.summary || "(بلا عنوان)") +
      "\n   البداية: " + fmtDate(s) +
      (en ? "\n   النهاية: " + fmtDate(en) : "") +
      (e.location ? "\n   المكان: " + e.location : "") +
      (e.htmlLink ? "\n   الرابط: " + e.htmlLink : "");
  });
  return { ok: true, text: "مواعيد التقويم خلال " + days + " يومًا:\n\n" + lines.join("\n\n") };
}

async function calendarCreate(access, args) {
  const title = String(args.title || args.summary || "").trim();
  if (!title) return { ok: false, text: "يلزم عنوان الموعد." };
  const startRaw = String(args.start || "").trim();
  if (!startRaw) return { ok: false, text: "يلزم وقت البداية بصيغة ISO مثل 2026-12-28T10:00:00." };
  const startDate = new Date(startRaw);
  if (isNaN(startDate.getTime())) return { ok: false, text: "وقت البداية غير مفهوم. استخدم صيغة ISO مثل 2026-12-28T10:00:00." };
  const endRaw = String(args.end || "").trim();
  let endDate = endRaw ? new Date(endRaw) : new Date(startDate.getTime() + 60 * 60 * 1000);
  if (isNaN(endDate.getTime()) || endDate <= startDate) endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
  const body = {
    summary: title,
    start: { dateTime: startDate.toISOString(), timeZone: "Africa/Cairo" },
    end: { dateTime: endDate.toISOString(), timeZone: "Africa/Cairo" }
  };
  if (args.location) body.location = String(args.location).slice(0, 300);
  if (args.description) body.description = String(args.description).slice(0, 2000);
  const r = await gjson(GCAL, access, {
    method: "POST",
    headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const e = r.data || {};
  return {
    ok: true,
    text: "أُنشئ الموعد «" + title + "» في " + fmtDate(e.start && (e.start.dateTime || e.start.date)) +
      (e.htmlLink ? "\nالرابط: " + e.htmlLink : "")
  };
}

async function googleCall(op, args, access) {
  switch (String(op || "")) {
    case "drive.search": return driveSearch(access, args || {});
    case "drive.read": return driveRead(access, args || {});
    case "gmail.search": return gmailSearch(access, args || {});
    case "gmail.read": return gmailRead(access, args || {});
    case "gmail.send": return gmailSend(access, args || {});
    case "calendar.list": return calendarList(access, args || {});
    case "calendar.create": return calendarCreate(access, args || {});
    default: return { ok: false, text: "عملية غير معروفة: " + op };
  }
}

/* ---------------- GitHub (إطار جاهز — يعمل بمجرد إضافة المتغيّرات) ---------------- */

async function ghJson(url, access) {
  const res = await fetch(url, {
    headers: {
      Authorization: "Bearer " + access,
      Accept: "application/vnd.github+json",
      "User-Agent": "Aeon"
    }
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    const msg = (data && data.message) || ("HTTP " + res.status);
    throw new Error("github_" + res.status + ": " + String(msg).slice(0, 160));
  }
  return data;
}

async function githubCall(op, args, access) {
  if (op === "repos.list") {
    const repos = await ghJson("https://api.github.com/user/repos?per_page=10&sort=updated", access);
    if (!repos.length) return { ok: true, text: "لا مستودعات في حساب GitHub." };
    return {
      ok: true,
      text: "مستودعات GitHub (الأحدث):\n\n" + repos.map(function (r, i) {
        return (i + 1) + ") " + r.full_name + (r.private ? " (خاص)" : "") +
          "\n   " + (r.description || "بلا وصف") +
          "\n   آخر تحديث: " + fmtDate(r.updated_at);
      }).join("\n\n")
    };
  }
  if (op === "repo.read") {
    const repo = String(args.repo || "").trim();
    const path = String(args.path || "").trim();
    if (!repo) return { ok: false, text: "يلزم اسم المستودع بصيغة owner/name." };
    const data = await ghJson("https://api.github.com/repos/" + repo + "/contents/" + encodeURI(path), access);
    if (Array.isArray(data)) {
      return {
        ok: true,
        text: "مجلد " + path + " في " + repo + ":\n\n" + data.map(function (f) {
          return "- " + f.name + " (" + (f.type === "dir" ? "مجلد" : "ملف") + ")";
        }).join("\n")
      };
    }
    const content = data && data.content ? Buffer.from(data.content, "base64").toString("utf8") : "";
    if (!content) return { ok: false, text: "لا يمكن قراءة هذا الملف كنص." };
    return { ok: true, text: "الملف: " + repo + "/" + path + "\n\n" + clip(content, 10000) };
  }
  return { ok: false, text: "عملية GitHub غير معروفة: " + op };
}

/* ---------------- مزوّدو الخدمة ---------------- */

const PROVIDERS = {
  google: {
    label: "Google",
    scopes: GOOGLE_SCOPES,
    clientId: function () { return String(process.env.GOOGLE_CLIENT_ID || ""); },
    clientSecret: function () { return String(process.env.GOOGLE_CLIENT_SECRET || ""); },
    authUrl: function (redirect, state) {
      const p = new URLSearchParams({
        client_id: this.clientId(),
        redirect_uri: redirect,
        response_type: "code",
        scope: GOOGLE_SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
        state: state
      });
      return "https://accounts.google.com/o/oauth2/v2/auth?" + p.toString();
    },
    exchange: async function (code, redirect) {
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code: code,
          client_id: this.clientId(),
          client_secret: this.clientSecret(),
          redirect_uri: redirect,
          grant_type: "authorization_code"
        }).toString()
      });
      const j = await res.json().catch(function () { return {}; });
      if (!res.ok || !j.access_token) throw new Error("exchange_failed " + (j.error || res.status));
      return j;
    },
    refresh: async function (refreshToken) {
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          refresh_token: refreshToken,
          client_id: this.clientId(),
          client_secret: this.clientSecret(),
          grant_type: "refresh_token"
        }).toString()
      });
      const j = await res.json().catch(function () { return {}; });
      if (!res.ok || !j.access_token) {
        const err = new Error("refresh_failed " + (j.error || res.status));
        err.code = j.error || "refresh_failed";
        throw err;
      }
      return j;
    },
    revoke: async function (token) {
      try {
        await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(token), { method: "POST" });
      } catch (e) {}
    },
    profile: async function (access) {
      try {
        const r = await gjson("https://www.googleapis.com/oauth2/v3/userinfo", access);
        return (r.data && r.data.email) || "";
      } catch (e) { return ""; }
    },
    call: googleCall
  },
  github: {
    label: "GitHub",
    scopes: ["read:user", "repo"],
    clientId: function () { return String(process.env.GITHUB_CLIENT_ID || ""); },
    clientSecret: function () { return String(process.env.GITHUB_CLIENT_SECRET || ""); },
    authUrl: function (redirect, state) {
      const p = new URLSearchParams({
        client_id: this.clientId(),
        redirect_uri: redirect,
        scope: this.scopes.join(" "),
        state: state,
        allow_signup: "false"
      });
      return "https://github.com/login/oauth/authorize?" + p.toString();
    },
    exchange: async function (code, redirect) {
      const res = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          client_id: this.clientId(),
          client_secret: this.clientSecret(),
          code: code,
          redirect_uri: redirect
        })
      });
      const j = await res.json().catch(function () { return {}; });
      if (!res.ok || !j.access_token) throw new Error("exchange_failed " + (j.error || res.status));
      return { access_token: j.access_token, refresh_token: "", expires_in: 0, scope: j.scope || "" };
    },
    refresh: async function () {
      const err = new Error("refresh_not_supported");
      err.code = "refresh_not_supported";
      throw err;
    },
    revoke: async function () {},
    profile: async function (access) {
      try {
        const d = await ghJson("https://api.github.com/user", access);
        return (d && d.login) || "";
      } catch (e) { return ""; }
    },
    call: githubCall
  }
};

/* ---------------- ذاكرة مؤقتة لرمز الوصول ---------------- */

const CACHE = new Map();   // uid:provider → { token, exp }

async function accessFor(uid, providerId, doc, token) {
  const p = PROVIDERS[providerId];
  const cacheKey = uid + ":" + providerId;
  const hit = CACHE.get(cacheKey);
  if (hit && hit.exp > Date.now() + 60000) return hit.token;

  const stored = doc.refresh ? decrypt(doc.refresh) : (doc.access ? decrypt(doc.access) : "");
  if (!stored) throw Object.assign(new Error("no_token"), { code: "no_token" });

  if (providerId === "google") {
    const j = await p.refresh(stored);
    const exp = Date.now() + (Number(j.expires_in) || 3000) * 1000;
    CACHE.set(cacheKey, { token: j.access_token, exp: exp });
    return j.access_token;
  }
  // GitHub: الرمز لا ينتهي
  CACHE.set(cacheKey, { token: stored, exp: Date.now() + 60 * 60 * 1000 });
  return stored;
}

/* ---------------- الإجراءات ---------------- */

async function actionStatus(uid, token) {
  const docs = await listDocs(uid, "connectors", token);
  const connectors = docs
    .filter(function (d) { return d && d.id && d.id.charAt(0) !== "_" && d.status === "connected"; })
    .map(function (d) {
      return { provider: d.provider || d.id, status: "connected", account: d.account || "", at: d.at || 0 };
    });
  const providers = Object.keys(PROVIDERS).map(function (id) {
    return { id: id, configured: !!(PROVIDERS[id].clientId() && PROVIDERS[id].clientSecret() && keyBytes()) };
  });
  return { ok: true, connectors: connectors, providers: providers };
}

async function actionStart(uid, token, body) {
  const providerId = String(body.provider || "");
  const p = PROVIDERS[providerId];
  if (!p) return { ok: false, error: "unknown_provider", message: "تطبيق غير معروف." };
  if (!p.clientId() || !p.clientSecret() || !keyBytes()) {
    return { ok: false, error: "not_configured", message: "هذا التطبيق لم يُفعَّل على السيرفر بعد." };
  }
  const redirect = String(body.redirect || "");
  if (REDIRECTS.indexOf(redirect) < 0) {
    return { ok: false, error: "bad_redirect", message: "عنوان العودة غير مسموح." };
  }
  const state = crypto.randomBytes(24).toString("hex");
  await patchDoc(uid, "connectors/_pending", { state: state, provider: providerId, at: Date.now() }, token);
  return { ok: true, url: p.authUrl(redirect, state), state: state };
}

async function actionCallback(uid, token, body) {
  const providerId = String(body.provider || "");
  const p = PROVIDERS[providerId];
  if (!p) return { ok: false, error: "unknown_provider", message: "تطبيق غير معروف." };
  const code = String(body.code || "");
  if (!code) return { ok: false, error: "no_code", message: "لم يصل كود التفويض." };

  const pend = await getDoc(uid, "connectors/_pending", token);
  if (!pend || !pend.state || pend.state !== String(body.state || "")) {
    return { ok: false, error: "bad_state", message: "انتهت صلاحية طلب الربط. ابدأ الربط من جديد." };
  }
  if (Date.now() - Number(pend.at || 0) > PENDING_TTL) {
    return { ok: false, error: "expired_state", message: "انتهت صلاحية طلب الربط. ابدأ الربط من جديد." };
  }

  const redirect = REDIRECTS[0];
  let tok;
  try {
    tok = await p.exchange(code, redirect);
  } catch (e) {
    return { ok: false, error: "exchange_failed", message: "رفض المزوّد تبادل الكود. أعد المحاولة من شاشة الربط." };
  }

  const access = tok.access_token || "";
  const refresh = tok.refresh_token || "";
  const account = await p.profile(access);

  const box = encrypt(refresh || access);
  await patchDoc(uid, "connectors/" + providerId, {
    provider: providerId,
    status: "connected",
    account: account,
    scopes: String(tok.scope || "").split(/[\s,]+/).filter(Boolean),
    at: Date.now(),
    hasRefresh: !!refresh,
    refresh: box
  }, token);
  try { await deleteDoc(uid, "connectors/_pending", token); } catch (e) {}
  CACHE.delete(uid + ":" + providerId);

  return { ok: true, provider: providerId, account: account };
}

async function actionDisconnect(uid, token, body) {
  const providerId = String(body.provider || "");
  const p = PROVIDERS[providerId];
  if (!p) return { ok: false, error: "unknown_provider", message: "تطبيق غير معروف." };
  const doc = await getDoc(uid, "connectors/" + providerId, token);
  if (doc) {
    try {
      const stored = doc.refresh ? decrypt(doc.refresh) : (doc.access ? decrypt(doc.access) : "");
      if (stored) await p.revoke(stored);
    } catch (e) {}
  }
  await deleteDoc(uid, "connectors/" + providerId, token);
  CACHE.delete(uid + ":" + providerId);
  return { ok: true };
}

async function actionCall(uid, token, body) {
  const providerId = String(body.provider || "");
  const p = PROVIDERS[providerId];
  if (!p) return { ok: false, error: "unknown_provider", text: "تطبيق غير معروف." };
  const doc = await getDoc(uid, "connectors/" + providerId, token);
  if (!doc || doc.status !== "connected") {
    return { ok: false, error: "not_connected", text: "حساب " + p.label + " غير مربوط بـAeon. اطلب من المستخدم ربطه من قسم «الربط» ثم أعد المحاولة." };
  }
  let access;
  try {
    access = await accessFor(uid, providerId, doc, token);
  } catch (e) {
    const code = (e && e.code) || "";
    if (code === "invalid_grant" || code === "refresh_failed") {
      return {
        ok: false,
        error: "reconnect",
        text: "انتهى إذن " + p.label + " (أو أُلغي). اطلب من المستخدم إعادة الربط من قسم «الربط» في القائمة."
      };
    }
    return { ok: false, error: "token_error", text: "تعذّر تجديد إذن " + p.label + " الآن. أعد المحاولة بعد قليل." };
  }
  try {
    const out = await p.call(String(body.op || ""), body.args || {}, access);
    return out;
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (/google_401|github_401/.test(msg)) {
      return { ok: false, error: "unauthorized", text: "رفض " + p.label + " الإذن. اطلب من المستخدم إعادة الربط." };
    }
    if (/google_403/.test(msg) && /insufficient|scope/i.test(msg)) {
      return { ok: false, error: "scope", text: "الإذن الحالي لا يكفي لهذه العملية. أعد الربط لمنح الصلاحية المطلوبة." };
    }
    return { ok: false, error: "api_error", text: "تعذّر تنفيذ الطلب عند " + p.label + ": " + msg.slice(0, 160) };
  }
}

/* ---------------- نقطة الدخول ---------------- */

exports.handler = async function (event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (event.httpMethod === "GET") return { statusCode: 200, headers: CORS, body: "aeon-connector ok" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: "method" };

  let body = {};
  try { body = JSON.parse(event.body || "{}"); } catch (e) {
    return { statusCode: 400, headers: CORS, body: JSON.stringify({ ok: false, error: "json" }) };
  }

  const uid = await verifyToken(body.idToken);
  if (!uid) return { statusCode: 401, headers: CORS, body: JSON.stringify({ ok: false, error: "auth" }) };

  const token = body.idToken;
  const action = String(body.action || "");

  try {
    let out;
    if (action === "status") out = await actionStatus(uid, token);
    else if (action === "start") out = await actionStart(uid, token, body);
    else if (action === "callback") out = await actionCallback(uid, token, body);
    else if (action === "disconnect") out = await actionDisconnect(uid, token, body);
    else if (action === "call") out = await actionCall(uid, token, body);
    else out = { ok: false, error: "unknown_action", message: "إجراء غير معروف." };

    return { statusCode: 200, headers: CORS, body: JSON.stringify(out) };
  } catch (e) {
    return {
      statusCode: 500,
      headers: CORS,
      body: JSON.stringify({ ok: false, error: "server", message: "خطأ في خدمة الربط: " + String((e && e.message) || e).slice(0, 120) })
    };
  }
};
