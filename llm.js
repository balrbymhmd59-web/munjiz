/* ============================================================
   منجز — طبقة الموديل (نسخة سريعة)
   ------------------------------------------------------------
   • بوابة Kilo المجانية بدون مفاتيح (نفس طريق «مونس»).
   • الأولوية للسرعة: موديل نداء الأدوات السريع (2-4 ثواني)
     وبعده الباقي كخطة بديلة.
   • الخطة بتيجي كـ tool call واحد، وبعدها الخطوات بتتنفّذ
     على طول من غير نداء موديل لكل خطوة.
   • الجواب النهائي بيتكتب بالستريمنج (كلمة كلمة) بموديل نصي سريع.
   • فحص عربي بعد كل جواب + محاولة تانية لو الرد تالف.
   ============================================================ */

(function () {
  const KILO = "https://ai-gateway.kilo.ai/api/v1/chat/completions";
  const POLLI = "https://text.pollinations.ai/openai";
  const TIMEOUT_MS = 40000;

  // الأسرع الأول، والباقي احتياطي
  const TOOL_MODELS = ["scaledown/toolcall-fast:free", "scaledown/toolcall:free"];
  // موديلات النص: الأول بلا «تفكير» (أسرع بكتير)، واللي بعده بحدود أوسع
  const TEXT_MODELS = [
    { model: "nvidia/nemotron-3.5-super-vl:free", noReason: true, maxTokens: 500 },
    { model: "liquid/lfm-3-1.7b:free", noReason: false, maxTokens: 2200 },
    { model: "openrouter/free", noReason: true, maxTokens: 500 }
  ];

  /* ---------------- البرومبتات (قصيرة على قد ما تقدر) ---------------- */

  const PLAN_SYS = [
    "أنت «منجز»، وكيل عربي. حوّل هدف المستخدم إلى خطة قصيرة: خطوة إلى ثلاث خطوات.",
    "الأدوات: calc{expression} js{code} search{query} fetch{url} notes{action,text} clock{}",
    "قواعد:",
    "1) كل خطوة أداة واحدة بمدخلات جاهزة كاملة.",
    "2) لا خطوات مثل «فكّر» أو «حلّل».",
    "3) لا تحسب ذهنيًا ولا تخمّن رقمًا: الحساب بـ calc والمعلومة الحقيقية بـ search.",
    "4) استخدم أداة دائمًا: لا تُجب من معرفتك ولا من حسابك الذهني.",
    "5) اكتب كل النصوص بالعربية الفصحى، بلا لهجة عامية."
  ].join("\n");

  const ANSWER_SYS = [
    "أنت «منجز». اكتب الجواب النهائي بالعربية الفصحى فقط، بلا لهجة عامية.",
    "قواعد:",
    "1) جملة إلى ثلاث جمل، بلا مقدمات ولا ماركداون ولا قوائم.",
    "2) استخدم الأرقام الواردة في النتائج كما هي. لا رقم من عندك.",
    "3) إن فشلت خطوة فاذكر ذلك في نصف جملة بدل ادّعاء النجاح."
  ].join("\n");

  const ADAPT_SYS = [
    "أنت «منجز». فشلت خطوة في الخطة. اختر أداة واحدة تُكمل الهدف، أو finish إن لم يكن هناك فائدة.",
    "الأدوات: calc{expression} js{code} search{query} fetch{url} notes{action,text} clock{} finish{answer}"
  ].join("\n");

  /* ---------------- مساعدات ---------------- */

  function settings() {
    return (window.MunjizStore && window.MunjizStore.settings()) || {};
  }

  function customProvider() {
    const s = settings();
    if (s.apiBase && s.apiKey && s.apiModel) {
      return { url: String(s.apiBase).replace(/\/+$/, "") + "/chat/completions", key: s.apiKey, model: s.apiModel };
    }
    return null;
  }

  function post(url, body, key, signal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    return fetch(url, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, key ? { Authorization: "Bearer " + key } : {}),
      body: JSON.stringify(body),
      signal: controller.signal
    }).then(async (res) => {
      if (!res.ok) {
        let detail = "";
        try { detail = (await res.text()).slice(0, 160); } catch (e) {}
        throw new Error("HTTP " + res.status + " " + detail);
      }
      return res.json();
    }).finally(() => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    });
  }

  /** ستريمنج: بيبعت كل جزء نص للـ onDelta أول ما يوصل */
  async function streamText(url, body, key, signal, onDelta, extra) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, key ? { Authorization: "Bearer " + key } : {}),
        body: JSON.stringify(Object.assign({ stream: true }, body, extra || {})),
        signal: controller.signal
      });
      if (!res.ok || !res.body) throw new Error("HTTP " + res.status);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "", text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") { i = -2; break; }
          try {
            const j = JSON.parse(payload);
            const d = j.choices && j.choices[0] && j.choices[0].delta;
            const chunk = d && d.content;
            if (chunk) {
              text += chunk;
              if (onDelta) onDelta(chunk, text);
            }
          } catch (e) { /* سطر ناقص — بنكمّل */ }
        }
      }
      return text.trim();
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  function extractJSON(text) {
    const s = String(text || "");
    const start = s.indexOf("{");
    if (start < 0) return null;
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(s.slice(start, i + 1)); } catch (e) { return null; }
        }
      }
    }
    return null;
  }

  /* ---------------- فحص العربي ---------------- */

  const LATIN_OK = new Set(["ai", "api", "json", "url", "html", "css", "js", "python", "sql", "http", "https",
    "github", "google", "youtube", "whatsapp", "wikipedia", "openai", "gpt", "ok", "pdf", "usd", "egp", "eur", "id"]);

  // كلمات عامية مصرية — وجودها معناه إن الرد خرج عن الفصحى
  const COLLOQ_STRONG = ["مش", "كده", "كدا", "دلوقتي", "عشان", "بتاع", "بتاعة", "حاجة", "اللي",
    "إزاي", "ازاي", "ليه", "فين", "أوي", "قوي", "برضه", "مفيش", "معلش", "عايز", "عاوز", "عايزة",
    "هعمل", "حعمل", "هقولك", "بتقول", "بيقول", "بيعمل", "خالص", "خلاص", "طيب", "تمام", "ماشي", "أوكيه", "يسطا"];
  const COLLOQ_WEAK = ["إيه", "ايه", "بقى", "شوف", "خد", "معاك", "عندك", "بجد", "خلينا", "كمان"];

  function colloquialScore(t) {
    let score = 0;
    const hits = [];
    COLLOQ_STRONG.forEach((w) => {
      const re = new RegExp("(^|[\\s،,.!؟:؛\"'])(" + w + ")([\\s،,.!؟:؛\"']|$)", "g");
      const n = (t.match(re) || []).length;
      if (n) { score += n * 2; hits.push(w); }
    });
    COLLOQ_WEAK.forEach((w) => {
      const re = new RegExp("(^|[\\s،,.!؟:؛\"'])(" + w + ")([\\s،,.!؟:؛\"']|$)", "g");
      const n = (t.match(re) || []).length;
      if (n) { score += n; hits.push(w); }
    });
    return { score, hits };
  }

  function checkArabic(text) {
    const t = String(text || "").trim();
    if (!t) return { score: -5, garbled: true, colloquial: false, reasons: ["empty"] };
    const letters = t.match(/\p{L}/gu) || [];
    const arabic = (t.match(/[\u0600-\u06FF]/g) || []).length;
    const ratio = letters.length ? arabic / letters.length : 0;
    const latin = (t.match(/[A-Za-z]{3,}/g) || []).filter((w) => !LATIN_OK.has(w.toLowerCase()));
    let score = 3;
    const reasons = [];
    if (ratio < 0.9) { score -= 1; reasons.push("mixed"); }
    if (ratio < 0.6) { score -= 3; reasons.push("not-arabic"); }
    if (latin.length > 2) { score -= 2; reasons.push("latin"); }
    if ((t.match(/\uFFFD/g) || []).length) { score -= 3; reasons.push("broken"); }
    if (t.length < 8) { score -= 1; reasons.push("short"); }
    const colloq = colloquialScore(t);
    if (colloq.score >= 2) { score -= 3; reasons.push("colloquial:" + colloq.hits.slice(0, 3).join(",")); }
    return { score, garbled: score <= 0, colloquial: colloq.score >= 2, reasons };
  }

  /* ---------------- تطبيع الأدوات ---------------- */

  const ALIAS = {
    calculator: "calc", math: "calc", حساب: "calc",
    code: "js", javascript: "js", كود: "js", execute: "js",
    web_search: "search", google: "search", بحث: "search",
    read: "fetch", browse: "fetch", open: "fetch", قراءة: "fetch",
    memory: "notes", scratchpad: "notes", note: "notes", ملاحظات: "notes",
    time: "clock", date: "clock", وقت: "clock"
  };

  // الموديلات أحيانًا بتبعت "search{query}" أو "calc (2450*0.17)" — بنصلّحها
  function parseTool(raw) {
    const s = String(raw || "").trim();
    const m = s.match(/^([A-Za-z_\u0600-\u06FF]+)\s*[\{\(]?\s*(.*?)[\}\)]?$/s);
    const name = (m ? m[1] : s).toLowerCase();
    const rest = m ? m[2].trim() : "";
    const tool = ALIAS[name] || name;
    if (!window.MunjizTools.TOOLS[tool]) return { tool: "", extra: "" };
    return { tool: tool, extra: rest };
  }

  function normArgs(tool, args, extra) {
    const a = args && typeof args === "object" ? Object.assign({}, args) : {};
    const hint = String(extra || "").trim();
    if (tool === "calc" && !a.expression) a.expression = a.expr || a.formula || hint || "";
    if (tool === "js" && !a.code) a.code = a.source || a.script || hint || "";
    if (tool === "search" && !a.query) a.query = a.q || hint || "";
    if (tool === "fetch" && !a.url) a.url = a.link || hint || "";
    if (tool === "notes" && !a.action) a.action = a.text ? "save" : "read";
    return a;
  }

  function cleanSteps(rawSteps) {
    const out = [];
    (Array.isArray(rawSteps) ? rawSteps : []).forEach((s) => {
      if (!s) return;
      const parsed = parseTool(s.tool || s.name || s.action);
      if (!parsed.tool) return;
      out.push({
        title: String(s.title || s.description || "").trim().slice(0, 90) || window.MunjizTools.TOOLS[parsed.tool].label,
        tool: parsed.tool,
        args: normArgs(parsed.tool, s.args || s.arguments, parsed.extra)
      });
    });
    return out.slice(0, 4);
  }

  /* ---------------- الخطة ---------------- */

  const PLAN_TOOL = {
    type: "function",
    function: {
      name: "set_plan",
      description: "خطة قصيرة (خطوة لـ3) لتنفيذ الهدف، أو جواب مباشر لو الهدف مش محتاج أدوات.",
      parameters: {
        type: "object",
        properties: {
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                tool: { type: "string", enum: ["calc", "js", "search", "fetch", "notes", "clock"] },
                args: { type: "object" }
              },
              required: ["title", "tool", "args"]
            }
          },
        },
        required: ["steps"]
      }
    }
  };

  const JSON_SUFFIX = '\n\nأعد JSON فقط بلا أي كلام آخر، بالشكل: {"steps":[{"title":"...","tool":"calc","args":{"expression":"..."}}]}';

  // خطة عبر موديل نصي بيرجع JSON (الأسرع في القياس)
  async function planByJSON(p, goal, ctrl) {
    const data = await post(p.url, {
      model: p.model,
      messages: [
        { role: "system", content: PLAN_SYS + JSON_SUFFIX },
        { role: "user", content: "الهدف: " + goal }
      ],
      max_tokens: 500,
      temperature: 0.2,
      response_format: { type: "json_object" },
      ...(p.noReason ? { reasoning: { enabled: false } } : {})
    }, p.key, ctrl && ctrl.signal);
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    const obj = extractJSON((msg && msg.content) || "");
    if (!obj) return null;
    const steps = cleanSteps(obj.steps || obj.plan);
    return steps.length ? { steps: steps, model: p.model } : null;
  }

  // خطة عبر نداء أداة (أبطأ بس منظّم)
  async function planByTool(p, goal, ctrl) {
    const data = await post(p.url, {
      model: p.model,
      messages: [{ role: "system", content: PLAN_SYS }, { role: "user", content: "الهدف: " + goal }],
      tools: [PLAN_TOOL],
      tool_choice: { type: "function", function: { name: "set_plan" } },
      max_tokens: 500,
      temperature: 0.2
    }, p.key, ctrl && ctrl.signal);
    const call = data && data.choices && data.choices[0] && data.choices[0].message &&
      data.choices[0].message.tool_calls && data.choices[0].message.tool_calls[0];
    if (!call || !call.function) return null;
    const raw = call.function.arguments || "{}";
    let args = {};
    try { args = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { args = extractJSON(raw) || {}; }
    const steps = cleanSteps(args.steps || args.plan);
    return steps.length ? { steps: steps, model: p.model } : null;
  }

  async function plan(goal, ctrl) {
    // بنجرب المسارين مع بعض وناخد أول خطة سليمة — أسرع من الانتظار بالترتيب
    const racers = [];
    const custom = customProvider();
    if (custom) racers.push({ url: custom.url, key: custom.key, model: custom.model, kind: "json" });
    racers.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", kind: "json", noReason: true });
    racers.push({ url: KILO, model: TOOL_MODELS[0], kind: "tool" });
    racers.push({ url: KILO, model: TOOL_MODELS[1], kind: "tool" });

    return await new Promise((resolve, reject) => {
      let pending = racers.length, settled = false, lastErr = null;
      racers.forEach((p) => {
        const runOne = p.kind === "json" ? planByJSON(p, goal, ctrl) : planByTool(p, goal, ctrl);
        runOne.then((res) => {
          if (settled) return;
          if (res) { settled = true; resolve(res); return; }
          if (--pending === 0) { settled = true; reject(lastErr || new Error("plan_failed")); }
        }).catch((e) => {
          lastErr = e;
          if (settled) return;
          if (String(e && e.message) === "stopped") { settled = true; reject(e); return; }
          if (--pending === 0) { settled = true; reject(lastErr || new Error("plan_failed")); }
        });
      });
    });
  }

  /* ---------------- تعديل بعد فشل خطوة ---------------- */

  async function adapt(state, ctrl) {
    const tools = window.MunjizTools.schemas.concat([window.MunjizTools.FINISH_SCHEMA]);
    const lines = ["الهدف: " + state.goal, "", "اللي حصل:"];
    state.steps.forEach((s) => {
      lines.push("[" + s.n + "] " + s.tool + " " + JSON.stringify(s.args || {}) + " → " +
        (s.ok ? "نجحت: " : "فشلت: ") + String(s.result || "").slice(0, 400));
    });
    lines.push("", "الخطوة اللي فشلت: " + JSON.stringify(state.failed || {}));

    for (const m of TOOL_MODELS) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const data = await post(KILO, {
          model: m,
          messages: [{ role: "system", content: ADAPT_SYS }, { role: "user", content: lines.join("\n") }],
          tools: tools,
          max_tokens: 500,
          temperature: 0.2
        }, null, ctrl && ctrl.signal);
        const msg = data && data.choices && data.choices[0] && data.choices[0].message;
        const call = msg && msg.tool_calls && msg.tool_calls[0];
        if (!call || !call.function) continue;
        const name = String(call.function.name || "");
        let args = {};
        try { args = JSON.parse(call.function.arguments || "{}"); } catch (e) { args = extractJSON(call.function.arguments) || {}; }
        if (name === "finish") {
          const ans = String(args.answer || "").trim();
          if (ans) return { tool: "finish", args: { answer: ans } };
          continue;
        }
        const parsed = parseTool(name);
        if (!parsed.tool) continue;
        return { tool: parsed.tool, args: normArgs(parsed.tool, args, parsed.extra) };
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
      }
    }
    return null;
  }

  /* ---------------- تصحيح أرقام خطوة الحساب ---------------- */

  // بعد البحث، لو خطوة calc فيها أرقام مش موجودة في النتائج ولا في الهدف،
  // بنطلب من الموديل يكتب التعبير من الأرقام الحقيقية بس.
  async function fixCalc(state, step, ctrl) {
    const results = state.steps
      .filter((x) => x.ok && (x.tool === "search" || x.tool === "fetch"))
      .map((x) => String(x.result || "").slice(0, 1200))
      .join("\n---\n");
    const sys = [
      "أنت «منجز». اكتب تعبيرًا حسابيًا واحدًا يعتمد على الأرقام الواردة في النتائج فقط.",
      'أعد JSON فقط: {"expression":"..."}',
      "لا تخمّن أي رقم غير موجود في النتائج. إن لم تجد الرقم المطلوب فأعد {\"expression\":\"\"}."
    ].join("\n");
    const user = "الهدف: " + state.goal + "\n\nالنتائج:\n" + results +
      "\n\nإن لم يوجد في النتائج رقم يصلح للحساب فأعد تعبيرًا فارغًا.";
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model });
    chain.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", noReason: true });

    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const data = await post(p.url, {
          model: p.model,
          messages: [{ role: "system", content: sys }, { role: "user", content: user }],
          max_tokens: 200,
          temperature: 0.1,
          ...(p.noReason ? { reasoning: { enabled: false } } : {})
        }, p.key, ctrl && ctrl.signal);
        const msg = data && data.choices && data.choices[0] && data.choices[0].message;
        const obj = extractJSON((msg && msg.content) || "");
        if (obj && Object.prototype.hasOwnProperty.call(obj, "expression")) {
          return String(obj.expression || "").trim();
        }
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
      }
    }
    return null;
  }

  /* ---------------- الجواب النهائي (ستريمنج) ---------------- */

  function resultsText(state) {
    const parts = [];
    state.steps.forEach((s) => {
      parts.push("[" + s.n + "] " + s.tool + " → " + (s.ok ? "" : "فشلت: ") + String(s.result || "").slice(0, 700));
    });
    return parts.join("\n") || "(مفيش نتايج)";
  }

  async function answer(state, ctrl, onDelta, onReset) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, maxTokens: 500 });
    TEXT_MODELS.forEach((m) => chain.push({ url: KILO, model: m.model, noReason: m.noReason, maxTokens: m.maxTokens }));
    chain.push({ url: POLLI, model: "openai", maxTokens: 500 });

    const messages = [
      { role: "system", content: ANSWER_SYS },
      { role: "user", content: "الهدف: " + state.goal + "\n\nالنتايج:\n" + resultsText(state) }
    ];

    let best = "";
    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const body = {
          model: p.model,
          messages: messages,
          max_tokens: p.maxTokens || 500,
          temperature: 0.3
        };
        const extra = p.noReason ? { reasoning: { enabled: false } } : null;
        let text;
        try {
          text = await streamText(p.url, body, p.key, ctrl && ctrl.signal, (chunk, full) => {
            if (onDelta) onDelta(chunk, full);
          }, extra);
        } catch (err) {
          // بعض الموديلات بترفض تعطيل التفكير — نعيد المحاولة من غير الإعداد
          if (extra) {
            text = await streamText(p.url, Object.assign({}, body, { max_tokens: 2200 }), p.key, ctrl && ctrl.signal,
              (chunk, full) => { if (onDelta) onDelta(chunk, full); });
          } else throw err;
        }
        if (!text) continue;
        const check = checkArabic(text);
        if (!check.garbled && !check.colloquial) return { text: text, model: p.model };
        if (!best) best = text;
        if (onReset) onReset(); // رد تالف أو عامي — نمسحه ونجرّب نموذجًا آخر
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
      }
    }
    if (best) return { text: best, model: "fallback" };
    throw new Error("answer_failed");
  }

  window.MunjizLLM = {
    plan: plan,
    adapt: adapt,
    fixCalc: fixCalc,
    answer: answer,
    checkArabic: checkArabic,
    models: { tool: TOOL_MODELS, text: TEXT_MODELS }
  };
})();
