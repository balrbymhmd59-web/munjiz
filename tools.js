/* ============================================================
   Aeon — الأدوات
   ------------------------------------------------------------
   دي الأدوات الحقيقية اللي الوكيل بيستخدمها. كل أداة:
     name    : الاسم اللي الموديل بينده بيه
     label   : الاسم بالعربي للواجهة
     schema  : وصف الأداة للموديل (OpenAI function calling)
     run()   : التنفيذ — بترجّع { ok, text }
     describe(): سطر عربي قصير بيشرح الأداة عملت إيه بمدخلاتها
   كل الأدوات شغالة من المتصفح نفسه، بدون مفاتيح وبدون سيرفر:
     - calc   : حساب رياضي (مفسّر آمن، مش eval)
     - js     : تشغيل كود JS قصير في Web Worker مع مهلة ثلاث ثوانٍ
     - search : بحث ويب (DuckDuckGo عبر قارئ jina، وويكيبيديا كخطة بديلة)
     - fetch  : قراءة صفحة ويب كنص (قارئ jina)
     - notes  : سجل ملاحظات محلي (localStorage)
     - clock  : التاريخ والوقت الحالي (بتوقيت القاهرة)
   ============================================================ */

(function () {
  const NET_TIMEOUT = 25000;

  /* ---------------- مساعدات شبكة ---------------- */

  // fetch بمهلة زمنية، عشان الأداة ما تعلّقش
  async function fetchTimeout(url, ms, opts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms || NET_TIMEOUT);
    try {
      return await fetch(url, Object.assign({ signal: controller.signal }, opts || {}));
    } finally {
      clearTimeout(timer);
    }
  }

  // تنظيف نص جاي من صفحة: شيل تاجات ومؤثرات ماركداون
  function cleanText(s, max) {
    let t = String(s || "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")      // صور
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")   // لينكات → نصها
      .replace(/[*_`>#]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (max && t.length > max) t = t.slice(0, max) + "…";
    return t;
  }

  /* ---------------- 1) calc: حساب رياضي آمن ---------------- */

  // تحويل الأرقام العربية والرموز لعربي فصحى… قصدي لصيغة يفهمها المفسّر
  function normalizeMath(input) {
    let s = String(input || "");
    s = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    s = s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
    s = s.replace(/[×✕✖]/g, "*").replace(/[÷]/g, "/").replace(/[−–—]/g, "-");
    s = s.replace(/٪/g, "%").replace(/٫/g, ".");
    s = s.replace(/(\d),(?=\d{3}(\D|$))/g, "$1"); // فاصلة الآلاف
    return s;
  }

  const FUNCS = {
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, round: Math.round,
    floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos,
    tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    log: Math.log10, ln: Math.log, exp: Math.exp, sign: Math.sign,
    min: Math.min, max: Math.max, pow: Math.pow
  };
  const CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };

  // مفسّر تعبير رياضي (recursive descent) — بيدعم + - * / % ^ والأقواس والدوال
  function evalMath(input) {
    const src = normalizeMath(input);
    let i = 0;

    function ws() { while (i < src.length && /\s/.test(src[i])) i++; }
    function peek() { ws(); return src[i]; }

    function parseExpr() {
      let v = parseTerm();
      for (;;) {
        const c = peek();
        if (c === "+") { i++; v += parseTerm(); }
        else if (c === "-") { i++; v -= parseTerm(); }
        else return v;
      }
    }
    function parseTerm() {
      let v = parseFactor();
      for (;;) {
        const c = peek();
        if (c === "*") { i++; v *= parseFactor(); }
        else if (c === "/") { i++; v /= parseFactor(); }
        else if (c === "%") {
          i++;
          const nxt = peek();
          // «50%» في آخر التعبير معناها 0.5، لكن «10%3» معناها باقي القسمة
          if (nxt === undefined || nxt === ")" || nxt === "+" || nxt === "-" || nxt === "*" || nxt === "/" || nxt === "%") v /= 100;
          else v %= parseFactor();
        }
        else return v;
      }
    }
    function parseFactor() {
      const base = parseUnary();
      if (peek() === "^") { i++; return Math.pow(base, parseFactor()); }
      return base;
    }
    function parseUnary() {
      const c = peek();
      if (c === "-") { i++; return -parseUnary(); }
      if (c === "+") { i++; return parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      ws();
      const c = src[i];
      if (c === "(") {
        i++;
        const v = parseExpr();
        if (peek() !== ")") throw new Error("قوس مقفول ناقص");
        i++;
        return v;
      }
      if (/[0-9.]/.test(c || "")) {
        let start = i;
        while (i < src.length && /[0-9.]/.test(src[i])) i++;
        const num = parseFloat(src.slice(start, i));
        if (!isFinite(num)) throw new Error("رقم غير مفهوم");
        return num;
      }
      if (/[a-zA-Z]/.test(c || "")) {
        let start = i;
        while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) i++;
        const name = src.slice(start, i).toLowerCase();
        if (name in CONSTS) return CONSTS[name];
        if (name in FUNCS) {
          const args = [];
          if (peek() === "(") {
            i++;
            if (peek() !== ")") {
              args.push(parseExpr());
              while (peek() === ",") { i++; args.push(parseExpr()); }
            }
            if (peek() !== ")") throw new Error("قوس مقفول ناقص");
            i++;
          } else {
            args.push(parseExpr());
          }
          return FUNCS[name].apply(null, args);
        }
        throw new Error("اسم غير معروف: " + name);
      }
      throw new Error("تعبير غير مكتمل");
    }

    const value = parseExpr();
    ws();
    if (i < src.length) throw new Error("عنصر زائد في التعبير: " + src.slice(i, i + 12));
    return value;
  }

  function fmtNum(n) {
    if (!isFinite(n)) return String(n);
    const r = Math.round(n * 1e10) / 1e10;
    return String(r);
  }

  /* ---------------- 2) js: كود JavaScript في Web Worker ---------------- */

  const JS_WORKER_SRC = `
    self.onmessage = async function (e) {
      const code = e.data;
      function build(src) {
        const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
        try { return new AsyncFunction('"use strict"; return (\\n' + src + '\\n);'); }
        catch (err) { return new AsyncFunction('"use strict";\\n' + src); }
      }
      try {
        const fn = build(code);
        const v = await fn();
        let out;
        if (typeof v === 'string') out = v;
        else if (v === undefined) out = '(undefined)';
        else { try { out = JSON.stringify(v, null, 1); } catch (err) { out = String(v); } }
        self.postMessage({ ok: true, text: String(out) });
      } catch (err) {
        self.postMessage({ ok: false, text: 'خطأ في الكود: ' + ((err && err.message) || err) });
      }
    };
  `;

  function runJS(code, timeoutMs) {
    return new Promise((resolve) => {
      let url = null;
      try {
        url = URL.createObjectURL(new Blob([JS_WORKER_SRC], { type: "application/javascript" }));
        const w = new Worker(url);
        const done = (res) => {
          clearTimeout(timer);
          try { w.terminate(); } catch (e) {}
          if (url) URL.revokeObjectURL(url);
          resolve(res);
        };
        const timer = setTimeout(
          () => done({ ok: false, text: "استغرق الكود أكثر من ثلاث ثوانٍ فأُوقف." }),
          timeoutMs || 3000
        );
        w.onmessage = (e) => done(e.data);
        w.onerror = (e) => done({ ok: false, text: "خطأ أثناء تشغيل الكود: " + (e.message || "") });
        w.postMessage(String(code || ""));
      } catch (e) {
        if (url) URL.revokeObjectURL(url);
        resolve({ ok: false, text: "تعذّر تشغيل الكود هنا: " + (e.message || e) });
      }
    });
  }

  /* ---------------- 3) search: بحث ويب ---------------- */

  // فك لينك DuckDuckGo المحوّل: /l/?uddg=<اللينك الحقيقي>
  function unwrapDDG(href) {
    try {
      const u = new URL(href, "https://duckduckgo.com");
      const real = u.searchParams.get("uddg");
      return real ? decodeURIComponent(real) : href;
    } catch (e) {
      return href;
    }
  }

  // قراءة نتايج DuckDuckGo اللي بترجع كماركداون من قارئ jina
  function parseDDG(md) {
    const heads = [];
    const re = /^##\s*\[(.+?)\]\((https?:\/\/[^\s)]+)\)\s*$/gm;
    let m;
    while ((m = re.exec(md))) {
      heads.push({ title: cleanText(m[1]), link: m[2], start: m.index, end: re.lastIndex });
    }
    const out = [];
    for (let k = 0; k < heads.length && out.length < 6; k++) {
      const seg = md.slice(heads[k].end, k + 1 < heads.length ? heads[k + 1].start : md.length);
      let snippet = "";
      for (const line of seg.split("\n")) {
        const t = line.trim();
        if (!t || t.startsWith("[![")) continue;
        const lm = t.match(/^\[([\s\S]*?)\]\(/);
        if (lm) { snippet = lm[1]; break; }
        if (!t.startsWith("[")) { snippet = t; break; }
      }
      out.push({ title: heads[k].title, url: unwrapDDG(heads[k].link), snippet: cleanText(snippet, 300) });
    }
    return out;
  }

  async function wikiSearch(query) {
    const out = [];
    for (const lang of ["ar", "en"]) {
      try {
        const url =
          "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srlimit=4&format=json&origin=*&srsearch=" +
          encodeURIComponent(query);
        const res = await fetchTimeout(url, 12000);
        const data = await res.json();
        const hits = (data && data.query && data.query.search) || [];
        for (const h of hits) {
          out.push({
            title: h.title,
            url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(h.title.replace(/ /g, "_")),
            snippet: cleanText(h.snippet, 300)
          });
        }
        if (out.length) break;
      } catch (e) { /* بنكمّل على اللغة التانية */ }
    }
    return out;
  }

  function formatResults(items) {
    return items
      .map((r, i) => (i + 1) + ") " + r.title + "\n   " + r.url + (r.snippet ? "\n   " + r.snippet : ""))
      .join("\n\n");
  }

  async function searchWeb(query) {
    const q = String(query || "").trim();
    if (!q) return { ok: false, text: "يلزم إدخال كلمة أو سؤال للبحث." };

    // (أ) نتايج ويب حقيقية عبر DuckDuckGo وقارئ jina (CORS مفتوح)
    try {
      const res = await fetchTimeout(
        "https://r.jina.ai/https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q),
        22000
      );
      if (res.ok) {
        const md = await res.text();
        const items = parseDDG(md);
        if (items.length) {
          return { ok: true, text: "نتائج البحث عن «" + q + "»:\n\n" + formatResults(items.slice(0, 5)), items };
        }
      }
    } catch (e) { /* بنكمّل على ويكيبيديا */ }

    // (ب) خطة بديلة: ويكيبيديا
    try {
      const items = await wikiSearch(q);
      if (items.length) {
        return { ok: true, text: "موسوعة ويكيبيديا — «" + q + "»:\n\n" + formatResults(items.slice(0, 4)), items };
      }
    } catch (e) {}

    return { ok: false, text: "لم يُعد البحث نتائج الآن. جرّب صياغة أخرى أو استخدم أداة fetch على رابط مباشر." };
  }

  /* ---------------- 4) fetch: قراءة صفحة ---------------- */

  async function fetchPage(url) {
    let u = String(url || "").trim();
    if (!u) return { ok: false, text: "يلزم إدخال رابط." };
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    try {
      const res = await fetchTimeout("https://r.jina.ai/" + u, 28000);
      if (!res.ok) return { ok: false, text: "لم تُرجع الصفحة استجابة (" + res.status + ")." };
      const text = await res.text();
      // نشيل ترويسة jina ونقصّ النص لطول معقول
      const body = text.replace(/^Title:[\s\S]*?Markdown Content:\s*/i, "").trim();
      const trimmed = body.length > 2600 ? body.slice(0, 2600) + "\n…(النص مقطوع)" : body;
      if (!trimmed) return { ok: false, text: "لا يوجد نص مقروء في الصفحة." };
      return { ok: true, text: trimmed };
    } catch (e) {
      return { ok: false, text: "تعذّر فتح الرابط: " + (e.message || e) };
    }
  }

  /* ---------------- 5) notes: ملاحظات محلية ---------------- */

  function notesTool(args) {
    const S = window.MunjizStore;
    const action = String((args && args.action) || "read").toLowerCase();
    const text = String((args && args.text) || "").trim();

    if (action === "save" || action === "add" || action === "create" || action === "write") {
      if (!text) return { ok: false, text: "لا يوجد نص لحفظه." };
      S.addNote(text);
      return { ok: true, text: "تم الحفظ في الملاحظات: " + text };
    }
    if (action === "clear") {
      S.clearNotes();
      return { ok: true, text: "تم مسح الملاحظات." };
    }
    const list = S.notes();
    if (!list.length) return { ok: true, text: "لا توجد ملاحظات." };
    return {
      ok: true,
      text: "الملاحظات (" + list.length + "):\n" + list.slice(0, 12).map((n, i) => (i + 1) + ") " + n.text).join("\n")
    };
  }

  /* ---------------- 6) clock: الوقت الحالي ---------------- */

  function clockTool() {
    const now = new Date();
    const cairo = new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "full", timeStyle: "short", timeZone: "Africa/Cairo"
    }).format(now);
    return {
      ok: true,
      text: cairo + "\n(ISO: " + now.toISOString() + " — التوقيت المحلي للقاهرة UTC+2)"
    };
  }

  /* ---------------- تعريف الأدوات ---------------- */

  const TOOLS = {
    calc: {
      name: "calc",
      label: "حساب",
      hint: "عمليات حسابية دقيقة",
      schema: {
        type: "function",
        function: {
          name: "calc",
          description: "حساب تعبير رياضي بدقة. استخدمها لأي عملية حسابية بدل ما تحسبها في دماغك.",
          parameters: {
            type: "object",
            properties: {
              expression: {
                type: "string",
                description: "التعبير الرياضي، مثال: (2450*0.17)+15 أو sqrt(144) أو 12% من رقم مكتوبة 0.12*1200"
              }
            },
            required: ["expression"]
          }
        }
      },
      describe: (a) => "حساب: " + ((a && a.expression) || "—"),
      run: async (a) => {
        try {
          const v = evalMath((a && a.expression) || "");
          return { ok: true, text: fmtNum(v) };
        } catch (e) {
          return { ok: false, text: "التعبير غير مفهوم: " + (e.message || e) };
        }
      }
    },

    js: {
      name: "js",
      label: "كود",
      hint: "تشغيل JavaScript قصير",
      schema: {
        type: "function",
        function: {
          name: "js",
          description:
            "تشغيل كود JavaScript قصير في بيئة معزولة (Web Worker) مع مهلة ثلاث ثوانٍ. مناسبة لمعالجة نصوص وأرقام وترتيب بيانات. اكتب تعبيرًا واحدًا أو كودًا يحتوي return.",
          parameters: {
            type: "object",
            properties: {
              code: { type: "string", description: "كود JavaScript، مثال: [3,1,2].sort((a,b)=>a-b).join(',')" }
            },
            required: ["code"]
          }
        }
      },
      describe: (a) => "تشغيل كود: " + String((a && a.code) || "").slice(0, 90),
      run: (a) => runJS((a && a.code) || "", 3000)
    },

    search: {
      name: "search",
      label: "بحث",
      hint: "بحث في الويب",
      schema: {
        type: "function",
        function: {
          name: "search",
          description: "بحث في الويب عن معلومة حديثة أو حقيقة لم أتأكد منها. يعيد عناوين وروابط ومقتطفات.",
          parameters: {
            type: "object",
            properties: {
              query: { type: "string", description: "كلمات البحث" }
            },
            required: ["query"]
          }
        }
      },
      describe: (a) => "البحث في الويب عن: " + ((a && a.query) || "—"),
      run: (a) => searchWeb(a && a.query)
    },

    fetch: {
      name: "fetch",
      label: "قراءة صفحة",
      hint: "يفتح رابط ويرجّع نصه",
      schema: {
        type: "function",
        function: {
          name: "fetch",
          description: "فتح صفحة ويب وقراءة محتواها كنص. استخدمها بعد البحث لما تحتاج تفاصيل من صفحة معيّنة.",
          parameters: {
            type: "object",
            properties: {
              url: { type: "string", description: "الرابط الكامل (https://...)" }
            },
            required: ["url"]
          }
        }
      },
      describe: (a) => "قراءة صفحة: " + String((a && a.url) || "").slice(0, 80),
      run: (a) => fetchPage(a && a.url)
    },

    notes: {
      name: "notes",
      label: "ملاحظات",
      hint: "يسجّل ويقرا ملاحظاتك",
      schema: {
        type: "function",
        function: {
          name: "notes",
          description: "سجل ملاحظات محلي: يحفظ نص، أو يقرا الملاحظات المحفوظة، أو يمسحها.",
          parameters: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["save", "read", "clear"], description: "حفظ أو قراءة أو مسح" },
              text: { type: "string", description: "النص الذي سيُحفظ (مطلوب مع save)" }
            },
            required: ["action"]
          }
        }
      },
      describe: (a) => {
        const act = (a && a.action) || "read";
        if (act === "read") return "قراءة الملاحظات";
        if (act === "clear") return "مسح الملاحظات";
        return "حفظ ملاحظة: " + String((a && a.text) || "").slice(0, 90);
      },
      run: async (a) => notesTool(a)
    },

    clock: {
      name: "clock",
      label: "الوقت",
      hint: "التاريخ والوقت الحالي",
      schema: {
        type: "function",
        function: {
          name: "clock",
          description: "التاريخ والوقت الحالي بتوقيت القاهرة. استخدمها لأي حساب فيه تواريخ أو أيام.",
          parameters: { type: "object", properties: {} }
        }
      },
      describe: () => "معرفة الوقت والتاريخ الحالي",
      run: async () => clockTool()
    }
  };

  // أداة الإنهاء: مش أداة تنفيذ، بس الوكيل بينده بيها لما يخلص
  const FINISH_SCHEMA = {
    type: "function",
    function: {
      name: "finish",
      description:
        "إنهاء المهمة وتسليم الجواب النهائي للمستخدم. استخدمها عندما تكون قد جمعت كل ما تحتاجه أو تأكدت أن الهدف غير ممكن.",
      parameters: {
        type: "object",
        properties: {
          answer: {
            type: "string",
            description: "الجواب النهائي بالعربي، واضح ومختصر، ومبني على نتايج الأدوات"
          }
        },
        required: ["answer"]
      }
    }
  };

  // أداة وضع الخطة (بتُستخدم في أول التشغيلة)
  const PLAN_SCHEMA = {
    type: "function",
    function: {
      name: "set_plan",
      description: "تحديد خطة قصيرة (3 لـ5 خطوات) لتنفيذ هدف المستخدم بالأدوات المتاحة.",
      parameters: {
        type: "object",
        properties: {
          thought: { type: "string", description: "سطر واحد بالعربية يشرح نظرتك للهدف" },
          steps: {
            type: "array",
            description: "خطوات التنفيذ بالترتيب",
            items: {
              type: "object",
              properties: {
                title: { type: "string", description: "عنوان قصير للخطوة بالعربي" },
                tool: { type: "string", enum: ["calc", "js", "search", "fetch", "notes", "clock"] },
                args: { type: "object", description: "مدخلات الأداة" }
              },
              required: ["title", "tool", "args"]
            }
          }
        },
        required: ["thought", "steps"]
      }
    }
  };

  /* ---------------- 7) التطبيقات المربوطة (Google وغيرها) ---------------- */

  /* أدوات التطبيقات تعمل عبر خدمة الربط على السيرفر: المتصفح لا يرى
     أي رمز دائم، بل يرسل توكن حساب Firebase، والسيرفر يتولى الباقي.
     في التشغيل على السيرفر (run-background) يُمرَّر توكن المستخدم نفسه. */
  const CONNECTOR_URL = "https://aeon-connector.balrbymhmd59.workers.dev/";
  let CONNECTED = [];
  let TOKEN_FN = null;

  function setConnected(list) {
    CONNECTED = (Array.isArray(list) ? list : []).map(String);
  }

  function setTokenProvider(fn) {
    TOKEN_FN = typeof fn === "function" ? fn : null;
  }

  async function userToken() {
    // توكن Firebase طازج أولًا: أي توكن تاني بيرجّع fs_read_403 من Firestore
    try {
      if (window.MunjizCloud && window.MunjizCloud.idToken) {
        const t = await window.MunjizCloud.idToken(true);
        if (t) return t;
      }
    } catch (e) {}
    if (TOKEN_FN) {
      try { const t = await TOKEN_FN(); if (t) return t; } catch (e) {}
    }
    return "";
  }

  async function connectorCall(provider, op, args) {
    const name = provider === "google" ? "Google" : provider === "github" ? "GitHub" : provider;
    if (CONNECTED.indexOf(provider) < 0) {
      return {
        ok: false,
        text: "حساب " + name + " غير مربوط بـAeon. اطلب من المستخدم ربطه من «القائمة ← الربط»، ثم أعد المحاولة."
      };
    }
    const token = await userToken();
    if (!token) return { ok: false, text: "تعذّر التحقق من حساب المستخدم الآن. أعد المحاولة بعد قليل." };
    try {
      const res = await fetchTimeout(CONNECTOR_URL, 40000, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token, action: "call", provider: provider, op: op, args: args || {} })
      });
      const j = await res.json().catch(() => null);
      if (!j) return { ok: false, text: "لم يصل رد من خدمة الربط. أعد المحاولة." };
      // رفض صلاحية عند قراءة مستند الاتصال: نعيد مرة واحدة بتوكن جديد
      if (!j.ok && /fs_read_403/.test(String(j.text || ""))) {
        const fresh = await userToken();
        if (fresh && fresh !== token) {
          const res2 = await fetchTimeout(CONNECTOR_URL, 40000, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken: fresh, action: "call", provider: provider, op: op, args: args || {} })
          });
          const j2 = await res2.json().catch(() => null);
          if (j2) return { ok: !!j2.ok, text: String(j2.text || j2.message || "") };
        }
      }
      const text = String(j.text || j.message || "");
      return { ok: !!j.ok, text: text || (j.ok ? "تم." : "تعذّر تنفيذ الطلب.") };
    } catch (e) {
      return { ok: false, text: "تعذّر الوصول إلى خدمة الربط: " + ((e && e.message) || e) };
    }
  }

  const CONNECTOR_TOOLS = {
    google_drive: {
      name: "google_drive",
      label: "درايف",
      hint: "ملفات جوجل درايف",
      needs: "google",
      schema: {
        type: "function",
        function: {
          name: "google_drive",
          description:
            "جوجل درايف: البحث عن ملفات أو قراءة محتوى ملف. استخدم action=search أولًا للحصول على المعرّف، ثم action=read مع fileId.",
          parameters: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["search", "read"], description: "بحث أو قراءة" },
              query: { type: "string", description: "كلمة في اسم الملف (مع search)" },
              fileId: { type: "string", description: "معرّف الملف (مع read)" }
            },
            required: ["action"]
          }
        }
      },
      describe: (a) => (a && a.action === "read" ? "قراءة ملف من درايف: " + String((a && a.fileId) || "") : "البحث في درايف عن: " + String((a && a.query) || "الأحدث")),
      run: (a) => connectorCall("google", (a && a.action === "read") ? "drive.read" : "drive.search", a)
    },
    google_gmail: {
      name: "google_gmail",
      label: "جيميل",
      hint: "رسائل جيميل",
      needs: "google",
      schema: {
        type: "function",
        function: {
          name: "google_gmail",
          description:
            "جيميل: البحث في الرسائل، أو قراءة رسالة، أو إرسال رسالة. للقراءة استخدم action=read مع messageId من نتائج البحث. للإرسال يلزم to و subject و body.",
          parameters: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["search", "read", "send"], description: "بحث أو قراءة أو إرسال" },
              query: { type: "string", description: "بحث جيميل، مثل from:someone أو كلمة" },
              messageId: { type: "string", description: "معرّف الرسالة (مع read)" },
              to: { type: "string", description: "بريد المستلم (مع send)" },
              subject: { type: "string", description: "موضوع الرسالة (مع send)" },
              body: { type: "string", description: "نص الرسالة (مع send)" }
            },
            required: ["action"]
          }
        }
      },
      describe: (a) => {
        const act = (a && a.action) || "search";
        if (act === "send") return "إرسال بريد إلى: " + String((a && a.to) || "");
        if (act === "read") return "قراءة رسالة جيميل: " + String((a && a.messageId) || "");
        return "البحث في جيميل عن: " + String((a && a.query) || "الأحدث");
      },
      run: (a) => connectorCall("google", (a && a.action === "read") ? "gmail.read" : (a && a.action === "send") ? "gmail.send" : "gmail.search", a)
    },
    google_calendar: {
      name: "google_calendar",
      label: "الكالندر",
      hint: "مواعيد جوجل",
      needs: "google",
      schema: {
        type: "function",
        function: {
          name: "google_calendar",
          description:
            "تقويم جوجل: عرض المواعيد القادمة، أو إنشاء موعد جديد. للإنشاء يلزم title و start بصيغة ISO مثل 2026-12-28T10:00:00.",
          parameters: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["list", "create"], description: "عرض أو إنشاء" },
              days: { type: "number", description: "عدد الأيام القادمة (مع list، الافتراضي 7)" },
              title: { type: "string", description: "عنوان الموعد (مع create)" },
              start: { type: "string", description: "بداية الموعد ISO (مع create)" },
              end: { type: "string", description: "نهاية الموعد ISO (اختياري)" },
              location: { type: "string", description: "مكان الموعد (اختياري)" }
            },
            required: ["action"]
          }
        }
      },
      describe: (a) => (a && a.action === "create" ? "إنشاء موعد: " + String((a && a.title) || "") : "عرض مواعيد التقويم"),
      run: (a) => connectorCall("google", (a && a.action === "create") ? "calendar.create" : "calendar.list", a)
    },
    github_repos: {
      name: "github_repos",
      label: "GitHub",
      hint: "مستودعات GitHub",
      needs: "github",
      schema: {
        type: "function",
        function: {
          name: "github_repos",
          description: "GitHub: عرض أحدث مستودعات المستخدم مرتبة بآخر تحديث.",
          parameters: { type: "object", properties: {}, required: [] }
        }
      },
      describe: () => "عرض مستودعات GitHub",
      run: () => connectorCall("github", "repos.list", {})
    },
    github_read: {
      name: "github_read",
      label: "ملف GitHub",
      hint: "قراءة ملف من مستودع",
      needs: "github",
      schema: {
        type: "function",
        function: {
          name: "github_read",
          description:
            "GitHub: قراءة ملف نصي من مستودع، أو عرض محتويات مجلد. يلزم repo بصيغة owner/name و path مثل README.md. استخدم github_repos أولًا لمعرفة أسماء المستودعات.",
          parameters: {
            type: "object",
            properties: {
              repo: { type: "string", description: "اسم المستودع owner/name" },
              path: { type: "string", description: "مسار الملف أو المجلد داخل المستودع" }
            },
            required: ["repo"]
          }
        }
      },
      describe: (a) => "قراءة " + String((a && a.path) || "الملف") + " من " + String((a && a.repo) || "GitHub"),
      run: (a) => connectorCall("github", "repo.read", a)
    }
  };

  Object.keys(CONNECTOR_TOOLS).forEach((k) => { TOOLS[k] = CONNECTOR_TOOLS[k]; });

  // تنفيذ أداة بالاسم مع حماية من الأخطاء
  async function run(name, args) {
    const tool = TOOLS[name];
    if (!tool) return { ok: false, text: "أداة غير معروفة: " + name };
    try {
      const res = await tool.run(args || {});
      return res && typeof res.text === "string" ? res : { ok: false, text: "أعادت الأداة نتيجة غير مفهومة." };
    } catch (e) {
      return { ok: false, text: "تعذّر تنفيذ الأداة: " + (e && e.message ? e.message : e) };
    }
  }

  // أدوات التطبيقات تظهر للموديل فقط بعد ربط التطبيق
  function toolNames() {
    return Object.keys(TOOLS).filter((k) => !TOOLS[k].needs || CONNECTED.indexOf(TOOLS[k].needs) >= 0);
  }

  const api = {
    TOOLS: TOOLS,
    get names() { return toolNames(); },
    get schemas() { return toolNames().map((k) => TOOLS[k].schema); },
    FINISH_SCHEMA: FINISH_SCHEMA,
    PLAN_SCHEMA: PLAN_SCHEMA,
    setConnected: setConnected,
    setTokenProvider: setTokenProvider,
    connected: () => CONNECTED.slice(),
    run: run,
    describe(name, args) {
      const t = TOOLS[name];
      return t ? t.describe(args || {}) : name;
    },
    // للاختبار من node
    _internal: { evalMath, normalizeMath, parseDDG, unwrapDDG, cleanText }
  };

  window.MunjizTools = api;
  if (typeof module !== "undefined") module.exports = api;
})();
