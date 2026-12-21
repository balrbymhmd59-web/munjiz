/* ============================================================
   منجز — طبقة الموديل
   ------------------------------------------------------------
   • نفس الطريق المجاني اللي مستخدم في «مونس»: بوابة Kilo
     (بدون مفاتيح، OpenAI-compatible، CORS مفتوح).
   • ترتيب الموديلات: موديلات «نداء أدوات» (tool calling) الأول
     لأنها بترجّع القرار منظّم وبسرعة، وبعدها موديلات نصية
     بترجّع JSON في الكلام.
   • فحص عربي بعد كل رد: لو الجواب فيه كلام لاتيني غريب أو تالف،
     بنعتبره مردود ونجرّب الموديل اللي بعده (retry).
   • لو كل حاجة وقعت، التطبيق بيقول للمستخدم بصراحة بدل ما يهنج.
   ============================================================ */

(function () {
  const KILO = "https://ai-gateway.kilo.ai/api/v1/chat/completions";
  const POLLI = "https://text.pollinations.ai/openai";
  const TIMEOUT_MS = 45000;

  // موديلات بتفهم tools (الأسرع أولًا)
  const TOOL_MODELS_FAST = ["scaledown/toolcall-fast:free", "scaledown/toolcall:free"];
  const TOOL_MODELS_HIGH = ["scaledown/toolcall:free", "scaledown/toolcall-fast:free"];
  // موديلات نصية (خطة بديلة) — بترجّع JSON في الكلام
  const TEXT_MODELS = [
    "nvidia/nemotron-3.5-super-vl:free",
    "openrouter/free",
    "liquid/lfm-3-1.7b:free"
  ];

  // كلمات إنجليزية مقبولة (أسماء تقنيات مالهاش بديل)
  const LATIN_OK = new Set([
    "ai", "api", "json", "url", "html", "css", "js", "python", "sql", "http", "https",
    "github", "google", "youtube", "whatsapp", "wikipedia", "openai", "gpt", "ok", "pdf",
    "cpu", "ram", "gpu", "id", "usd", "egp", "eur"
  ]);

  function settings() {
    return (window.MunjizStore && window.MunjizStore.settings()) || {};
  }

  function toolModels() {
    return settings().quality === "high" ? TOOL_MODELS_HIGH : TOOL_MODELS_FAST;
  }

  // مفتاح المستخدم الخاص (اختياري) — لو حطّه في «أنا» بنستخدمه الأول
  function customProvider() {
    const s = settings();
    if (s.apiBase && s.apiKey && s.apiModel) {
      return {
        url: String(s.apiBase).replace(/\/+$/, "") + "/chat/completions",
        key: s.apiKey,
        models: [s.apiModel]
      };
    }
    return null;
  }

  /* ---------------- نداء واحد ---------------- */

  async function post(url, body, key, signal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    try {
      const headers = { "Content-Type": "application/json" };
      if (key) headers.Authorization = "Bearer " + key;
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!res.ok) {
        let detail = "";
        try { detail = (await res.text()).slice(0, 200); } catch (e) {}
        throw new Error("HTTP " + res.status + (detail ? " " + detail : ""));
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  /* ---------------- فحص الجودة العربي ---------------- */

  function checkArabic(text) {
    const t = String(text || "").trim();
    const reasons = [];
    const letters = t.match(/\p{L}/gu) || [];
    const arabic = (t.match(/[\u0600-\u06FF]/g) || []).length;
    const ratio = letters.length ? arabic / letters.length : 0;
    const latin = (t.match(/[A-Za-z]{3,}/g) || []).filter((w) => !LATIN_OK.has(w.toLowerCase()));
    const broken = (t.match(/\uFFFD/g) || []).length;

    let score = 3;
    if (!t) return { score: -5, garbled: true, reasons: ["empty"] };
    if (ratio < 0.9) { score -= 1; reasons.push("mixed"); }
    if (ratio < 0.6) { score -= 3; reasons.push("not-arabic"); }
    if (latin.length > 2) { score -= 2; reasons.push("latin-words"); }
    if (broken) { score -= 3; reasons.push("broken-chars"); }
    if (t.length < 12) { score -= 1; reasons.push("too-short"); }
    return { score, garbled: score <= 0, reasons };
  }

  /* ---------------- استخراج JSON من نص ---------------- */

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

  /* ---------------- أوصاف الموديل ---------------- */

  const PLAN_SYS = [
    "أنت «منجز»، وكيل ذكي عربي بيخطط قبل ما ينفّذ.",
    "مهمتك: تحوّل هدف المستخدم لخطة قصيرة عملية (3 لـ5 خطوات) تتنفّذ بالأدوات دي بس:",
    "- calc: حساب تعبير رياضي (args: expression)",
    "- js: تشغيل كود JavaScript قصير لمعالجة نص/أرقام/بيانات (args: code)",
    "- search: بحث في الويب عن معلومة (args: query)",
    "- fetch: قراءة صفحة ويب كنص (args: url)",
    "- notes: حفظ/قراءة ملاحظات محلية (args: action = save|read|clear، و text)",
    "- clock: التاريخ والوقت الحالي (args: {})",
    "قواعد:",
    "1) كل خطوة أداة واحدة حقيقية — ممنوع خطوات زي «فكّر» أو «حلّل».",
    "2) خطوات واقعية: لو الهدف محتاج معلومة من النت ابدأ بـ search.",
    "3) لو الهدف حسابي، استخدم calc مش الحساب الذهني.",
    "4) اكتب thought قصير بالعربي، وعناوين الخطوات بالعربي.",
    "5) ممنوع أي محتوى ضار أو مخالف. لو الهدف مؤذي، ارفض بخطوة واحدة تشرح كده."
  ].join("\n");

  const DECIDE_SYS = [
    "أنت «منجز»، وكيل ذكي عربي بينفّذ خطة خطوة خطوة.",
    "في كل دور بتشوف: الهدف، الخطة، ونتايج الخطوات اللي اتنفذت. وتقرر الخطوة الجاية — واحدة بس.",
    "اختيار الأداة:",
    "- محتاج معلومة من الويب أو حقيقة حديثة → search",
    "- محتاج تفاصيل من صفحة معيّنة → fetch (بعد search أو لو معاك الرابط)",
    "- أي حساب → calc (مش حساب ذهني)",
    "- معالجة نص/بيانات/ترتيب/مقارنة برمجية → js",
    "- تسجيل نتيجة أو قراءة ملاحظات سابقة → notes",
    "- تاريخ/وقت/يوم الأسبوع → clock",
    "- خلصت أو معاك كل اللي محتاجه → finish (بجواب نهائي بالعربي)",
    "قواعد:",
    "1) متكررش نفس الأداة بنفس المدخلات لو نتيجتها موجودة — استخدم النتيجة اللي معاك.",
    "2) الجواب النهائي في finish لازم يكون بالعربي، واضح، ومبني على نتايج الأدوات مش على تخمين.",
    "3) أي رقم بتستخدمه في الحساب لازم يكون من نتيجة أداة (بحث أو قراءة صفحة) أو من الهدف نفسه — ممنوع تخمّن رقم من دماغك. لو نتيجة البحث فيها أكتر من سعر، اختار واحد واذكر إنه هو اللي استخدمته.",
    "4) لو الأداة رجّعت خطأ مرتين، جرّب طريقة تانية أو خلّص بجواب بيشرح اللي اتوصلت له.",
    "5) متكررش خطوة نجحت خلاص: لو notes حفظت نتيجة، يبقى اتحفظت — متعملهاش تاني. ولو النتيجة اللي معاك كفاية، خلّص بـ finish بدل ما تلف.",
    "6) متكتبش أي حاجة خارج نداء الأداة."
  ].join("\n");

  /* ---------------- استدعاء مع سلسلة موديلات ---------------- */

  async function tryToolCall({ messages, tools, toolChoice, models, maxTokens, ctrl, validate }) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.models[0], id: "custom" });
    for (const m of models) chain.push({ url: KILO, key: null, model: m, id: "kilo" });

    const attempts = [];
    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const body = {
          model: p.model,
          messages: messages,
          tools: tools,
          max_tokens: maxTokens || 1400,
          temperature: 0.2
        };
        if (toolChoice) body.tool_choice = toolChoice;
        const data = await post(p.url, body, p.key, ctrl && ctrl.signal);
        const choice = data && data.choices && data.choices[0];
        const msg = (choice && choice.message) || {};
        const call = (msg.tool_calls || [])[0];
        let name = "", args = {}, text = msg.content || "";
        if (call && call.function) {
          name = call.function.name || "";
          const raw = call.function.arguments || "{}";
          try { args = typeof raw === "string" ? JSON.parse(raw) : raw; }
          catch (e) { args = extractJSON(raw) || {}; }
        } else if (text) {
          const obj = extractJSON(text);
          if (obj) { name = obj.tool || obj.name || ""; args = obj.args || obj.arguments || {}; }
        }
        const cand = { tool: name, args: args, text: text, provider: p.id, model: p.model };
        attempts.push(cand);
        if (validate(cand)) {
          cand.attempts = attempts.length;
          window.__lastLLM = cand;
          return cand;
        }
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        attempts.push({ provider: p.id, model: p.model, error: String((e && e.message) || e) });
      }
    }
    const err = new Error("all_models_failed");
    err.attempts = attempts;
    throw err;
  }

  /* ---------------- تطبيع الخطة ---------------- */

  const TOOL_ALIASES = {
    calculator: "calc", math: "calc", حساب: "calc",
    code: "js", javascript: "js", كود: "js", execute: "js",
    web_search: "search", google: "search", بحث: "search",
    read: "fetch", browse: "fetch", open: "fetch", url: "fetch", قراءة: "fetch",
    memory: "notes", scratchpad: "notes", note: "notes", ملاحظات: "notes",
    time: "clock", date: "clock", وقت: "clock"
  };

  function normTool(name) {
    const n = String(name || "").trim().toLowerCase();
    const map = TOOL_ALIASES[n] || n;
    return window.MunjizTools.TOOLS[map] ? map : "";
  }

  function normArgs(tool, args) {
    const a = args && typeof args === "object" ? Object.assign({}, args) : {};
    // لو الموديل بعت المدخل كـ {query:"..."} لأداة calc، بنصلّحها
    if (tool === "calc" && !a.expression) a.expression = a.expr || a.formula || a.text || a.input || "";
    if (tool === "js" && !a.code) a.code = a.source || a.script || a.text || "";
    if (tool === "search" && !a.query) a.query = a.q || a.text || a.search || "";
    if (tool === "fetch" && !a.url) a.url = a.link || a.href || a.text || "";
    if (tool === "notes" && !a.action) a.action = a.text ? "save" : "read";
    return a;
  }

  function normalizePlan(cand) {
    const steps = (cand.args && (cand.args.steps || cand.args.plan)) || [];
    if (!Array.isArray(steps) || !steps.length) return null;
    const out = [];
    for (const s of steps.slice(0, 5)) {
      const tool = normTool(s && (s.tool || s.name));
      if (!tool) continue;
      out.push({
        title: String((s && (s.title || s.description || s.step)) || "").slice(0, 120) || window.MunjizTools.TOOLS[tool].label,
        tool: tool,
        args: normArgs(tool, s && (s.args || s.arguments))
      });
    }
    if (!out.length) return null;
    return {
      thought: String((cand.args && cand.args.thought) || cand.text || "").trim(),
      steps: out
    };
  }

  /* ---------------- الخطة ---------------- */

  async function plan(goal, ctrl) {
    const messages = [
      { role: "system", content: PLAN_SYS },
      { role: "user", content: "الهدف: " + goal }
    ];

    // (أ) موديلات نداء الأدوات — الخطة بترجع كـ tool call منظّم
    try {
      const cand = await tryToolCall({
        messages: messages,
        tools: [window.MunjizTools.PLAN_SCHEMA],
        toolChoice: { type: "function", function: { name: "set_plan" } },
        models: toolModels(),
        maxTokens: 1400,
        ctrl: ctrl,
        validate: (c) => c.tool === "set_plan" && !!normalizePlan(c)
      });
      const p = normalizePlan(cand);
      p.model = cand.model;
      return p;
    } catch (e) {
      if (String(e && e.message) === "stopped") throw e;
    }

    // (ب) موديلات نصية — بنطلب JSON في الكلام
    const textSys =
      PLAN_SYS +
      '\n\nرد بـ JSON بس، بالشكل ده بالحرف: {"thought":"...","steps":[{"title":"...","tool":"calc","args":{"expression":"..."}}]}';
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.models[0] });
    for (const m of TEXT_MODELS) chain.push({ url: KILO, key: null, model: m });
    chain.push({ url: POLLI, key: null, model: "openai" });

    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const data = await post(
          p.url,
          {
            model: p.model,
            messages: [{ role: "system", content: textSys }, { role: "user", content: "الهدف: " + goal }],
            max_tokens: 3000,
            temperature: 0.25
          },
          p.key,
          ctrl && ctrl.signal
        );
        const text = data && data.choices && data.choices[0] && data.choices[0].message
          ? String(data.choices[0].message.content || "")
          : "";
        const obj = extractJSON(text);
        if (!obj) continue;
        const fake = { args: obj, text: "", model: p.model, provider: "text" };
        const norm = normalizePlan(fake);
        if (norm) { norm.model = p.model; return norm; }
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
      }
    }
    throw new Error("plan_failed");
  }

  /* ---------------- قرار خطوة ---------------- */

  function historyText(state) {
    const lines = [];
    lines.push("الهدف: " + state.goal);
    lines.push("");
    lines.push("الخطة:");
    (state.plan || []).forEach((s, i) => {
      lines.push((i + 1) + ") " + s.title + " [" + s.tool + "] " + JSON.stringify(s.args || {}));
    });
    lines.push("");
    lines.push("اللي اتنفّذ:");
    if (!state.steps || !state.steps.length) {
      lines.push("(لسه مفيش حاجة)");
    } else {
      state.steps.forEach((s) => {
        const res = String(s.result || "").slice(0, 900);
        lines.push(
          "[" + s.n + "] " + s.tool + " " + JSON.stringify(s.args || {}) +
          " → " + (s.ok ? "نجحت" : "فشلت") + ":\n" + res
        );
      });
    }
    lines.push("");
    lines.push("الخطوة الجاية إيه؟");
    return lines.join("\n");
  }

  async function decide(state, ctrl, noRetry) {
    const tools = window.MunjizTools.schemas.concat([window.MunjizTools.FINISH_SCHEMA]);
    const messages = [
      { role: "system", content: DECIDE_SYS },
      { role: "user", content: historyText(state) }
    ];

    const validate = (c) => {
      if (!c.tool) return false;
      if (c.tool === "finish") {
        const ans = String((c.args && c.args.answer) || "").trim();
        return ans.length > 1;
      }
      return !!window.MunjizTools.TOOLS[c.tool];
    };

    // (أ) نداء أدوات
    let decision = null;
    try {
      const cand = await tryToolCall({
        messages: messages,
        tools: tools,
        models: toolModels(),
        maxTokens: 900,
        ctrl: ctrl,
        validate: validate
      });
      decision = {
        tool: cand.tool,
        args: normArgs(cand.tool, cand.args),
        thought: String(cand.text || "").trim(),
        model: cand.model
      };
    } catch (e) {
      if (String(e && e.message) === "stopped") throw e;
    }

    // (ب) موديلات نصية
    if (!decision) {
      const textSys =
        DECIDE_SYS +
        '\n\nرد بـ JSON بس بالشكل: {"thought":"سبب قصير بالعربي","tool":"اسم الأداة","args":{...}}\n' +
        'أسماء الأدوات المسموحة: calc, js, search, fetch, notes, clock, finish.';
      const chain = [];
      const custom = customProvider();
      if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.models[0] });
      for (const m of TEXT_MODELS) chain.push({ url: KILO, key: null, model: m });
      chain.push({ url: POLLI, key: null, model: "openai" });

      for (const p of chain) {
        if (ctrl && ctrl.stopped) throw new Error("stopped");
        try {
          const data = await post(
            p.url,
            {
              model: p.model,
              messages: [{ role: "system", content: textSys }, { role: "user", content: historyText(state) }],
              max_tokens: 2500,
              temperature: 0.25
            },
            p.key,
            ctrl && ctrl.signal
          );
          const text = data && data.choices && data.choices[0] && data.choices[0].message
            ? String(data.choices[0].message.content || "")
            : "";
          const obj = extractJSON(text);
          if (!obj) continue;
          const toolName = obj.tool === "finish" ? "finish" : normTool(obj.tool);
          if (!toolName) continue;
          const cand = { tool: toolName, args: normArgs(toolName, obj.args || {}), thought: String(obj.thought || "").trim(), model: p.model };
          if (validate({ tool: cand.tool, args: cand.args })) { decision = cand; break; }
        } catch (e) {
          if (String(e && e.message) === "stopped") throw e;
        }
      }
    }

    if (!decision) throw new Error("decide_failed");

    // لو الموديل مبعش سطر تفكير، بنكتبه من الأداة نفسها بالعربي
    if (!decision.thought) {
      decision.thought =
        decision.tool === "finish"
          ? "معايا اللي محتاجه — بسلّم الجواب."
          : window.MunjizTools.describe(decision.tool, decision.args);
    }

    // فحص جودة العربي في سطر التفكير والجواب (لو تالف، بنحاول تاني مرة واحدة)
    const target = decision.tool === "finish" ? decision.args.answer : decision.thought;
    const check = checkArabic(target);
    if (check.garbled && !noRetry) {
      // محاولة تانية واحدة بموديل تاني، وبعدها بنقبل النتيجة زي ما هي
      try {
        const retry = await decide(state, ctrl, true);
        retry.retried = true;
        return retry;
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
      }
    }
    decision.quality = check;
    return decision;
  }

  /* ---------------- إنهاء اضطراري ---------------- */

  async function forceFinish(state, ctrl) {
    const messages = [
      { role: "system", content: DECIDE_SYS + "\n\nلازم تخلّص دلوقتي: استخدم finish بجواب نهائي بالعربي مبني على اللي اتنفّذ." },
      { role: "user", content: historyText(state) }
    ];
    try {
      const cand = await tryToolCall({
        messages: messages,
        tools: [window.MunjizTools.FINISH_SCHEMA],
        toolChoice: { type: "function", function: { name: "finish" } },
        models: toolModels(),
        maxTokens: 900,
        ctrl: ctrl,
        validate: (c) => c.tool === "finish" && String((c.args && c.args.answer) || "").trim().length > 1
      });
      return String(cand.args.answer).trim();
    } catch (e) {
      if (String(e && e.message) === "stopped") throw e;
    }
    // بديل محلي: نلخّص اللي اتنفّذ من غير موديل
    const last = (state.steps || []).slice(-1)[0];
    if (last && last.ok) {
      return "وصلت لآخر خطوة في الخطة. آخر نتيجة من «" + last.tool + "»:\n" + String(last.result || "").slice(0, 800);
    }
    return "مقدرتش أكمّل الهدف ده دلوقتي. جرّب تصيغه أبسط أو تبدأ بخطوة واحدة واضحة.";
  }

  window.MunjizLLM = {
    plan: plan,
    decide: decide,
    forceFinish: forceFinish,
    checkArabic: checkArabic,
    models: { tool: toolModels, text: TEXT_MODELS }
  };
})();
