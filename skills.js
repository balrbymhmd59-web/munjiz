/* ============================================================
   Aeon — المهارات
   ------------------------------------------------------------
   أربع مهارات جوه إيون: المدرّس، مترجم الفيديو، رفيق، الكروت.
   الملف ده مستقل: بياخد مكانه في الشاشة (view + topbar) من app.js
   عن طريق window.AeonSkills.mount، والتوجيه بيتم من route() في app.js
   على #/skills و #/skill/<id>.

   التخزين: localStorage لكل حساب على حدة، مفيش سيرفر ولا مفاتيح.
   ============================================================ */

(function () {
  "use strict";

  var ctx = {
    view: null, topbar: null, composer: null,
    toast: function (m) {},
    esc: function (s) { return String(s == null ? "" : s); },
    openMenu: null,
    openSheet: null
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------------- التخزين (لكل حساب) ---------------- */

  function acct() {
    try {
      var a = window.MunjizStore && window.MunjizStore.account();
      return (a && a.current) || "local";
    } catch (e) { return "local"; }
  }
  function skey(name) { return "aeon.skill." + name + "@" + acct(); }
  function load(name, def) {
    try {
      var raw = localStorage.getItem(skey(name));
      return raw ? JSON.parse(raw) : def;
    } catch (e) { return def; }
  }
  function save(name, val) {
    try { localStorage.setItem(skey(name), JSON.stringify(val)); } catch (e) {}
  }

  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };

  var AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  function arNum(n) { return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; }); }
  function pad(n) { return String(n).padStart(2, "0"); }
  // جمع عربي مبسّط: ١ جرعة، ٣ جرعات، ١١ جرعة
  function arPlural(n, one, few, many) {
    var k = Math.abs(Number(n) || 0) % 100;
    if (k >= 3 && k <= 10) return few;
    if (k === 1) return one;
    return many || one;
  }

  /* ---------------- أيقونات ---------------- */

  var ICON = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
    tutor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h6.5A3.5 3.5 0 0 1 14 9v10a3 3 0 0 0-3-3H4z"/><path d="M20 5.5h-3.5A3.5 3.5 0 0 0 13 9v10a3 3 0 0 1 3-3h4z"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="12.5" height="13" rx="3"/><path d="M15.5 10.5l5.5-3v9l-5.5-3z"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0 1 12 7.7a4.1 4.1 0 0 1 7.5 2.9C19.5 15.4 12 20 12 20z"/></svg>',
    cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="13" height="12" rx="3"/><path d="M7 4.5h11.5A2.5 2.5 0 0 1 21 7v9"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5h3l1.5-2h8l1.5 2h3v10h-17z"/><circle cx="12" cy="13" r="3.2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 19h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/></svg>',
    pill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-40 12 12)"/><path d="M9 9.2l6 5.6"/></svg>',
    family: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="8" r="3.2"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M2.8 19.5c0-3.1 2.6-5.2 5.7-5.2s5.7 2.1 5.7 5.2"/><path d="M15 14.6c3 0 5.2 1.8 5.2 4.9"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4 5.7 2 2 0 0 1 6 3.5z"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1.3-3.8A7.6 7.6 0 1 1 8.3 18.5z"/><path d="M9 9.5c.4 2.4 2.1 4.1 4.5 4.5l1-1.4 1.7.8c-.2 1.2-1.3 2-2.5 1.9-3-.3-5.3-2.6-5.6-5.6-.1-1.2.7-2.3 1.9-2.5l.8 1.7z"/></svg>',
    sos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 4v9"/><path d="M12 17.5v.3"/><circle cx="12" cy="12" r="9"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5.5l10 6.5-10 6.5z"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M9 12.5h7M9 16h5"/></svg>'
  };

  function icon(name) { return ICON[name] || ""; }

  /* ---------------- الهيدر والشاشة ---------------- */

  function head(title, sub, back) {
    if (!ctx.topbar) return;
    ctx.topbar.innerHTML =
      '<a class="round-btn" href="' + (back || "#/skills") + '" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>' + title + "</b>" + (sub ? "<span>" + sub + "</span>" : "") + "</div>" +
      '<button class="round-btn" id="sk-menu" aria-label="القائمة">' + ICON.menu + "</button>";
    var b = $("#sk-menu");
    if (b) b.addEventListener("click", function () { if (ctx.openMenu) ctx.openMenu(); });
    if (ctx.composer) ctx.composer.hidden = true;
  }

  function screen(html) {
    if (!ctx.view) return;
    ctx.view.innerHTML = '<div class="sk-wrap">' + html + "</div>";
  }

  function toast(msg) { ctx.toast(msg); }

  function esc(s) { return ctx.esc(s); }

  /* ---------------- الموديل ---------------- */

  function askModel(opts) {
    var L = window.MunjizLLM;
    if (window.AeonGuest && !window.AeonGuest.allow()) return Promise.reject(new Error("guest_limit"));
    if (!L || !L.skill) return Promise.reject(new Error("model_unavailable"));
    return L.skill({
      system: opts.system,
      user: opts.user,
      images: opts.images || [],
      maxTokens: opts.maxTokens || 1200,
      onDelta: opts.onDelta
    });
  }

  function modelErrorText(e) {
    var m = (e && (e.userMessage || e.message)) || "";
    if (/guest_limit/.test(m)) return "انتهى حدّ اليوم في جلسة الضيف. أنشئ حسابًا من شاشة الحساب لتكمل بلا حد.";
    if (/model_unavailable/.test(m)) return "خدمة النموذج غير متاحة الآن. حدّث الصفحة وحاول مجددًا.";
    if (/stopped/.test(m)) return "توقف الطلب.";
    if (m && m.length < 160 && !/^HTTP|skill_failed|attach_failed/.test(m)) return m;
    return "تعذّر الوصول إلى الموديل الآن. تحقّق من الاتصال وجرّب مرة أخرى.";
  }

  // نص JSON من رد الموديل: نشيل الأغلفة وناخد أول كائن متوازن
  function pickJSON(text) {
    var s = String(text || "").replace(/```json/gi, "").replace(/```/g, "").trim();
    var start = s.indexOf("{");
    if (start < 0) return null;
    var depth = 0, inStr = false, esc2 = false;
    for (var i = start; i < s.length; i++) {
      var c = s[i];
      if (inStr) {
        if (esc2) { esc2 = false; continue; }
        if (c === "\\") { esc2 = true; continue; }
        if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; continue; }
      if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(s.slice(start, i + 1)); } catch (e) { return null; }
        }
      }
    }
    return null;
  }

  function askJSON(system, user, maxTokens, images) {
    var sys = system + "\nأخرج JSON صحيحًا فقط، بلا أي شرح أو نص قبله أو بعده.";
    return askModel({ system: sys, user: user, maxTokens: maxTokens || 1600, images: images })
      .then(function (r) {
        var obj = pickJSON(r.text);
        if (obj) return obj;
        return askModel({
          system: sys,
          user: user + "\n\nملاحظة: الإخراج السابق لم يكن JSON صحيحًا. أعد الإخراج الآن كـ JSON فقط.",
          maxTokens: maxTokens || 1600,
          images: images
        }).then(function (r2) {
          var o2 = pickJSON(r2.text);
          if (o2) return o2;
          throw new Error("json_failed");
        });
      });
  }

  /* ---------------- الصوت ---------------- */

  var synth = window.speechSynthesis || null;
  var arVoice = null;
  function pickVoice() {
    if (!synth) return;
    var voices = synth.getVoices() || [];
    var ar = voices.filter(function (v) { return /^ar/i.test(v.lang || ""); });
    arVoice = ar.find(function (v) { return /ar[-_]EG/i.test(v.lang); }) || ar[0] || null;
  }
  if (synth) {
    pickVoice();
    synth.onvoiceschanged = pickVoice;
  }
  function speak(text, rate) {
    try { if (window.MunjizStore && window.MunjizStore.settings().voiceReply === false) return; } catch (e) {}
    if (window.AeonVoice) { try { window.AeonVoice.speak(text); return; } catch (e) {} }
    if (!synth) return;
    var clean = String(text || "").replace(/[*_#`>|]/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return;
    try { synth.cancel(); } catch (e) {}
    var chunks = clean.match(/[^.!?؟\n]+[.!?؟\n]?/g) || [clean];
    chunks.forEach(function (chunk) {
      var u = new SpeechSynthesisUtterance(chunk.trim());
      u.lang = arVoice ? arVoice.lang : "ar-EG";
      if (arVoice) u.voice = arVoice;
      u.rate = rate || 0.95;
      u.pitch = 1;
      synth.speak(u);
    });
  }
  function stopSpeak() { if (synth) { try { synth.cancel(); } catch (e) {} } }

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  /* ---------------- إذن الميكروفون والكاميرا ----------------
     بنسأل الجهاز وقت الحاجة بالظبط، ولو المستخدم رفض بنوريه حالة
     واضحة وزرار يرجّعه للإعدادات بدل ما يفشل بصمت. */

  function permState(name) {
    return new Promise(function (resolve) {
      try {
        if (!navigator.permissions || !navigator.permissions.query) return resolve("unknown");
        navigator.permissions.query({ name: name }).then(function (st) {
          resolve(st && st.state ? st.state : "unknown");
        }).catch(function () { resolve("unknown"); });
      } catch (e) { resolve("unknown"); }
    });
  }

  function askDevice(kind) {
    return new Promise(function (resolve, reject) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return reject({ code: "unsupported" });
      }
      var constraints = kind === "mic" ? { audio: true } : { video: { facingMode: "environment" } };
      navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        resolve(true);
      }).catch(function (e) {
        var n = String((e && e.name) || "");
        reject({
          code: /NotAllowed|Security|Permission/i.test(n) ? "denied"
            : /NotFound/i.test(n) ? "missing"
            : /NotReadable|TrackStart|Abort/i.test(n) ? "busy" : "error",
          name: n
        });
      });
    });
  }

  var PERM_TEXT = {
    mic: { t: "الميكروفون", d: "لتحدث إيون بصوتك" },
    camera: { t: "الكاميرا", d: "لتصوير صفحة الكتاب" }
  };

  function permCardHTML(kind, code) {
    var w = PERM_TEXT[kind] || PERM_TEXT.mic;
    var title, body;
    if (code === "unsupported") {
      title = "لا يصل هذا الجهاز إلى " + w.t;
      body = "لا يستطيع إيون الوصول إلى " + w.t + " على هذا الجهاز. اكتب بدلًا من التحدث، أو حاول من جهاز آخر.";
    } else if (code === "missing") {
      title = "لم نجد " + w.t;
      body = "لا يجد الجهاز " + w.t + " متاحة. وصّل واحدة أو حاول من جهاز آخر.";
    } else if (code === "busy") {
      title = w.t + " مشغولة";
      body = "يستخدم تطبيق آخر " + w.t + " الآن. أغلقه وحاول مجددًا.";
    } else {
      title = "إذن " + w.t + " مغلق";
      body = "رفضت الإذن من قبل، فلن يستطيع إيون استخدام " + w.t + " وحده. افتحه من إعدادات الجهاز ثم اضغط «حاول مجددًا».";
    }
    return '<div class="sk-perm">' +
      "<b>" + esc(title) + "</b>" +
      "<p>" + esc(body) + "</p>" +
      (code === "denied"
        ? '<div class="sk-perm-steps">' +
          "<b>أندرويد:</b> الإعدادات ← التطبيقات ← إيون ← الأذونات ← " + w.t + " ← اسمح، ثم عد إلى هنا." +
          "<br><b>آيفون:</b> الإعدادات ← إيون ← " + w.t + " ← اسمح." +
          "</div>"
        : "") +
      '<div class="sk-row">' +
      (code !== "unsupported" ? '<button class="sk-btn small" data-perm-retry="' + kind + '">حاول مجددًا</button>' : "") +
      '<button class="sk-btn small" data-perm-steps="' + kind + '">كيف أسمح؟</button>' +
      "</div></div>";
  }

  function wirePermCards() {
    $$("[data-perm-retry]").forEach(function (b) {
      b.addEventListener("click", function () {
        var kind = b.getAttribute("data-perm-retry");
        b.disabled = true;
        askDevice(kind).then(function () {
          toast("تم السماح ✓");
          var host = b.closest(".sk-perm");
          if (host) host.innerHTML = "<b>حسنًا، الإذن مفتوح الآن.</b><p>اضغط الزر مجددًا وأكمل.</p>";
        }).catch(function (err) {
          b.disabled = false;
          var host = b.closest(".sk-perm");
          if (host) host.outerHTML = permCardHTML(kind, err.code);
          wirePermCards();
        });
      });
    });
    $$("[data-perm-steps]").forEach(function (b) {
      b.addEventListener("click", function () {
        var host = b.closest(".sk-perm");
        var st = host && host.querySelector(".sk-perm-steps");
        if (st) { st.hidden = !st.hidden; return; }
        var w = PERM_TEXT[b.getAttribute("data-perm-steps")] || PERM_TEXT.mic;
        toast("من إعدادات الجهاز: التطبيقات ← إيون ← الأذونات ← " + w.t);
      });
    });
  }


  /* ---------------- ملفات ---------------- */

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  // صورة مضغوطة: أقصى بعد 1400px، JPEG بجودة تنزل لحد ما الحجم يبقى مناسب
  function shrinkImage(file) {
    return readAsDataUrl(file).then(function (raw) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          var max = 1400;
          var w = img.width, h = img.height;
          if (Math.max(w, h) > max) {
            var k = max / Math.max(w, h);
            w = Math.round(w * k); h = Math.round(h * k);
          }
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          var q = 0.85;
          var url = c.toDataURL("image/jpeg", q);
          while (url.length > 900000 && q > 0.4) { q -= 0.12; url = c.toDataURL("image/jpeg", q); }
          resolve(url);
        };
        img.onerror = function () { resolve(raw); };
        img.src = raw;
      });
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () { reject(new Error("cdn")); };
      document.head.appendChild(s);
    });
  }

  function pdfText(file) {
    var getLib = window.pdfjsLib
      ? Promise.resolve(window.pdfjsLib)
      : loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js").then(function () {
          try {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
              "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
          } catch (e) {}
          return window.pdfjsLib;
        });
    return getLib
      .then(function (lib) { return file.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; }); })
      .then(function (pdf) {
        var pages = Math.min(pdf.numPages, 20);
        var out = "";
        var chain = Promise.resolve();
        for (var i = 1; i <= pages; i++) {
          (function (n) {
            chain = chain.then(function () {
              return pdf.getPage(n).then(function (p) { return p.getTextContent(); }).then(function (tc) {
                out += tc.items.map(function (it) { return it.str; }).join(" ") + "\n\n";
              });
            });
          })(i);
        }
        return chain.then(function () { return out.trim().slice(0, 24000); });
      });
  }

  function readTextFile(file) {
    var name = (file.name || "").toLowerCase();
    if (/\.pdf$/.test(name)) return pdfText(file);
    if (/^image\//.test(file.type || "")) return Promise.resolve("");
    return file.text().then(function (t) { return String(t).slice(0, 24000); });
  }

  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { URL.revokeObjectURL(url); } catch (e) {}
        a.remove();
      }, 800);
    } catch (e) { toast("تعذّر التنزيل هنا"); }
  }

  /* ---------------- شاشة المهارات ---------------- */

  function renderIndex() {
    head("المهارات", "أربع مهارات جاهزة داخل إيون", "#/new");
    var tutorCount = load("tutor.history", []).length;
    var decks = load("cards.decks", []);
    var meds = load("rafiq.data", { meds: [], appts: [], family: [] });

    var items = [
      { id: "tutor", ic: "tutor", t: "المدرّس", d: "صوّر صفحة من كتابك أو اكتب سؤالك، فيشرح لك بالعربية ويعدّ لك أسئلة مراجعة.", s: tutorCount ? arNum(tutorCount) + " شرح محفوظ" : "" },
      { id: "video", ic: "video", t: "مترجم الفيديو", d: "فيديو أجنبي بالعربية: يحتاج نص الترجمة أو ملفها، ويخرج ترجمة مرتبة وملفًا تنزّله.", s: "" },
      { id: "rafiq", ic: "heart", t: "رفيق", d: "مساعد صوتي للكبار: يكلّمك ويسمعك، يذكّرك بالدوا والمواعيد، ويوصّلك بعيلتك.", s: meds.meds.length ? arNum(meds.meds.length) + " دواء مسجّل" : "" },
      { id: "cards", ic: "cards", t: "الكروت", d: "ارفع ملزمة أو محاضرة، فيعدّ لك بطاقات مراجعة وأسئلة تختبر نفسك بها.", s: decks.length ? arNum(decks.length) + " مجموعة" : "" }
    ];

    screen(
      '<p class="sk-lead">تعمل كل مهارة مستقلة، ويُحفظ كل ما تسجّله فيها على جهازك.</p>' +
      '<div class="sk-grid">' +
      items.map(function (it) {
        return '<a class="sk-card" href="#/skill/' + it.id + '">' +
          '<span class="ic">' + ICON[it.ic] + "</span>" +
          "<b>" + it.t + "</b>" +
          "<small>" + it.d + "</small>" +
          (it.s ? '<span class="sk-tag">' + it.s + "</span>" : "") +
          '<span class="go">افتح ›</span></a>';
      }).join("") +
      "</div>"
    );
  }

  /* ---------------- التوجيه ---------------- */

  function render(hash) {
    var m = /^#\/skill\/([a-z]+)/.exec(hash || "");
    var id = m ? m[1] : "";
    if (id === "tutor") return renderTutor();
    if (id === "video") return renderVideo();
    if (id === "rafiq") return renderRafiq();
    if (id === "cards") return renderCards();
    return renderIndex();
  }

  function stripHTML() {
    return '<div class="sk-strip">' +
      '<a href="#/skill/tutor">' + ICON.tutor + "المدرّس</a>" +
      '<a href="#/skill/video">' + ICON.video + "مترجم الفيديو</a>" +
      '<a href="#/skill/rafiq">' + ICON.heart + "رفيق</a>" +
      '<a href="#/skill/cards">' + ICON.cards + "الكروت</a>" +
      "</div>";
  }

  window.AeonSkills = {
    // شاشة الطوارئ بتتحط فوق الصفحة كلها؛ لو المستخدم ساب «رفيق» وهي
    // مفتوحة كانت تفضل تغطي التطبيق كله وما ينفعش يدوس أي حاجة.
    cleanup: function () {
      var ov = document.getElementById("rf-overlay");
      if (ov) ov.remove();
    },
    mount: function (c) {
      ctx.view = c.view;
      ctx.topbar = c.topbar;
      ctx.composer = c.composer;
      if (c.toast) ctx.toast = c.toast;
      if (c.esc) ctx.esc = c.esc;
      if (c.openMenu) ctx.openMenu = c.openMenu;
    },
    render: render,
    icon: icon,
    homeStrip: stripHTML
  };

  // أي انتقال لبره «رفيق» يشيل طبقة الطوارئ
  try {
    window.addEventListener("hashchange", function () {
      if (String(location.hash || "").indexOf("#/skill/rafiq") !== 0) {
        var ov = document.getElementById("rf-overlay");
        if (ov) ov.remove();
      }
    });
  } catch (e) {}

  /* الأجزاء التانية بتتضاف تحت: المدرّس، الفيديو، رفيق، الكروت */

  /* ================= المدرّس ================= */

  var tutorDraft = { mode: "photo", image: "", question: "", result: null, busy: false, followup: "", followupAnswer: "" };

  var TUTOR_SYS = [
    "أنت «المدرّس»، مدرّس عربي داخل تطبيق إيون. الطالب يرسل صورة صفحة من كتابه أو سؤالًا دراسيًا.",
    "اكتب بالعربية الفصحى فقط، بلغة واضحة تناسب مرحلته الدراسية، بلا لهجة عامية.",
    "اعتمد على ما في الصورة أو السؤال فعلًا. لو الصورة غير واضحة، قل ذلك في سطر واحد واسأله عن الصفحة بدقة.",
    "لا تخترع معلومات. لو المعلومة خارج المقرر، اذكرها باختصار وقل إنها إضافة.",
    "أخرج إجابتك بهذه العناوين بالضبط، وبهذا الترتيب، وبلا أي كلام قبلها أو بعدها:",
    "## الشرح",
    "(من ثلاثة إلى ستة أسطر تشرح الفكرة خطوة خطوة)",
    "## الفكرة الأساسية",
    "(سطر واحد)",
    "## مثال",
    "(مثال محلول قصير)",
    "## أسئلة المراجعة",
    "(من ثلاثة إلى خمسة أسئلة، كل سؤال في سطر يبدأ برقم، وبعده علامة | ثم الجواب المختصر)"
  ].join("\n");

  // أرقام عربية-هندية (١٢٣) → أرقام لاتينية، لأن الموديل بيستخدمها في الترقيم
  function toAsciiDigits(t) {
    return String(t || "").replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (c) {
      var code = c.charCodeAt(0);
      var base = code >= 0x06F0 ? 0x06F0 : 0x0660;
      return String(code - base);
    });
  }

  function parseQs(body) {
    body = toAsciiDigits(body);
    return String(body || "").split("\n").map(function (l) {
      var m = /^\s*(?:\d+\s*[).\-:|]|[-*•])\s*(.+)$/.exec(l);
      if (!m) return null;
      var t = m[1].trim().replace(/^[|\s]+/, "");
      if (!t) return null;
      var bar = t.split("|");
      if (bar.length > 1) return { q: bar[0].trim(), a: bar.slice(1).join("|").trim() };
      return { q: t, a: "" };
    }).filter(Boolean).slice(0, 8);
  }

  function parseTutor(text) {
    var out = { explain: "", key: "", example: "", qs: [] };
    var parts = String(text || "").split(/^\s*##\s*/m);
    parts.forEach(function (p) {
      var nl = p.indexOf("\n");
      var h = (nl < 0 ? p : p.slice(0, nl)).trim();
      var body = (nl < 0 ? "" : p.slice(nl + 1)).trim();
      if (/الشرح/.test(h)) out.explain = body;
      else if (/الفكرة/.test(h)) out.key = body;
      else if (/مثال/.test(h)) out.example = body;
      else if (/أسئلة|اسئلة/.test(h)) out.qs = parseQs(body);
    });
    if (!out.explain && !out.qs.length) out.explain = String(text || "").trim();
    return out;
  }

  function renderTutor() {
    head("المدرّس", "صوّر صفحة أو اسأل سؤالًا", "#/skills");
    var r = tutorDraft.result;
    var html = '<p class="sk-lead">صوّر صفحة من الكتاب، أو اكتب سؤالك، فيخرج لك شرح مبسّط وأسئلة مراجعة.</p>';

    html += '<div class="seg" id="tt-mode">' +
      '<button data-mode="photo" class="' + (tutorDraft.mode === "photo" ? "on" : "") + '">صورة صفحة</button>' +
      '<button data-mode="text" class="' + (tutorDraft.mode === "text" ? "on" : "") + '">سؤال مكتوب</button>' +
      "</div>";

    html += '<div class="sk-sec" id="tt-photo" ' + (tutorDraft.mode === "photo" ? "" : "hidden") + ">";
    if (tutorDraft.image) {
      html += '<div class="sk-photo"><img src="' + tutorDraft.image + '" alt="صفحة الكتاب">' +
        '<button id="tt-clear">تغيير الصورة</button></div>';
    } else {
      html += '<div class="sk-row" style="margin-top:0">' +
        '<button class="sk-pick" id="tt-cam">' + ICON.camera + "صوّر الصفحة</button>" +
        '<button class="sk-pick" id="tt-pick">' + "اختر من الصور</button></div>" +
        '<p class="hint" style="margin-top:8px;color:var(--dim);font-size:11.5px">صوّر الصفحة كاملة في إضاءة جيدة، واجعلها واضحة.</p>' +
        '<div id="tt-perm"></div>';
    }
    html += "</div>";

    html += '<div class="sk-sec" id="tt-text" ' + (tutorDraft.mode === "text" ? "" : "hidden") + ">" +
      '<div class="field"><label>سؤالك</label>' +
      '<textarea id="tt-q" placeholder="مثال: اشرح لي قانون أوم، أو: ما الفرق بين الخلية النباتية والحيوانية؟">' + esc(tutorDraft.question) + "</textarea></div></div>";

    html += '<div class="sk-row"><button class="sk-btn primary" id="tt-go"' + (tutorDraft.busy ? " disabled" : "") + ">" +
      (tutorDraft.busy ? '<span class="sk-spin"></span> جارٍ الشرح…' : "اشرح لي") + "</button></div>";
    html += '<div id="tt-out"></div>';

    if (r) html += tutorResultHTML(r);

    var hist = load("tutor.history", []);
    if (hist.length) {
      html += '<div class="sk-sec"><h3>شرحاتك السابقة</h3>' +
        hist.slice(0, 5).map(function (h, i) {
          return '<button class="sk-hist" data-hist="' + i + '" style="display:block;width:100%;text-align:right;background:none">' +
            esc(h.title) + "<small>" + esc(h.when) + "</small></button>";
        }).join("") + "</div>";
    }

    screen(html);
    wireTutor();
  }

  function tutorResultHTML(r) {
    var h = '<div class="sk-sec"><h3>الشرح</h3><div class="sk-note">' + esc(r.explain) + "</div></div>";
    if (r.key) h += '<div class="sk-sec"><h3>الفكرة الأساسية</h3><div class="sk-note">' + esc(r.key) + "</div></div>";
    if (r.example) h += '<div class="sk-sec"><h3>مثال محلول</h3><div class="sk-note">' + esc(r.example) + "</div></div>";
    if (r.qs && r.qs.length) {
      h += '<div class="sk-sec"><h3>أسئلة المراجعة</h3>' +
        r.qs.map(function (q, i) {
          return '<div class="sk-qa" data-qa="' + i + '">' +
            "<p>" + arNum(i + 1) + ". " + esc(q.q) + "</p>" +
            (q.a ? '<div class="ans">' + esc(q.a) + "</div><button data-reveal=" + i + ">أظهر الجواب</button>" : "") +
            "</div>";
        }).join("") + "</div>";
    }
    h += '<div class="sk-row">' +
      '<button class="sk-btn small" id="tt-speak">' + ICON.speaker + "اسمع الشرح</button>" +
      '<button class="sk-btn small" id="tt-reset">' + ICON.plus + "شرح جديد</button>" +
      "</div>";
    h += '<div class="sk-sec"><h3>اسأل سؤالًا عن الشرح</h3>' +
      '<div class="field"><textarea id="tt-follow" placeholder="مثال: وضّح لي هذا المثال مجددًا، أو: ما الفرق بين هذا وما درسناه من قبل؟">' + esc(tutorDraft.followup) + "</textarea></div>" +
      '<div class="sk-row"><button class="sk-btn primary" id="tt-follow-go">اسأل</button></div>' +
      '<div id="tt-follow-out">' + (tutorDraft.followupAnswer ? '<div class="sk-note">' + esc(tutorDraft.followupAnswer) + "</div>" : "") + "</div></div>";
    return h;
  }

  function wireTutor() {
    var seg = $("#tt-mode");
    if (seg) {
      $$("button", seg).forEach(function (b) {
        b.addEventListener("click", function () {
          tutorDraft.mode = b.dataset.mode;
          $$("button", seg).forEach(function (x) { x.classList.toggle("on", x === b); });
          var ph = $("#tt-photo"), tx = $("#tt-text");
          if (ph) ph.hidden = tutorDraft.mode !== "photo";
          if (tx) tx.hidden = tutorDraft.mode !== "text";
        });
      });
    }

    function openPicker(useCamera) {
      var inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      if (useCamera) inp.setAttribute("capture", "environment");
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        toast("أجهّز الصورة…");
        shrinkImage(f).then(function (url) {
          tutorDraft.image = url;
          renderTutor();
        }).catch(function () { toast("تعذّر قراءة الصورة"); });
      };
      inp.click();
    }

    var cam = $("#tt-cam");
    if (cam) {
      cam.addEventListener("click", function () {
        var host = $("#tt-perm");
        if (host) host.innerHTML = "";
        askDevice("camera").then(function () {
          openPicker(true);
        }).catch(function (err) {
          if (host) { host.innerHTML = permCardHTML("camera", err.code); wirePermCards(); }
          if (err.code === "unsupported") openPicker(true);
        });
      });
    }

    var pick = $("#tt-pick");
    if (pick) {
      pick.addEventListener("click", function () {
        var inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.onchange = function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          toast("أجهّز الصورة…");
          shrinkImage(f).then(function (url) {
            tutorDraft.image = url;
            renderTutor();
          }).catch(function () { toast("تعذّر قراءة الصورة"); });
        };
        inp.click();
      });
    }
    var clr = $("#tt-clear");
    if (clr) {
      clr.addEventListener("click", function () { tutorDraft.image = ""; renderTutor(); });
    }

    var q = $("#tt-q");
    if (q) q.addEventListener("input", function () { tutorDraft.question = q.value; });

    var go = $("#tt-go");
    if (go) go.addEventListener("click", runTutor);

    var sp = $("#tt-speak");
    if (sp) sp.addEventListener("click", function () {
      var r = tutorDraft.result;
      if (!r) return;
      speak([r.explain, r.key, r.example].filter(Boolean).join(". "), 0.95);
    });

    var rs = $("#tt-reset");
    if (rs) rs.addEventListener("click", function () {
      tutorDraft = { mode: "photo", image: "", question: "", result: null, busy: false, followup: "", followupAnswer: "" };
      renderTutor();
    });

    $$("[data-reveal]").forEach(function (b) {
      b.addEventListener("click", function () {
        var card = b.closest(".sk-qa");
        if (!card) return;
        card.classList.toggle("open");
        b.textContent = card.classList.contains("open") ? "أخفِ الجواب" : "أظهر الجواب";
      });
    });

    var fol = $("#tt-follow");
    if (fol) fol.addEventListener("input", function () { tutorDraft.followup = fol.value; });

    var fgo = $("#tt-follow-go");
    if (fgo) fgo.addEventListener("click", runTutorFollowup);

    $$("[data-hist]").forEach(function (b) {
      b.addEventListener("click", function () {
        var hist = load("tutor.history", []);
        var item = hist[Number(b.dataset.hist)];
        if (!item) return;
        tutorDraft.result = item.result;
        tutorDraft.followupAnswer = "";
        renderTutor();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  function tutorTitle(question, hasImage) {
    var t = String(question || "").trim();
    if (t) return t.length > 60 ? t.slice(0, 60) + "…" : t;
    return hasImage ? "شرح صورة من الكتاب" : "شرح";
  }

  function runTutor() {
    if (tutorDraft.busy) return;
    var q = String(tutorDraft.question || "").trim();
    var img = tutorDraft.image;
    if (!q && !img) { toast("صوّر صفحة أو اكتب سؤالك أولًا"); return; }

    tutorDraft.busy = true;
    var out = $("#tt-out");
    if (out) out.innerHTML = "";
    var go = $("#tt-go");
    if (go) { go.disabled = true; go.innerHTML = '<span class="sk-spin"></span> جارٍ الشرح…'; }

    var user = q
      ? "سؤال الطالب: " + q + (img ? "\n\nوفي الصورة صفحة من كتابه، اشرحها مع سؤاله." : "")
      : "هذه صفحة من كتاب الطالب. اشرحها كما في التعليمات.";

    askModel({
      system: TUTOR_SYS,
      user: user,
      images: img ? [img] : [],
      maxTokens: 1500
    }).then(function (res) {
      var parsed = parseTutor(res.text);
      if (parsed.qs.length) return parsed;
      // الموديل ساب قسم الأسئلة: نطلبه لوحده
      return askModel({
        system: "أنت «المدرّس». من الشرح التالي اكتب خمسة أسئلة مراجعة قصيرة مع جوابها بالعربية الفصحى. كل سؤال في سطر يبدأ برقم، وبعده علامة | ثم الجواب. بلا أي كلام آخر.",
        user: parsed.explain.slice(0, 4000),
        maxTokens: 700
      }).then(function (r2) {
        parsed.qs = parseQs(r2.text);
        return parsed;
      }).catch(function () { return parsed; });
    }).then(function (parsed) {
      tutorDraft.result = parsed;
      tutorDraft.busy = false;
      var hist = load("tutor.history", []);
      hist.unshift({
        id: uid(),
        title: tutorTitle(q, !!img),
        when: new Date().toLocaleString("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }),
        result: parsed
      });
      save("tutor.history", hist.slice(0, 20));
      renderTutor();
    }).catch(function (e) {
      tutorDraft.busy = false;
      if (out) out.innerHTML = '<p class="sk-err">' + esc(modelErrorText(e)) + "</p>";
      var g = $("#tt-go");
      if (g) { g.disabled = false; g.textContent = "اشرح لي"; }
    });
  }

  function runTutorFollowup() {
    var r = tutorDraft.result;
    var q = String(tutorDraft.followup || "").trim();
    if (!r) return;
    if (!q) { toast("اكتب سؤالك أولًا"); return; }
    var box = $("#tt-follow-out");
    if (box) box.innerHTML = '<div class="sk-load"><span class="sk-spin"></span> أفكر في السؤال…</div>';
    var context = "الشرح السابق:\n" + r.explain + (r.key ? "\n\nالفكرة الأساسية: " + r.key : "");
    askModel({
      system: "أنت «المدرّس» داخل تطبيق إيون. الطالب يسأل عن شرح سبق أن قدّمته له. أجب بالعربية الفصحى في خمسة أسطر كحد أقصى، بلا عناوين ولا ماركداون، واعتمد على الشرح السابق.",
      user: context + "\n\nسؤال الطالب: " + q,
      maxTokens: 700
    }).then(function (res) {
      tutorDraft.followupAnswer = res.text;
      if (box) box.innerHTML = '<div class="sk-note">' + esc(res.text) + "</div>";
    }).catch(function (e) {
      if (box) box.innerHTML = '<p class="sk-err">' + esc(modelErrorText(e)) + "</p>";
    });
  }

  /* ================= مترجم الفيديو ================= */

  var videoState = null;

  function videoLoad() {
    if (videoState) return videoState;
    var saved = load("video.last", null);
    videoState = {
      url: (saved && saved.url) || "",
      title: (saved && saved.title) || "",
      cues: (saved && saved.cues) || [],
      raw: (saved && saved.raw) || "",
      busy: false,
      progress: "",
      err: ""
    };
    return videoState;
  }

  function ytId(url) {
    var m = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(String(url || ""));
    return m ? m[1] : "";
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function srtTime(sec) {
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = Math.floor(sec % 60);
    var ms = Math.round((sec - Math.floor(sec)) * 1000);
    if (ms === 1000) { ms = 0; s += 1; }
    return pad2(h) + ":" + pad2(m) + ":" + pad2(s) + "," + String(ms).padStart(3, "0");
  }

  function clock(sec) {
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return pad2(m) + ":" + pad2(s);
  }

  var SUB_TIME = /(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})/;

  // قراءة الترجمة سطرًا سطرًا: ملف .srt عادي فيه كذا كيوة، وبعض الملفات
  // بتحط سطر فاضي بينهم وبعضها لأ، فالتقسيم على السطور الفاضية كان بيخلط
  // الكيوات في كيوة واحدة.
  function parseSubs(text) {
    var t = String(text || "").replace(/\r/g, "").replace(/^\uFEFF/, "");
    if (!/-->/.test(t)) return [];
    var lines = t.split("\n");
    var cues = [], cur = null;

    function push() {
      if (!cur) return;
      cur.text = String(cur.text || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (cur.text) cues.push(cur);
      cur = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var m = SUB_TIME.exec(raw);
      if (m) {
        push();
        cur = {
          start: +m[1] * 3600 + +m[2] * 60 + +m[3] + (+m[4]) / 1000,
          end: +m[5] * 3600 + +m[6] * 60 + +m[7] + (+m[8]) / 1000,
          text: "",
          ar: ""
        };
        continue;
      }
      var line = raw.trim();
      if (!line) continue;
      if (!cur) continue;                      // WEBVTT أو NOTE قبل أول كيوة
      // رقم الكيوة اللي قبل التوقيت بس هو اللي بيتشال، مش أي رقم
      if (/^\d+$/.test(line)) {
        var nxt = "";
        for (var k = i + 1; k < lines.length; k++) { if (lines[k].trim()) { nxt = lines[k]; break; } }
        if (SUB_TIME.test(nxt)) continue;
      }
      cur.text += (cur.text ? " " : "") + line;
    }
    push();
    return cues;
  }

  function plainCues(text) {
    return String(text || "")
      .split(/\n\s*\n|\n/)
      .map(function (s) { return s.replace(/\s+/g, " ").trim(); })
      .filter(function (s) { return s.length > 1; })
      .map(function (s) { return { start: null, end: null, text: s, ar: "" }; });
  }

  function toSrt(cues) {
    return cues.map(function (c, i) {
      return (i + 1) + "\n" + srtTime(c.start || 0) + " --> " + srtTime(c.end || (c.start || 0) + 3) + "\n" + (c.ar || "") + "\n";
    }).join("\n");
  }

  var TR_SYS = [
    "أنت مترجم محترف من الإنجليزية إلى العربية الفصحى داخل تطبيق إيون.",
    "المستخدم يرسل أسطر ترجمة فيديو مرقّمة. ترجم كل سطر إلى العربية الفصحى بأمانة وبأسلوب طبيعي مسموع.",
    "قواعد:",
    "1) سطر واحد في الخرج لكل سطر في الدخل، بنفس الرقم.",
    "2) الصيغة: الرقم ثم | ثم الترجمة. لا تكتب أي شيء آخر.",
    "3) لا تدمج سطرين ولا تحذف سطرًا، ولا تترجم الأرقام نفسها.",
    "4) لو كان السطر ناقصًا أو غير مفهوم، ترجم أقرب معنى ممكن بدل تركه فارغًا.",
    "5) لا شرح ولا حواشي ولا أقواس تفسيرية."
  ].join("\n");

  function parseNumbered(text, n) {
    var map = {};
    String(toAsciiDigits(text) || "").split("\n").forEach(function (l) {
      var m = /^\s*(\d+)\s*[|.)\-:]\s*(.+)$/.exec(l);
      if (m) {
        var i = +m[1];
        if (!map[i]) map[i] = m[2].replace(/^\s*["«]|["»]\s*$/g, "").trim();
      }
    });
    var out = [];
    for (var i = 1; i <= n; i++) out.push(map[i] || "");
    return out;
  }

  function renderVideo() {
    head("مترجم الفيديو", "فيديو أجنبي بالعربية", "#/skills");
    var v = videoLoad();
    var yid = ytId(v.url);

    var html = '<p class="sk-lead">رابط الفيديو وحده لا يكفي: ألصق نص الترجمة أو ارفع ملفها (srt / vtt)، فيخرج لك نص عربي مرتب وملف ترجمة تنزّله.</p>';

    html += '<div class="field"><label>رابط الفيديو</label>' +
      '<input id="vd-url" dir="ltr" placeholder="https://www.youtube.com/watch?v=…" value="' + esc(v.url) + '"></div>' +
      '<div class="sk-row"><button class="sk-btn" id="vd-open">افتح الفيديو</button>' +
      (v.url ? '<a class="sk-btn small" href="' + esc(v.url) + '" target="_blank" rel="noopener">فتح في تبويب</a>' : "") +
      "</div>";

    if (yid) {
      html += '<div class="sk-video" style="margin-top:16px"><iframe id="vd-frame" src="https://www.youtube.com/embed/' +
        yid + '?enablejsapi=1&rel=0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>';
    }

    html += '<div class="sk-sec"><h3>نص الفيديو أو ملف الترجمة</h3>' +
      '<p class="hint" style="color:var(--dim);font-size:11.5px;line-height:1.8;margin:0 0 8px">' +
      "من يوتيوب: اضغط <b>CC</b> أسفل الفيديو ← الترجمة ← تنزيل، وارفع الملف هنا. وإن لم يوجد ملف، فألصق نص الترجمة مباشرة." +
      "</p>" +
      '<div class="field"><textarea id="vd-text" dir="ltr" placeholder="ألصق نص الترجمة أو محتوى ملف الترجمة (srt / vtt)…">' + esc(v.raw) + "</textarea></div>" +
      '<div class="sk-row">' +
      '<button class="sk-btn small" id="vd-file">' + ICON.file + "ارفع ملف ترجمة</button>" +
      '<button class="sk-btn primary" id="vd-go"' + (v.busy ? " disabled" : "") + ">" +
      (v.busy ? '<span class="sk-spin"></span> جارٍ الترجمة…' : "ترجم إلى العربية") + "</button></div>" +
      '<div id="vd-prog">' + (v.progress ? '<div class="sk-load"><span class="sk-spin"></span> ' + esc(v.progress) + "</div>" : "") + "</div>" +
      (v.err ? '<p class="sk-err">' + esc(v.err) + "</p>" : "") +
      "</div>";

    if (v.cues.length) {
      var done = v.cues.filter(function (c) { return c.ar; }).length;
      html += '<div class="sk-sec"><h3>الترجمة</h3>' +
        '<div class="fc-bar"><span>' + arNum(done) + " من " + arNum(v.cues.length) + " سطر مترجم</span>" +
        '<span>' + (ytId(v.url) ? "اضغط أي سطر يوصلك له في الفيديو" : "") + "</span></div>" +
        '<div class="sk-row" style="margin-top:0;margin-bottom:12px">' +
        (done ? '<button class="sk-btn small" id="vd-srt">' + ICON.down + "تنزيل ملف الترجمة</button>" : "") +
        (done ? '<button class="sk-btn small" id="vd-listen">' + ICON.speaker + "استمع للترجمة</button>" : "") +
        '<button class="sk-btn small" id="vd-copy">نسخ النص</button>' +
        "</div>" +
        '<div class="sk-cues">' +
        v.cues.map(function (c, i) {
          return '<button class="sk-cue" data-cue="' + i + '">' +
            (c.start != null ? "<time>" + clock(c.start) + "</time>" : "") +
            '<span class="tx">' + esc(c.ar || c.text) + (c.ar ? "<i>" + esc(c.text) + "</i>" : "") + "</span></button>";
        }).join("") +
        "</div></div>";
    }

    screen(html);
    wireVideo();
  }

  function wireVideo() {
    var v = videoLoad();
    var urlEl = $("#vd-url");
    if (urlEl) urlEl.addEventListener("input", function () { v.url = urlEl.value.trim(); });

    var openBtn = $("#vd-open");
    if (openBtn) openBtn.addEventListener("click", function () {
      v.url = String((urlEl && urlEl.value) || "").trim();
      if (!v.url) { toast("ضع رابط الفيديو أولًا"); return; }
      save("video.last", { url: v.url, title: v.title, cues: v.cues, raw: v.raw });
      renderVideo();
    });

    var ta = $("#vd-text");
    if (ta) ta.addEventListener("input", function () { v.raw = ta.value; });

    var fileBtn = $("#vd-file");
    if (fileBtn) fileBtn.addEventListener("click", function () {
      var inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ".srt,.vtt,.txt,text/plain";
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        f.text().then(function (t) {
          v.raw = String(t).slice(0, 120000);
          var parsed = parseSubs(v.raw);
          if (parsed.length) {
            v.cues = parsed;
            toast("قرأت " + arNum(parsed.length) + " سطر ترجمة");
          } else {
            toast("قُرئ الملف نصًا عاديًا");
          }
          renderVideo();
        }).catch(function () { toast("تعذّر قراءة الملف"); });
      };
      inp.click();
    });

    var go = $("#vd-go");
    if (go) go.addEventListener("click", runTranslate);

    $$("[data-cue]").forEach(function (b) {
      b.addEventListener("click", function () {
        var c = v.cues[Number(b.dataset.cue)];
        if (!c || c.start == null) return;
        seekVideo(c.start);
        $$("[data-cue]").forEach(function (x) { x.classList.toggle("on", x === b); });
      });
    });

    var srtBtn = $("#vd-srt");
    if (srtBtn) srtBtn.addEventListener("click", function () {
      download("aeon-tarjama.srt", toSrt(v.cues), "application/x-subrip;charset=utf-8");
    });

    var cp = $("#vd-copy");
    if (cp) cp.addEventListener("click", function () {
      var txt = v.cues.map(function (c) { return c.ar || c.text; }).join("\n");
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast("نُسخ النص"); });
      else toast("النسخ غير متاح هنا");
    });

    var ls = $("#vd-listen");
    if (ls) ls.addEventListener("click", function () {
      speak(v.cues.map(function (c) { return c.ar || ""; }).filter(Boolean).join(". "), 0.95);
    });
  }

  function seekVideo(sec) {
    var f = $("#vd-frame");
    if (!f || !f.contentWindow) return;
    try {
      f.contentWindow.postMessage(JSON.stringify({ event: "command", func: "seekTo", args: [Math.max(0, sec - 0.3), true] }), "*");
      f.contentWindow.postMessage(JSON.stringify({ event: "command", func: "playVideo", args: [] }), "*");
    } catch (e) {}
  }

  function runTranslate() {
    var v = videoLoad();
    if (v.busy) return;
    // النص المكتوب في الصندوق هو المصدر: كان بيتقرأ من التخزين وحده،
    // فلما المستخدم يلصق نصًا ويضغط «ترجم» يقول له «ألصق النص أولًا».
    var taNow = $("#vd-text");
    if (taNow) v.raw = taNow.value;
    var urlNow = $("#vd-url");
    if (urlNow) v.url = String(urlNow.value || "").trim();
    var raw = String(v.raw || "").trim();
    if (!raw) { toast("ألصق نص الترجمة أو ارفع ملفها أولًا"); return; }

    var cues = parseSubs(raw);
    if (!cues.length) cues = plainCues(raw);
    if (!cues.length) { toast("لم أجد نصًا في المدخل"); return; }
    if (cues.length > 600) cues = cues.slice(0, 600);

    v.cues = cues;
    v.busy = true;
    v.err = "";
    v.progress = "أبدأ الترجمة…";
    renderVideo();

    var CH = 14;
    var i = 0;

    function step() {
      if (i >= cues.length) return Promise.resolve();
      var part = cues.slice(i, i + CH);
      var numbered = part.map(function (c, k) { return (k + 1) + ". " + c.text; }).join("\n");
      var from = i + 1, to = Math.min(cues.length, i + CH);
      v.progress = "أترجم الأسطر " + arNum(from) + "–" + arNum(to) + " من " + arNum(cues.length) + "…";
      var prog = $("#vd-prog");
      if (prog) prog.innerHTML = '<div class="sk-load"><span class="sk-spin"></span> ' + esc(v.progress) + "</div>";

      return askModel({ system: TR_SYS, user: numbered, maxTokens: 1600 }).then(function (res) {
        var lines = parseNumbered(res.text, part.length);
        var missing = 0;
        lines.forEach(function (t, k) {
          if (t) part[k].ar = t;
          else missing++;
        });
        if (missing === part.length) {
          // الموديل خرج عن الصيغة: ترجمة سطر سطر في نداء واحد بسيط
          return askModel({
            system: "ترجم إلى العربية الفصحى فقط. أخرج الترجمة وحدها بلا شرح.",
            user: part.map(function (c) { return c.text; }).join("\n"),
            maxTokens: 1600
          }).then(function (r2) {
            var ls = String(r2.text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
            ls.forEach(function (t, k) { if (part[k] && t) part[k].ar = t.replace(/^\d+\s*[|.)\-:]\s*/, ""); });
          });
        }
        i += CH;
        save("video.last", { url: v.url, title: v.title, cues: v.cues, raw: v.raw });
        return step();
      });
    }

    step().then(function () {
      v.busy = false;
      v.progress = "";
      save("video.last", { url: v.url, title: v.title, cues: v.cues, raw: v.raw });
      renderVideo();
      toast("تمت الترجمة");
    }).catch(function (e) {
      v.busy = false;
      v.progress = "";
      v.err = modelErrorText(e);
      save("video.last", { url: v.url, title: v.title, cues: v.cues, raw: v.raw });
      renderVideo();
    });
  }

  /* ================= رفيق ================= */

  var rfData = null;
  var rfListening = false;
  var rfBubble = { you: "", me: "" };
  var rfForm = "";          // "" | "med" | "appt" | "family"
  var rfTimer = null;

  function rfLoad() {
    if (rfData) return rfData;
    var d = load("rafiq.data", null) || {};
    rfData = {
      name: d.name || "",
      family: Array.isArray(d.family) ? d.family : [],
      meds: Array.isArray(d.meds) ? d.meds : [],
      appts: Array.isArray(d.appts) ? d.appts : [],
      taken: d.taken || {},
      snooze: d.snooze || {},
      alerted: d.alerted || {},
      sound: d.sound !== false
    };
    return rfData;
  }
  function rfSave() { if (rfData) save("rafiq.data", rfData); }

  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function hhmm(d) { d = d || new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function minutesOf(t) { var p = String(t || "00:00").split(":"); return (+p[0]) * 60 + (+(p[1] || 0)); }

  function timeWords(t) {
    var p = String(t || "").split(":");
    var h = +p[0] || 0, m = +p[1] || 0;
    var part = h < 12 ? "صباحًا" : h < 17 ? "ظهرًا" : h < 20 ? "مساءً" : "ليلًا";
    var h12 = h % 12 || 12;
    return "الساعة " + arNum(h12) + ":" + arNum(pad(m)) + " " + part;
  }

  var AR_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  var AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

  function dateWords(iso) {
    if (!iso) return "";
    var d = new Date(iso + "T00:00:00");
    if (isNaN(d.getTime())) return iso;
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var diff = Math.round((d - today) / 86400000);
    var base = AR_DAYS[d.getDay()] + " " + arNum(d.getDate()) + " " + AR_MONTHS[d.getMonth()];
    if (diff === 0) return "اليوم، " + base;
    if (diff === 1) return "غدًا، " + base;
    return base;
  }

  function todayDoses() {
    var d = rfLoad();
    var key = dayKey();
    var out = [];
    d.meds.forEach(function (m) {
      (m.times || []).forEach(function (t) {
        out.push({ med: m, time: t, taken: !!(d.taken[key + " " + m.id + " " + t]), key: key + " " + m.id + " " + t });
      });
    });
    out.sort(function (a, b) { return minutesOf(a.time) - minutesOf(b.time); });
    return out;
  }

  function nextDose() {
    var nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    var left = todayDoses().filter(function (d) { return !d.taken; });
    var up = left.filter(function (d) { return minutesOf(d.time) >= nowMin - 5; });
    return up[0] || left[left.length - 1] || null;
  }

  function upcomingAppts() {
    var d = rfLoad();
    var now = Date.now();
    return d.appts
      .map(function (a) {
        var when = new Date((a.date || dayKey()) + "T" + (a.time || "00:00") + ":00");
        return { a: a, when: when.getTime() };
      })
      .filter(function (x) { return x.when > now - 3600 * 1000; })
      .sort(function (x, y) { return x.when - y.when; })
      .map(function (x) { return x.a; });
  }

  function nextAppt() { return upcomingAppts()[0] || null; }

  function normalize(t) {
    return String(t || "")
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/\s+/g, " ")
      .trim();
  }

  function telHref(phone) { return "tel:" + String(phone || "").replace(/[^\d+]/g, ""); }
  function waHref(phone, text) {
    var p = String(phone || "").replace(/[^\d]/g, "");
    return "https://wa.me/" + p + "?text=" + encodeURIComponent(text || "");
  }

  function renderRafiq() {
    head("رفيق", "مساعد صوتي للكبار", "#/skills");
    var d = rfLoad();
    var nd = nextDose();
    var na = nextAppt();
    var doses = todayDoses();
    var takenCount = doses.filter(function (x) { return x.taken; }).length;

    var html = '<div class="rf-top">' +
      '<button class="rf-mic' + (rfListening ? " listening" : "") + '" id="rf-mic" aria-label="اضغط واتكلم">' + ICON.mic + "</button>" +
      '<div class="rf-status" id="rf-status">' + (rfListening ? "سامعك… تكلّم" : "اضغط الزرار الأخضر وتكلّم") + "</div>" +
      "</div>";

    if (rfPermHTML) {
      html += '<div id="rf-perm">' + rfPermHTML + "</div>";
    } else {
      html += '<div id="rf-perm"></div>';
    }

    if (rfBubble.me) {
      html += '<div class="rf-say"><span class="you">' + (rfBubble.you ? "قلت: " + esc(rfBubble.you) : "رفيق") + "</span>" + esc(rfBubble.me) + "</div>";
    }

    html += '<div class="field" style="margin-top:6px"><label>أو اكتب بدل ما تتكلم</label>' +
      '<div style="display:flex;gap:8px"><input id="rf-type" placeholder="مثال: فاضل دوا إيه؟">' +
      '<button class="sk-btn small primary" id="rf-send" style="flex:none">أرسل</button></div></div>';

    html += '<div class="rf-card"><div class="hd">' + ICON.pill + "الدواء القادم</div>" +
      (nd
        ? '<div class="big">' + esc(nd.med.name) + (nd.med.dose ? " — " + esc(nd.med.dose) : "") + "</div>" +
          '<div class="sub">' + timeWords(nd.time) + (nd.taken ? " (مسجّل أنه أُخذ)" : "") + "</div>" +
          (!nd.taken ? '<div class="sk-row"><button class="sk-btn small primary" data-take="' + nd.med.id + "|" + nd.time + '">' + ICON.check + "أخذته</button>" +
            '<button class="sk-btn small" data-snooze="' + nd.med.id + "|" + nd.time + '">ذكّرني بعد ١٠ دقائق</button></div>' : "")
        : '<div class="big">لا يوجد دواء مسجّل</div><div class="sub">أضف دواءك من تحت، وأنا أذكّرك بمواعيده.</div>') +
      "</div>";

    html += '<div class="rf-card"><div class="hd">' + ICON.clock + "الموعد القادم</div>" +
      (na
        ? '<div class="big">' + esc(na.title) + "</div>" +
          '<div class="sub">' + dateWords(na.date) + " — " + timeWords(na.time) + (na.place ? " — " + esc(na.place) : "") + "</div>"
        : '<div class="big">لا يوجد موعد قادم</div><div class="sub">أضف موعدك وأنا أذكّرك قبلها بساعة.</div>') +
      "</div>";

    html += '<div class="rf-card"><div class="hd">' + ICON.check + "دوا اليوم</div>" +
      '<div class="sub">' + arNum(takenCount) + " من " + arNum(doses.length) + " " + arPlural(doses.length, "جرعة", "جرعات") + " مسجّلة</div></div>";

    /* ---- الدوا ---- */
    html += '<div class="sk-sec"><h3>الأدوية</h3>';
    html += d.meds.length
      ? d.meds.map(function (m) {
          var key = dayKey();
          var times = (m.times || []).map(function (t) {
            var tk = !!(d.taken[key + " " + m.id + " " + t]);
            return '<button class="sk-btn small' + (tk ? "" : " primary") + '" data-take="' + m.id + "|" + t + '">' +
              arNum(t) + (tk ? " ✓" : "") + "</button>";
          }).join(" ");
          return '<div class="rf-item"><div class="info"><b>' + esc(m.name) + (m.dose ? " — " + esc(m.dose) : "") + "</b>" +
            '<small style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' + times + "</small></div>" +
            '<div class="acts"><button data-del-med="' + m.id + '" aria-label="حذف">' + ICON.trash + "</button></div></div>";
        }).join("")
      : '<p class="empty" style="padding:18px 0">لا أدوية بعد.</p>';
    html += rfFormHTML("med");
    html += "</div>";

    /* ---- المواعيد ---- */
    html += '<div class="sk-sec"><h3>المواعيد</h3>';
    html += d.appts.length
      ? d.appts.map(function (a) {
          return '<div class="rf-item"><div class="info"><b>' + esc(a.title) + "</b>" +
            "<small>" + dateWords(a.date) + " — " + timeWords(a.time) + (a.place ? " — " + esc(a.place) : "") + "</small></div>" +
            '<div class="acts"><button data-del-appt="' + a.id + '" aria-label="حذف">' + ICON.trash + "</button></div></div>";
        }).join("")
      : '<p class="empty" style="padding:18px 0">لا مواعيد بعد.</p>';
    html += rfFormHTML("appt");
    html += "</div>";

    /* ---- العيلة ---- */
    html += '<div class="sk-sec"><h3>العيلة</h3>';
    html += d.family.length
      ? d.family.map(function (f) {
          return '<div class="rf-item"><div class="info"><b>' + esc(f.name) + "</b><small>" + esc(f.rel || "من العيلة") + " — " + esc(f.phone) + "</small></div>" +
            '<div class="acts">' +
            '<a href="' + telHref(f.phone) + '" aria-label="اتصال">' + ICON.phone + "</a>" +
            '<a href="' + waHref(f.phone, "أنا بخير، اطمأننت عليك.") + '" target="_blank" rel="noopener" aria-label="واتساب">' + ICON.wa + "</a>" +
            '<button data-del-fam="' + f.id + '" aria-label="حذف">' + ICON.trash + "</button></div></div>";
        }).join("")
      : '<p class="empty" style="padding:18px 0">لا أرقام بعد.</p>';
    html += rfFormHTML("family");
    html += "</div>";

    /* ---- الطوارئ ---- */
    html += '<div class="sk-sec"><h3>الطوارئ</h3>' +
      '<div class="rf-card"><div class="hd">' + ICON.sos + "لو حصلت حالة خطيرة</div>" +
      '<div class="sub">اضغط الزرار الأحمر: يفتح اتصال بالإسعاف ١٢٣. والزرار التاني يبعت رسالة لعيلتك.</div>' +
      '<div class="sk-row">' +
      '<a class="sk-btn primary" href="tel:123" style="background:var(--danger)">' + ICON.phone + "اتصال بالإسعاف ١٢٣</a>" +
      (d.family.length ? '<a class="sk-btn" href="' + waHref(d.family[0].phone, "أنا محتاج مساعدة الآن، من فضلك كلّمني.") + '" target="_blank" rel="noopener">' + ICON.wa + "أبلغ " + esc(d.family[0].name) + "</a>" : "") +
      "</div></div></div>";

    html += '<p class="hint" style="color:var(--dim);font-size:11px;line-height:1.8;margin-top:14px">' +
      "كل بيانات رفيق محفوظة على جهازك فقط. رفيق لا يقدّم تشخيصًا طبيًا ولا يغيّر جرعة؛ اسأل الطبيب دائمًا.</p>";

    screen(html);
    wireRafiq();
    rfStartTimer();
  }

  function rfFormHTML(kind) {
    if (rfForm !== kind) {
      var label = kind === "med" ? "إضافة دواء" : kind === "appt" ? "إضافة موعد" : "إضافة رقم";
      return '<div class="sk-row"><button class="sk-btn small" data-form="' + kind + '">' + ICON.plus + label + "</button></div>";
    }
    if (kind === "med") {
      return '<div class="rf-card" style="margin-top:10px">' +
        '<div class="field"><label>اسم الدواء</label><input id="rf-m-name" placeholder="مثال: أملوديبين"></div>' +
        '<div class="field"><label>الجرعة (اختياري)</label><input id="rf-m-dose" placeholder="مثال: قرص واحد"></div>' +
        '<div class="field"><label>المواعيد</label><input id="rf-m-times" dir="ltr" placeholder="08:00, 20:00"><p class="hint">اكتب كل موعد بصيغة ٢٤ ساعة، وبينهم فاصلة.</p></div>' +
        '<div class="sk-row"><button class="sk-btn primary" id="rf-m-save">حفظ</button><button class="sk-btn small" data-form="">إلغاء</button></div></div>';
    }
    if (kind === "appt") {
      return '<div class="rf-card" style="margin-top:10px">' +
        '<div class="field"><label>الموعد</label><input id="rf-a-title" placeholder="مثال: دكتور القلب"></div>' +
        '<div class="field"><label>التاريخ</label><input id="rf-a-date" type="date" value="' + dayKey() + '"></div>' +
        '<div class="field"><label>الساعة</label><input id="rf-a-time" type="time" value="10:00"></div>' +
        '<div class="field"><label>المكان (اختياري)</label><input id="rf-a-place" placeholder="مثال: مستشفى المعادي"></div>' +
        '<div class="sk-row"><button class="sk-btn primary" id="rf-a-save">حفظ</button><button class="sk-btn small" data-form="">إلغاء</button></div></div>';
    }
    return '<div class="rf-card" style="margin-top:10px">' +
      '<div class="field"><label>الاسم</label><input id="rf-f-name" placeholder="مثال: محمد"></div>' +
      '<div class="field"><label>الصلة (اختياري)</label><input id="rf-f-rel" placeholder="مثال: ابني"></div>' +
      '<div class="field"><label>رقم الموبايل</label><input id="rf-f-phone" dir="ltr" inputmode="tel" placeholder="+20…"></div>' +
      '<div class="sk-row"><button class="sk-btn primary" id="rf-f-save">حفظ</button><button class="sk-btn small" data-form="">إلغاء</button></div></div>';
  }

  function wireRafiq() {
    var mic = $("#rf-mic");
    if (mic) mic.addEventListener("click", rfListen);

    var send = $("#rf-send");
    if (send) send.addEventListener("click", function () {
      var inp = $("#rf-type");
      var t = inp ? String(inp.value || "").trim() : "";
      if (!t) { toast("اكتب سؤالك أولًا"); return; }
      if (inp) inp.value = "";
      rfHandle(t);
    });
    var typeEl = $("#rf-type");
    if (typeEl) typeEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (send) send.click(); }
    });

    $$("[data-form]").forEach(function (b) {
      b.addEventListener("click", function () {
        rfForm = b.dataset.form || "";
        renderRafiq();
      });
    });

    var ms = $("#rf-m-save");
    if (ms) ms.addEventListener("click", function () {
      var name = ($("#rf-m-name") || {}).value || "";
      name = String(name).trim();
      if (!name) { toast("اكتب اسم الدواء"); return; }
      var dose = String(($("#rf-m-dose") || {}).value || "").trim();
      var times = String(($("#rf-m-times") || {}).value || "")
        .split(/[,،\s]+/)
        .map(function (t) { return t.trim(); })
        .filter(function (t) { return /^\d{1,2}:\d{2}$/.test(t); })
        .map(function (t) { var p = t.split(":"); return pad(+p[0]) + ":" + pad(+p[1]); });
      if (!times.length) { toast("اكتب موعدًا واحدًا على الأقل بصيغة 08:00"); return; }
      rfLoad().meds.push({ id: uid(), name: name, dose: dose, times: times });
      rfForm = "";
      rfSave();
      toast("أُضيف الدواء");
      renderRafiq();
    });

    var as = $("#rf-a-save");
    if (as) as.addEventListener("click", function () {
      var title = String(($("#rf-a-title") || {}).value || "").trim();
      if (!title) { toast("اكتب اسم الموعد"); return; }
      var date = String(($("#rf-a-date") || {}).value || dayKey());
      var time = String(($("#rf-a-time") || {}).value || "10:00");
      var place = String(($("#rf-a-place") || {}).value || "").trim();
      rfLoad().appts.push({ id: uid(), title: title, date: date, time: time, place: place });
      rfForm = "";
      rfSave();
      toast("أُضيف الموعد");
      renderRafiq();
    });

    var fs = $("#rf-f-save");
    if (fs) fs.addEventListener("click", function () {
      var name = String(($("#rf-f-name") || {}).value || "").trim();
      var phone = String(($("#rf-f-phone") || {}).value || "").trim();
      if (!name || !phone) { toast("اكتب الاسم والرقم"); return; }
      var rel = String(($("#rf-f-rel") || {}).value || "").trim();
      rfLoad().family.push({ id: uid(), name: name, rel: rel, phone: phone });
      rfForm = "";
      rfSave();
      toast("أُضيف الرقم");
      renderRafiq();
    });

    $$("[data-del-med]").forEach(function (b) {
      b.addEventListener("click", function () {
        var d = rfLoad();
        d.meds = d.meds.filter(function (m) { return m.id !== b.dataset.delMed; });
        rfSave(); renderRafiq();
      });
    });
    $$("[data-del-appt]").forEach(function (b) {
      b.addEventListener("click", function () {
        var d = rfLoad();
        d.appts = d.appts.filter(function (a) { return a.id !== b.dataset.delAppt; });
        rfSave(); renderRafiq();
      });
    });
    $$("[data-del-fam]").forEach(function (b) {
      b.addEventListener("click", function () {
        var d = rfLoad();
        d.family = d.family.filter(function (f) { return f.id !== b.dataset.delFam; });
        rfSave(); renderRafiq();
      });
    });

    $$("[data-take]").forEach(function (b) {
      b.addEventListener("click", function () {
        var parts = String(b.dataset.take).split("|");
        rfMarkTaken(parts[0], parts[1]);
      });
    });
    $$("[data-snooze]").forEach(function (b) {
      b.addEventListener("click", function () {
        var parts = String(b.dataset.snooze).split("|");
        var d = rfLoad();
        var key = dayKey() + " " + parts[0] + " " + parts[1];
        d.snooze[key] = Date.now() + 10 * 60000;
        delete d.alerted[key];
        rfSave();
        toast("سأذكّرك بعد ١٠ دقائق");
      });
    });
  }

  function rfMarkTaken(medId, time) {
    var d = rfLoad();
    var key = dayKey() + " " + medId + " " + time;
    d.taken[key] = Date.now();
    rfSave();
    toast("سُجّل أنه أُخذ");
    if ((location.hash || "").indexOf("#/skill/rafiq") === 0) renderRafiq();
  }

  /* ---------------- الكلام والسماع ---------------- */

  function rfSetStatus(t) {
    var el = $("#rf-status");
    if (el) el.textContent = t;
  }

  var rfPermHTML = "";

  function rfShowPerm(code) {
    rfPermHTML = permCardHTML("mic", code);
    renderRafiq();
    wirePermCards();
  }

  function rfListen() {
    if (window.AeonVoice && window.AeonVoice.supported()) {
      if (rfListening) { window.AeonVoice.stop(); rfListening = false; rfSetStatus("اضغط الزرار الأخضر وتكلّم"); var mm = $("#rf-mic"); if (mm) mm.classList.remove("listening"); return; }
      if (synth) { try { synth.cancel(); } catch (e) {} }
      permState("microphone").then(function (st) {
        if (st === "denied") { rfShowPerm("denied"); return; }
        rfPermHTML = "";
        rfListening = true;
        rfSetStatus("سامعك… تكلّم");
        var m2 = $("#rf-mic"); if (m2) m2.classList.add("listening");
        window.AeonVoice.listen({
          onState: function (s) { if (s === "thinking") rfSetStatus("بفرّغ الكلام…"); },
          onText: function (t) {
            rfListening = false;
            var m3 = $("#rf-mic"); if (m3) m3.classList.remove("listening");
            rfSetStatus("اضغط الزرار الأخضر وتكلّم");
            if (t) { rfHandle(t); }
          },
          onError: function (code) {
            rfListening = false;
            var m4 = $("#rf-mic"); if (m4) m4.classList.remove("listening");
            if (code === "denied") rfShowPerm("denied");
            else rfSetStatus(code === "no_speech" ? "لم أسمع شيئًا. اضغط وجرّب تاني." : "تعذّر السمع. اكتب من الأسفل.");
          }
        });
      });
      return;
    }
    if (!SR) {
      rfSetStatus("المتصفح لا يدعم الكلام. استخدم الكتابة من الأسفل.");
      rfBubble = { you: "", me: "المتصفح لا يدعم الإدخال بالصوت هنا. اكتب سؤالك بالأسفل وأنا أرد." };
      renderRafiq();
      return;
    }
    if (rfListening) { try { rfRecog && rfRecog.stop(); } catch (e) {} return; }
    if (synth) { try { synth.cancel(); } catch (e) {} }
    // نسأل عن إذن الميكروفون الأول: لو مقفول نوريه إزاي يفتحه
    permState("microphone").then(function (st) {
      if (st === "denied") { rfShowPerm("denied"); return; }
      rfPermHTML = "";
      rfStartListen();
    });
  }

  function rfStartListen() {
    var r = new SR();
    rfRecog = r;
    r.lang = "ar-EG";
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.continuous = false;

    r.onstart = function () {
      rfListening = true;
      rfSetStatus("سامعك… تكلّم");
      var m = $("#rf-mic");
      if (m) m.classList.add("listening");
    };
    r.onerror = function (ev) {
      rfListening = false;
      if (ev && ev.error === "not-allowed") rfShowPerm("denied");
      var msg = ev && ev.error === "not-allowed"
        ? "الميكروفون مرفوض. اسمح به من إعدادات المتصفح، أو اكتب من الأسفل."
        : ev && ev.error === "no-speech"
        ? "لم أسمع شيئًا. اضغط الزرار وجرّب مرة أخرى."
        : "تعذّر السماع الآن. جرّب مرة أخرى أو اكتب من الأسفل.";
      rfSetStatus(msg);
      var m = $("#rf-mic");
      if (m) m.classList.remove("listening");
    };
    r.onresult = function (ev) {
      var txt = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
      rfHeard = String(txt || "").trim();
    };
    r.onend = function () {
      rfListening = false;
      var m = $("#rf-mic");
      if (m) m.classList.remove("listening");
      if (rfHeard) rfHandle(rfHeard);
      else rfSetStatus("لم أسمع كلامًا. اضغط الزرار الأخضر وتكلّم.");
    };
    try { r.start(); } catch (e) {
      rfListening = false;
      rfSetStatus("السماع يعمل بالفعل. انتظر لحظة.");
    }
  }

  var rfRecog = null;
  var rfHeard = "";

  function rfCtxForModel() {
    var d = rfLoad();
    var lines = [];
    lines.push("الاسم: " + (d.name || "غير معروف"));
    lines.push("الوقت الآن: " + AR_DAYS[new Date().getDay()] + " " + hhmm());
    if (d.meds.length) {
      lines.push("الأدوية:");
      d.meds.forEach(function (m) {
        var st = (m.times || []).map(function (t) {
          return t + (d.taken[dayKey() + " " + m.id + " " + t] ? " (أُخذ)" : " (لم يُؤخذ)");
        }).join(" ");
        lines.push("- " + m.name + (m.dose ? " / " + m.dose : "") + ": " + st);
      });
    }
    var up = upcomingAppts().slice(0, 3);
    if (up.length) lines.push("المواعيد القادمة: " + up.map(function (a) { return a.title + " " + a.date + " " + a.time + (a.place ? " في " + a.place : ""); }).join(" | "));
    if (d.family.length) lines.push("أرقام العيلة: " + d.family.map(function (f) { return f.name + (f.rel ? " (" + f.rel + ")" : ""); }).join("، "));
    return lines.join("\n");
  }

  var RF_SYS = [
    "أنت «رفيق»، مساعد صوتي داخل تطبيق إيون لكبير في السن.",
    "تكلّم بالعربية الفصحى البسيطة جدًا: جمل قصيرة، كلمات سهلة، بلا مصطلحات.",
    "الرد كله لا يزيد على ثلاث جمل، لأنه سيُقرأ بصوت عالٍ.",
    "بلا رموز ولا نجوم ولا قوائم ولا إيموجي ولا روابط.",
    "لو سأل عن دوائه أو مواعيده استخدم البيانات المرفقة فقط، ولا تخترع شيئًا.",
    "لو قال إنه متعب أو يشعر بألم في الصدر أو لا يستطيع التنفس، اطلب منه الاتصال بالإسعاف ١٢٣ أو بعائلته حالًا.",
    "لا تقدّم تشخيصًا ولا تغيّر جرعة. لو لم تعرف، قل: اسأل الطبيب.",
    "نادِه باسمه إن كان معروفًا."
  ].join("\n");

  function rfHandle(text) {
    var raw = String(text || "").trim();
    if (!raw) return;
    var n = normalize(raw);
    var has = function () {
      for (var i = 0; i < arguments.length; i++) if (n.indexOf(normalize(arguments[i])) >= 0) return true;
      return false;
    };
    var d = rfLoad();
    var reply = null;

    if (has("اسعاف", "الم في الصدر", "صدر", "مش قادر اتنفس", "لا استطيع التنفس", "وقعت", "نزيف", "اغمي")) {
      rfEmergency();
      rfBubble = { you: raw, me: "سلامتك. لو الحالة خطيرة اتصل بالإسعاف الآن، والزرار الأحمر قدامك." };
      renderRafiq();
      return;
    }

    if (has("السلام عليكم")) reply = { say: "وعليكم السلام ورحمة الله. أنا رفيق، تحت أمرك." };
    else if (has("ازيك", "اخبارك", "صباح الخير", "مساء الخير", "اهلا", "هاي")) {
      var nd0 = nextDose();
      reply = { say: "أهلًا بك" + (d.name ? " يا " + d.name : "") + "." + (nd0 ? " الدواء القادم " + nd0.med.name + " " + timeWords(nd0.time) + "." : "") + " تحتاج شيئًا؟" };
    }
    else if (has("مين انت", "انت مين", "اسمك")) reply = { say: "أنا رفيق، مساعدك الصوتي. أذكّرك بالدواء والمواعيد، وأوصّلك بعائلتك." };
    else if (has("الساعه كام", "الوقت كام", "كم الساعه")) {
      var now = new Date();
      reply = { say: "الآن " + timeWords(hhmm(now)) + "." };
    }
    else if (has("خدت الدوا", "اخدت الدوا")) {
      var left = todayDoses().filter(function (x) { return !x.taken; });
      if (left.length) {
        rfMarkTaken(left[0].med.id, left[0].time);
        reply = { say: "سجّلت أنك أخذت " + left[0].med.name + " " + timeWords(left[0].time) + ". أحسنت." };
      } else reply = { say: "كل جرعات اليوم مسجّلة. أحسنت." };
    }
    else if (has("فاضل دوا", "الدوا", "دوايا", "العلاج", "جرعه", "جرعة")) {
      var left2 = todayDoses().filter(function (x) { return !x.taken; });
      if (!d.meds.length) reply = { say: "لا يوجد دواء مسجّل بعد. أضفه من صفحة الأدوية.", action: [{ label: "افتح الأدوية", act: "form:med" }] };
      else if (!left2.length) reply = { say: "أخذت كل جرعات اليوم. أحسنت." };
      else reply = { say: "باقي " + arNum(left2.length) + " " + arPlural(left2.length, "جرعة", "جرعات") + " اليوم. القادمة " + left2[0].med.name + " " + timeWords(left2[0].time) + "." };
    }
    else if (has("مواعيد", "ميعاد", "موعد", "دكتور", "عياده", "مستشفى")) {
      var na = nextAppt();
      if (!na) reply = { say: "لا يوجد موعد قادم مسجّل." };
      else reply = { say: "موعدك القادم " + na.title + "، " + dateWords(na.date) + " " + timeWords(na.time) + (na.place ? "، في " + na.place : "") + "." };
    }
    else if (has("طمنهم", "قولهم اني كويس", "طمن عيلتي")) {
      if (!d.family.length) reply = { say: "لا توجد أرقام عائلة مسجّلة. أضفها من صفحة العائلة.", action: [{ label: "افتح العائلة", act: "form:family" }] };
      else reply = {
        say: "سأفتح واتساب على " + d.family[0].name + " برسالة جاهزة: أنا بخير.",
        action: [{ label: "واتساب " + d.family[0].name, href: waHref(d.family[0].phone, "أنا بخير، اطمأننت عليك.") }]
      };
    }
    else if (has("تعبان", "وجع", "مش كويس", "دوخه", "دوخة", "صداع")) {
      var fam = d.family[0];
      reply = {
        say: "سلامتك. ارتح قليلًا واشرب ماء. لو زاد التعب أو كان في ألم في الصدر اتصل بالإسعاف ١٢٣.",
        action: fam
          ? [{ label: "أبلغ " + fam.name, href: waHref(fam.phone, "أنا لست بخير، من فضلك كلّمني.") }, { label: "الإسعاف ١٢٣", href: "tel:123" }]
          : [{ label: "الإسعاف ١٢٣", href: "tel:123" }]
      };
    }
    else if (has("شكرا", "متشكر", "تسلم")) reply = { say: "العفو. أنا موجود في أي وقت." };
    else if (has("سلام عليكم", "باي", "مع السلامه")) reply = { say: "مع السلامة. لو احتجت شيئًا اضغط الزرار الأخضر." };
    else {
      var fam2 = d.family.filter(function (f) { return n.indexOf(normalize(f.name)) >= 0; })[0];
      if (fam2 && has("كلم", "اتصل", "رن")) {
        reply = { say: "سأفتح اتصالًا بـ " + fam2.name + ".", action: [{ label: "اتصال بـ " + fam2.name, href: telHref(fam2.phone) }] };
      } else if (fam2) {
        reply = {
          say: "ماذا تريد مع " + fam2.name + "؟",
          action: [{ label: "اتصال", href: telHref(fam2.phone) }, { label: "واتساب", href: waHref(fam2.phone, "أنا بخير، اطمأننت عليك.") }]
        };
      }
    }

    if (reply) {
      rfBubble = { you: raw, me: reply.say };
      renderRafiq();
      if (rfLoad().sound) speak(reply.say, 0.9);
      rfShowActions(reply.action || []);
      return;
    }

    // مفيش intent محلي: نسأل الموديل
    rfBubble = { you: raw, me: "لحظة واحدة…" };
    renderRafiq();
    rfSetStatus("أفكر…");
    askModel({
      system: RF_SYS,
      user: "بيانات المستخدم:\n" + rfCtxForModel() + "\n\nكلامه: " + raw,
      maxTokens: 260
    }).then(function (res) {
      var say = String(res.text || "").replace(/[*_#`>]/g, " ").replace(/\s+/g, " ").trim();
      rfBubble = { you: raw, me: say };
      renderRafiq();
      rfSetStatus("تحت أمرك");
      if (rfLoad().sound) speak(say, 0.9);
    }).catch(function () {
      rfBubble = { you: raw, me: "لا أستطيع الوصول إلى الإنترنت الآن. يمكنك سؤالي عن الدواء والمواعيد والعائلة، وأنا أرد بدون إنترنت." };
      renderRafiq();
    });
  }

  function rfShowActions(actions) {
    if (!actions || !actions.length) return;
    var box = document.createElement("div");
    box.className = "sk-row";
    actions.forEach(function (a) {
      var el = document.createElement(a.href ? "a" : "button");
      el.className = "sk-btn small" + (a.href && /^tel:123/.test(a.href) ? " primary" : "");
      el.textContent = a.label;
      if (a.href) { el.href = a.href; if (/^https:/.test(a.href)) { el.target = "_blank"; el.rel = "noopener"; } }
      else if (a.act && a.act.indexOf("form:") === 0) {
        el.addEventListener("click", function () { rfForm = a.act.slice(5); renderRafiq(); });
      }
      box.appendChild(el);
    });
    var say = $(".rf-say");
    if (say && say.parentNode) say.parentNode.insertBefore(box, say.nextSibling);
  }

  /* ---------------- الطوارئ ---------------- */

  function rfEmergency() {
    var d = rfLoad();
    var fam = d.family[0];
    rfOverlay("حالة طارئة", "لو في ألم في الصدر أو صعوبة في التنفس، اتصل بالإسعاف الآن.",
      [
        { label: "اتصال بالإسعاف ١٢٣", href: "tel:123", cls: "sos" },
        fam ? { label: "أبلغ " + fam.name, href: waHref(fam.phone, "أنا محتاج مساعدة الآن، من فضلك كلّمني."), cls: "" } : null,
        { label: "إغلاق", cls: "ghost" }
      ].filter(Boolean),
      "سلامتك. اتصل بالإسعاف الآن لو الحالة خطيرة.");
  }

  function rfOverlay(title, body, buttons, speakText) {
    var old = document.getElementById("rf-overlay");
    if (old) old.remove();
    var ov = document.createElement("div");
    ov.className = "rf-overlay";
    ov.id = "rf-overlay";
    var h = document.createElement("h2");
    h.textContent = title;
    var p = document.createElement("p");
    p.textContent = body;
    ov.appendChild(h);
    ov.appendChild(p);
    buttons.forEach(function (b) {
      var el = document.createElement(b.href ? "a" : "button");
      el.className = "btn " + (b.cls || "");
      el.textContent = b.label;
      if (b.href) { el.href = b.href; if (/^https:/.test(b.href)) { el.target = "_blank"; el.rel = "noopener"; } }
      el.addEventListener("click", function () {
        ov.remove();
        if (b.onClick) b.onClick();
      });
      ov.appendChild(el);
    });
    document.body.appendChild(ov);
    if (speakText && rfLoad().sound) speak(speakText, 0.9);
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body: body, lang: "ar" });
      }
    } catch (e) {}
  }

  /* ---------------- التذكيرات ---------------- */

  function rfStartTimer() {
    if (rfTimer) return;
    rfTimer = setInterval(rfTick, 20000);
  }

  function rfTick() {
    var d = rfLoad();
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var key0 = dayKey();

    todayDoses().forEach(function (x) {
      if (x.taken) return;
      var due = minutesOf(x.time);
      if (nowMin < due || nowMin > due + 30) return;
      var k = "med " + x.key;
      var sn = d.snooze[x.key];
      if (sn && Date.now() < sn) return;
      if (d.alerted[k]) return;
      d.alerted[k] = Date.now();
      rfSave();
      rfOverlay("وقت الدواء", x.med.name + (x.med.dose ? " — " + x.med.dose : "") + "\n" + timeWords(x.time), [
        { label: "أخذته", cls: "", onClick: function () { rfMarkTaken(x.med.id, x.time); } },
        { label: "ذكّرني بعد ١٠ دقائق", cls: "ghost", onClick: function () {
          d.snooze[x.key] = Date.now() + 10 * 60000;
          delete d.alerted[k];
          rfSave();
        } },
        { label: "إغلاق", cls: "ghost" }
      ], "وقت الدواء. " + x.med.name);
    });

    d.appts.forEach(function (a) {
      var when = new Date((a.date || key0) + "T" + (a.time || "00:00") + ":00").getTime();
      if (!when || isNaN(when)) return;
      var diffMin = Math.round((when - Date.now()) / 60000);
      [60, 0].forEach(function (mark) {
        if (diffMin > mark || diffMin < mark - 2) return;
        var k = "appt " + a.id + " " + mark;
        if (d.alerted[k]) return;
        d.alerted[k] = Date.now();
        rfSave();
        rfOverlay(mark === 60 ? "موعد بعد ساعة" : "موعدك الآن", a.title + "\n" + timeWords(a.time) + (a.place ? " — " + a.place : ""), [
          { label: "حسنًا", cls: "" }
        ], mark === 60 ? "لديك موعد بعد ساعة: " + a.title : "موعدك الآن: " + a.title);
      });
    });

    // تنظيف مفاتيح الأيام القديمة
    var stale = Object.keys(d.alerted).filter(function (k) { return !new RegExp(key0).test(k); });
    if (stale.length > 200) { d.alerted = {}; rfSave(); }
  }

  /* ================= الكروت ================= */

  var cardsState = {
    source: "",
    busy: false,
    err: "",
    deck: null,          // المجموعة المفتوحة
    view: "list",        // list | study | quiz | done
    i: 0,
    flip: false,
    known: {},
    qi: 0,
    pick: null,
    score: 0
  };

  var CARDS_SYS = [
    "أنت «الكروت»، مساعد مراجعة داخل تطبيق إيون. المستخدم يرسل نص ملزمة أو محاضرة.",
    "استخرج منه كروت مراجعة وأسئلة اختيار من متعدد، بالعربية الفصحى، من المحتوى نفسه فقط بلا إضافات خارجية.",
    "القواعد:",
    "1) من ثمانية إلى اثني عشر كارتًا، كل كارت سؤال قصير وجواب مختصر.",
    "2) من خمسة إلى ثمانية أسئلة اختيار من متعدد، لكل سؤال أربعة اختيارات واختيار صحيح واحد.",
    "3) الأسئلة تقيس الفهم لا الحفظ الحرفي، وتغطي أهم ما في النص.",
    "4) عنوان قصير للمجموعة يدل على الموضوع.",
    "أخرج JSON فقط بهذا الشكل:",
    '{"title":"عنوان قصير","cards":[{"q":"سؤال","a":"جواب"}],"quiz":[{"q":"سؤال","options":["أ","ب","ج","د"],"answer":1,"why":"سبب قصير"}]}',
    "answer رقم الاختيار الصحيح، ويبدأ من ١."
  ].join("\n");

  function cardsDecks() { return load("cards.decks", []); }
  function cardsSaveDecks(list) { save("cards.decks", list); }

  function renderCards() {
    if (cardsState.deck && cardsState.view === "study") return renderStudy();
    if (cardsState.deck && cardsState.view === "quiz") return renderQuiz();
    if (cardsState.deck && cardsState.view === "done") return renderDone();

    head("الكروت", "كروت مراجعة من ملزمتك", "#/skills");
    var decks = cardsDecks();

    var html = '<p class="sk-lead">ارفع ملزمة أو محاضرة، فيعدّ لك بطاقات مراجعة وأسئلة تختبر نفسك بها.</p>';
    html += '<div class="field"><label>النص</label>' +
      '<textarea id="cd-src" placeholder="ألصق نص الملزمة أو المحاضرة هنا…">' + esc(cardsState.source) + "</textarea></div>";
    html += '<div class="sk-row">' +
      '<button class="sk-btn small" id="cd-file">' + ICON.file + "ارفع ملف (PDF أو نص)</button>" +
      '<button class="sk-btn primary" id="cd-go"' + (cardsState.busy ? " disabled" : "") + ">" +
      (cardsState.busy ? '<span class="sk-spin"></span> جارٍ الإنشاء…' : "اصنع الكروت") + "</button></div>";
    if (cardsState.err) html += '<p class="sk-err">' + esc(cardsState.err) + "</p>";

    html += '<div class="sk-sec"><h3>مجموعاتي</h3>';
    html += decks.length
      ? decks.map(function (dk) {
          return '<div class="rf-item"><div class="info"><b>' + esc(dk.title) + "</b>" +
            "<small>" + arNum(dk.cards.length) + " كارت · " + arNum((dk.quiz || []).length) + " سؤال · " + esc(dk.when) + "</small></div>" +
            '<div class="acts"><button data-open-deck="' + dk.id + '" aria-label="افتح">' + ICON.play + "</button>" +
            '<button data-del-deck="' + dk.id + '" aria-label="حذف">' + ICON.trash + "</button></div></div>";
        }).join("")
      : '<p class="empty" style="padding:18px 0">لا مجموعات بعد.</p>';
    html += "</div>";

    screen(html);
    wireCards();
  }

  function wireCards() {
    var ta = $("#cd-src");
    if (ta) ta.addEventListener("input", function () { cardsState.source = ta.value; });

    var fb = $("#cd-file");
    if (fb) fb.addEventListener("click", function () {
      var inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ".pdf,.txt,.md,text/plain,application/pdf";
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        toast("أقرأ الملف…");
        readTextFile(f).then(function (t) {
          if (!t) { toast("لم أستخرج نصًا من الملف"); return; }
          cardsState.source = t;
          renderCards();
          toast("قرأت " + arNum(t.length) + " حرفًا");
        }).catch(function () { toast("تعذّر قراءة الملف"); });
      };
      inp.click();
    });

    var go = $("#cd-go");
    if (go) go.addEventListener("click", makeCards);

    $$("[data-open-deck]").forEach(function (b) {
      b.addEventListener("click", function () {
        var dk = cardsDecks().filter(function (x) { return x.id === b.dataset.openDeck; })[0];
        if (!dk) return;
        cardsState.deck = dk;
        cardsState.view = "study";
        cardsState.i = 0;
        cardsState.flip = false;
        cardsState.known = {};
        renderCards();
      });
    });

    $$("[data-del-deck]").forEach(function (b) {
      b.addEventListener("click", function () {
        cardsSaveDecks(cardsDecks().filter(function (x) { return x.id !== b.dataset.delDeck; }));
        renderCards();
        toast("حُذفت المجموعة");
      });
    });
  }

  function makeCards() {
    if (cardsState.busy) return;
    var src = String(cardsState.source || "").trim();
    if (src.length < 120) { toast("النص قصير. ألصق الملزمة كاملة أو ارفع الملف"); return; }
    cardsState.busy = true;
    cardsState.err = "";
    renderCards();

    askJSON(CARDS_SYS, "النص:\n" + src.slice(0, 18000), 2600).then(function (obj) {
      var cards = Array.isArray(obj.cards) ? obj.cards.filter(function (c) { return c && c.q && c.a; }) : [];
      var quiz = Array.isArray(obj.quiz) ? obj.quiz.filter(function (q) { return q && q.q && Array.isArray(q.options) && q.options.length >= 2; }) : [];
      if (!cards.length) throw new Error("empty_deck");
      var deck = {
        id: uid(),
        title: String(obj.title || "مجموعة مراجعة").slice(0, 70),
        when: new Date().toLocaleDateString("ar-EG", { day: "numeric", month: "long" }),
        cards: cards.slice(0, 20).map(function (c) { return { q: String(c.q).slice(0, 400), a: String(c.a).slice(0, 800) }; }),
        quiz: quiz.slice(0, 12).map(function (q) {
          var ans = Number(q.answer);
          if (!(ans >= 1 && ans <= q.options.length)) ans = 1;
          return {
            q: String(q.q).slice(0, 400),
            options: q.options.slice(0, 4).map(function (o) { return String(o).slice(0, 300); }),
            answer: ans - 1,
            why: String(q.why || "").slice(0, 400)
          };
        })
      };
      var list = cardsDecks();
      list.unshift(deck);
      cardsSaveDecks(list.slice(0, 30));
      cardsState.busy = false;
      cardsState.deck = deck;
      cardsState.view = "study";
      cardsState.i = 0;
      cardsState.flip = false;
      cardsState.known = {};
      cardsState.source = "";
      renderCards();
    }).catch(function (e) {
      cardsState.busy = false;
      cardsState.err = /empty_deck/.test(String(e && e.message)) ? "لم أستخرج كروتًا من النص. جرّب نصًا أوضح أو أطول." : modelErrorText(e);
      renderCards();
    });
  }

  function renderStudy() {
    var dk = cardsState.deck;
    head("مراجعة", esc(dk.title), "#/skill/cards");
    var total = dk.cards.length;
    var i = Math.min(cardsState.i, total - 1);
    var c = dk.cards[i];
    var pct = Math.round((i / total) * 100);

    var html = '<div class="fc-bar"><span>كارت ' + arNum(i + 1) + " من " + arNum(total) + "</span><span>" +
      arNum(Object.keys(cardsState.known).length) + " أُتقن</span></div>" +
      '<div class="fc-track"><i style="width:' + pct + '%"></i></div>' +
      '<div class="fc-card" id="fc-card">' +
      '<div class="q">' + esc(c.q) + "</div>" +
      (cardsState.flip ? '<div class="a">' + esc(c.a) + "</div>" : '<div class="tap">اضغط لعرض الجواب</div>') +
      "</div>";

    html += cardsState.flip
      ? '<div class="sk-row">' +
        '<button class="sk-btn primary" id="fc-know">' + ICON.check + "أعرفها</button>" +
        '<button class="sk-btn" id="fc-later">راجعها لاحقًا</button></div>'
      : '<div class="sk-row"><button class="sk-btn primary" id="fc-flip">أظهر الجواب</button></div>';

    html += '<div class="sk-row end" style="margin-top:18px">' +
      '<button class="sk-btn small" id="fc-exit">إنهاء المراجعة</button>' +
      (dk.quiz.length ? '<button class="sk-btn small" id="fc-quiz">اختبر نفسي</button>' : "") +
      "</div>";

    screen(html);

    var card = $("#fc-card");
    if (card) card.addEventListener("click", function () {
      cardsState.flip = !cardsState.flip;
      renderCards();
    });
    var fl = $("#fc-flip");
    if (fl) fl.addEventListener("click", function () { cardsState.flip = true; renderCards(); });
    var kn = $("#fc-know");
    if (kn) kn.addEventListener("click", function () { cardsState.known[i] = 1; nextCard(); });
    var lt = $("#fc-later");
    if (lt) lt.addEventListener("click", function () { nextCard(); });
    var ex = $("#fc-exit");
    if (ex) ex.addEventListener("click", function () { cardsState.deck = null; cardsState.view = "list"; renderCards(); });
    var qz = $("#fc-quiz");
    if (qz) qz.addEventListener("click", function () {
      cardsState.view = "quiz"; cardsState.qi = 0; cardsState.pick = null; cardsState.score = 0;
      renderCards();
    });
  }

  function nextCard() {
    var total = cardsState.deck.cards.length;
    cardsState.flip = false;
    if (cardsState.i + 1 >= total) { cardsState.view = "done"; renderCards(); return; }
    cardsState.i++;
    renderCards();
  }

  function renderQuiz() {
    var dk = cardsState.deck;
    var q = dk.quiz[cardsState.qi];
    head("اختبار", esc(dk.title), "#/skill/cards");
    if (!q) { cardsState.view = "done"; return renderCards(); }

    var html = '<div class="fc-bar"><span>سؤال ' + arNum(cardsState.qi + 1) + " من " + arNum(dk.quiz.length) + "</span>" +
      "<span>" + arNum(cardsState.score) + " صحيح</span></div>" +
      '<div class="fc-track"><i style="width:' + Math.round((cardsState.qi / dk.quiz.length) * 100) + '%"></i></div>' +
      '<div class="fc-card"><div class="q">' + esc(q.q) + "</div></div>";

    q.options.forEach(function (o, k) {
      var cls = "fc-opt";
      if (cardsState.pick != null) {
        if (k === q.answer) cls += " ok";
        else if (k === cardsState.pick) cls += " bad";
      }
      html += '<button class="' + cls + '" data-opt="' + k + '"' + (cardsState.pick != null ? " disabled" : "") + ">" +
        '<span class="n">' + arNum(k + 1) + "</span><span>" + esc(o) + "</span></button>";
    });

    if (cardsState.pick != null && q.why) html += '<p class="fc-why">' + esc(q.why) + "</p>";

    if (cardsState.pick != null) {
      html += '<div class="sk-row"><button class="sk-btn primary" id="fc-next">' +
        (cardsState.qi + 1 >= dk.quiz.length ? "النتيجة" : "السؤال التالي") + "</button></div>";
    }

    screen(html);

    $$("[data-opt]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (cardsState.pick != null) return;
        var k = Number(b.dataset.opt);
        cardsState.pick = k;
        if (k === q.answer) cardsState.score++;
        renderCards();
      });
    });

    var nx = $("#fc-next");
    if (nx) nx.addEventListener("click", function () {
      cardsState.pick = null;
      if (cardsState.qi + 1 >= dk.quiz.length) { cardsState.view = "done"; renderCards(); return; }
      cardsState.qi++;
      renderCards();
    });
  }

  function renderDone() {
    var dk = cardsState.deck;
    var total = dk.quiz.length;
    var score = cardsState.score;
    head("انتهى", esc(dk.title), "#/skill/cards");

    var html = '<div class="fc-card">' +
      '<div class="q">' + (total ? arNum(score) + " من " + arNum(total) + " إجابة صحيحة" : "أتممت المراجعة") + "</div>" +
      '<div class="a">' + (total && score === total ? "ممتاز. أتقنت المجموعة." : total ? "كويس. أعد الكروت التي لم تتقنها ثم أعد الاختبار." : "أعد المراجعة غدًا لتثبيت المعلومات.") + "</div>" +
      "</div>";
    html += '<div class="sk-row">' +
      '<button class="sk-btn primary" id="fc-again">أعد الاختبار</button>' +
      '<button class="sk-btn" id="fc-back">كل المجموعات</button></div>';

    screen(html);

    var ag = $("#fc-again");
    if (ag) ag.addEventListener("click", function () {
      cardsState.view = dk.quiz.length ? "quiz" : "study";
      cardsState.qi = 0; cardsState.pick = null; cardsState.score = 0;
      cardsState.i = 0; cardsState.flip = false; cardsState.known = {};
      renderCards();
    });
    var bk = $("#fc-back");
    if (bk) bk.addEventListener("click", function () {
      cardsState.deck = null;
      cardsState.view = "list";
      renderCards();
    });
  }

})();
