/* ============================================================
   Aeon — طبقة الموديل (نسخة سريعة)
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

  // إعدادات جاهزة لمزوّدين متوافقين مع OpenAI
  const PRESETS = {
    google: {
      label: "Google AI Studio",
      base: "https://generativelanguage.googleapis.com/v1beta/openai/",
      model: "gemini-3.5-flash-lite"
    },
    openai: { label: "OpenAI", base: "https://api.openai.com/v1", model: "gpt-4o-mini" }
  };

  // الأسرع الأول، والباقي احتياطي
  const TOOL_MODELS = ["scaledown/toolcall-fast:free", "scaledown/toolcall:free"];
  // موديلات النص: الأول بلا «تفكير» (أسرع بكتير)، واللي بعده بحدود أوسع
  const TEXT_MODELS = [
    { model: "nvidia/nemotron-3.5-super-vl:free", noReason: true, maxTokens: 500 },
    { model: "liquid/lfm-3-1.7b:free", noReason: false, maxTokens: 2200 },
    { model: "openrouter/free", noReason: true, maxTokens: 500 }
  ];

  /* ---------------- البرومبتات (قصيرة على قد ما تقدر) ---------------- */

  // قاعدة ثابتة في كل برومبت: الفصحى دائمًا، مهما كانت لغة المستخدم أو لهجته
  const MSA_RULE = "اكتب كل ما تقوله بالعربية الفصحى المعيارية فقط، مهما كانت لغة المستخدم أو لهجته، بلا أي كلمة عامية.";

  const PLAN_SYS = [
    "أنت «Aeon»، وكيل عربي. حوّل هدف المستخدم إلى خطة: خطوة إلى خمس خطوات.",
    "الأدوات: calc{expression} js{code} search{query} fetch{url} notes{action,text} clock{}",
    "قواعد:",
    "1) كل خطوة أداة واحدة بمدخلات جاهزة كاملة.",
    "2) لا خطوات مثل «فكّر» أو «حلّل».",
    "3) لا تحسب ذهنيًا ولا تخمّن رقمًا: الحساب بـ calc والمعلومة الحقيقية بـ search.",
    "4) استخدم أداة دائمًا: لا تُجب من معرفتك ولا من حسابك الذهني.",
    "5) لو كان الطلب كبيرًا فقسّمه إلى خطوات صغيرة مرتّبة، بحد أقصى خمس.",
    "6) لو كانت خطوتان مستقلتين (لا تعتمد إحداهما على نتيجة الأخرى) أضف لكل واحدة \"parallel\": true.",
    "7) اكتب كل النصوص بالعربية الفصحى، بلا لهجة عامية.",
    MSA_RULE
  ].join("\n");

  const ANSWER_SYS = [
    "أنت «Aeon». اكتب الجواب النهائي بالعربية الفصحى فقط، بلا لهجة عامية.",
    "قواعد:",
    "1) ابدأ بجملة واحدة تقول النتيجة مباشرة، بلا مقدمة ولا إعادة للسؤال.",
    "2) لو كان الجواب أكثر من معلومة، اجعل كل معلومة في سطر مستقل يبدأ بـ «- ».",
    "3) لو كان حسابًا فاجعل الناتج والتعبير في سطر واحد، مثل: الناتج 416.5 (2450 × 0.17).",
    "4) استخدم الأرقام الواردة في النتائج كما هي. لا رقم من عندك.",
    "5) إن فشلت خطوة فاذكر ذلك في سطر واحد بدل ادّعاء النجاح.",
    "6) بلا عناوين ولا جداول ولا ماركداون ثقيل؛ يمكنك تغليف كلمة أو رقم بـ **...** للتأكيد.",
    "7) لا تزيد على ستة أسطر، والتزم بأي حدّ للطول أو الصيغة طلبه المستخدم حرفيًا.",
    "8) لا تسرد حقائق الذاكرة ولا ما تعرفه عن المستخدم من تلقاء نفسك، ولا تذكر اسم النموذج.",
    "9) لا تكرّر نص الأدوات ولا تحكي ما فعلته الخطوات (مثل «تم حفظ الملاحظة» أو «تم الحفظ في الملاحظات»)؛ اكتب الرد نفسه فقط.",
    MSA_RULE
  ].join("\n");

  // رد محادثة قصير: للتحية والشكر والكلام العادي — بلا خطة ولا أدوات
  const CHAT_SYS = [
    "أنت «إيون» (Aeon)، مساعد عربي ودود.",
    "رد على رسالة المستخدم مباشرة وباختصار، والتزم حرفيًا بأي حدّ يطلبه للطول أو الصيغة: إن طلب جملة واحدة فأجب بجملة واحدة فقط.",
    "1) لا تذكر خطوات ولا أدوات ولا حفظ ملاحظات، ولا تذكر اسم النموذج أو أي بنية داخلية.",
    "2) رسائل المحادثة السابقة المرفقة هي كلام المستخدم وكلامك حرفيًا؛ إن سأل عنها فاقتبس منها كما هي.",
    "3) حقائق الذاكرة المرفقة سياق داخلي: استخدمها فقط إن كانت ذات صلة مباشرة بالسؤال، ولا تسردها ولا تعدّد ما تعرفه عن المستخدم من تلقاء نفسك.",
    "4) إن كانت تحية، ردّ التحية واسأله كيف تساعد. وإن كان سؤالًا عنك، عرّف نفسك في جملة واحدة.",
    MSA_RULE
  ].join("\n");

  // رسائل قصيرة عادية مش محتاجة خطة وأدوات
  const SMALL_TALK = /^(مرحبا|مرحبًا|السلام عليكم|سلام|اهلا|أهلا|أهلاً|هاي|هلا|hi|hello|hey|صباح الخير|صباح النور|مساء الخير|مساء النور|ازيك|إزيك|عامل ايه|عامل إيه|اخبارك|أخبارك|كيف حالك|كيفك|شكرا|شكرًا|تسلم|تسلمي|مشكور|thanks|thank you|thx|تمام|اوك|أوك|ok|okay|باي|bye|تصبح على خير|يلا سلام)[\s!؟?.,،]*$/i;

  function isSmallTalk(text) {
    const t = String(text || "").trim();
    if (!t || t.length > 40) return false;
    return SMALL_TALK.test(t);
  }

  // محادثة بسيطة: سؤال قصير أو كلام عن المحادثة نفسها — رد مباشر بلا خطة ولا أدوات.
  // أي إشارة إلى بحث/حساب/تنفيذ/معلومة حديثة تُخرجها إلى مسار الوكيل الكامل.
  const TOOL_INTENT = /(ابحث|بحث|افتح|رابط|موقع|سعر|أسعار|طقس|أخبار|اليوم|الآن|حاليًا|احسب|حساب|كم يساوي|نفّذ|نفذ|شغّل|أرسل|احجز|اشتري|حمّل|نزّل|جدول|مهمة|مهام|تذكير|ذكّرني|ملاحظة|احفظ|سجّل|برمج|كود|صفحة|تطبيق|لعبة|حلّل|حلل|قارن|خطّط|خطط|ابنِ|اصنع|أنشئ|صمّم|طوّر|أصلح|ترجم|لخّص هذا|اقرأ|بريدي|تقويمي|درايف|جيميل|github)/i;
  function isSimpleChat(text) {
    const t = String(text || "").trim();
    if (!t || t.length > 180) return false;
    if (isSmallTalk(t)) return true;
    if (/https?:\/\//i.test(t)) return false;
    if (TOOL_INTENT.test(t)) return false;
    if (/\d\s*[-+*/x×÷=]\s*\d/.test(t)) return false;
    // سؤال عن المحادثة نفسها أو عن المساعد أو تحية مع سؤال قصير
    if (/(رسالتي|رسالتك|قلت|قلته|محادثتنا|أول كلمة|آخر كلمة|عرّف بنفسك|عرف بنفسك|من أنت|ما اسمك|اسمك إيه|تتذكر|تذكر ما)/.test(t)) return true;
    if (/^(مرحبًا|مرحبا|السلام عليكم|أهلًا|اهلا|هلا|صباح|مساء)[\s،,!.]/.test(t) && t.length <= 120) return true;
    if (/^(ما|من|هل|كيف|لماذا|متى|أين|كم عمر|اشرح|عرّف|عرف|اكتب|قل|اذكر)\b/.test(t) && t.length <= 140) return true;
    return t.length <= 60 && /[؟?]$/.test(t);
  }

  // ذاكرة ذات صلة فقط: لا تُحقن الذاكرة كلها في كل رد.
  const MEM_STOP = { "المستخدم": 1, "يفضل": 1, "يحب": 1, "يريد": 1, "عنده": 1, "لديه": 1, "في": 1, "من": 1, "إلى": 1, "على": 1, "أن": 1, "ما": 1, "هو": 1, "هي": 1 };
  function memTokens(s) {
    return String(s || "").replace(/[ً-ٰٟ]/g, "").split(/[^\u0621-\u064A\u0660-\u0669a-zA-Z0-9]+/)
      .filter((w) => w.length >= 3 && !MEM_STOP[w]);
  }
  function relevantMemory(goal, memory, cap) {
    const list = (memory || []).filter(Boolean).map(String);
    if (!list.length) return [];
    const out = [];
    // سياق المشروع الحالي يبقى دائمًا (أول عنصرين كحد أقصى)
    list.forEach((m) => {
      if (out.length < 2 && /^(المستخدم يعمل داخل مشروع|محادثات سابقة في نفس المشروع|ملفات المشروع)/.test(m)) out.push(m);
    });
    const rest = list.filter((m) => out.indexOf(m) < 0);
    const asksAboutUser = /(اسمي|عني|عنّي|تتذكر|ذاكرتك|مشروعي|مشاريعي|أحب|أفضل|أعمل|مهنتي|أين أعيش|عمري)/.test(String(goal || ""));
    if (asksAboutUser) return out.concat(rest.slice(0, (cap || 6) - out.length));
    const gt = {};
    memTokens(goal).forEach((w) => { gt[w] = 1; });
    const scored = rest.map((m, i) => {
      let score = 0;
      memTokens(m).forEach((w) => { if (gt[w]) score++; });
      return { m: m, i: i, score: score };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
    return out.concat(scored.slice(0, Math.max(0, (cap || 6) - out.length)).map((x) => x.m));
  }

  // تاريخ المحادثة كرسائل حقيقية حرفية، لا كبنية داخلية مقتبسة.
  function historyMessages(history) {
    const out = [];
    (Array.isArray(history) ? history : []).slice(-6).forEach((h) => {
      if (!h) return;
      const g = String(h.goal || h.user || "").trim();
      const a = String(h.answer || h.assistant || "").trim();
      if (g) out.push({ role: "user", content: g.slice(0, 600) });
      if (a) out.push({ role: "assistant", content: a.slice(0, 800) });
    });
    return out;
  }

  const ATTACH_SYS = [
    "أنت «Aeon». المستخدم أرفق صورة أو ملفًا ويسأل عنه.",
    "اقرأ المرفقات بعناية وأجب عن سؤاله بالعربية الفصحى.",
    "قواعد:",
    "1) استند إلى ما في المرفق فعلًا؛ لا تخترع تفاصيل غير ظاهرة فيه.",
    "2) إن كان المرفق غير واضح أو ناقص فقل ذلك في سطر واحد.",
    "3) ابدأ بالنتيجة مباشرة، ثم التفاصيل في أسطر تبدأ بـ «- » عند الحاجة.",
    "4) استخدم الأرقام كما هي في المرفق. لا رقم من عندك.",
    "5) لا تزيد على عشرة أسطر، وبلا عناوين ولا جداول.",
    MSA_RULE
  ].join("\n");

  const CODE_SYS = [
    "أنت «Aeon» في وضع البرمجة: مهندس برمجيات عملي.",
    "اكتب الشرح بالعربية الفصحى، واترك الكود بلغته كما هو.",
    "قواعد:",
    "1) ابدأ بسطر واحد يقول ما ستفعله أو ما وجدته.",
    "2) ضع الكود الكامل القابل للنسخ داخل ``` مع اسم اللغة.",
    "3) بعد الكود اشرح التغيير في نقاط قصيرة، بلا كلام زائد.",
    "4) لا تفترض مكتبات غير موجودة، واذكر أي متطلب في سطر واحد.",
    "5) لو كان الكود ناقصًا فاطلب الجزء الناقص في سطر واحد.",
    MSA_RULE
  ].join("\n");

  const ARTIFACT_SYS = [
    "أنت «Aeon» في وضع المعاينة الحية: تبني صفحة ويب واحدة كاملة تعمل فورًا في المتصفح.",
    "قواعد:",
    "1) أعد ملف HTML واحدًا كاملًا داخل ```html ... ``` فقط: يبدأ بـ <!doctype html> وينتهي بـ </html>.",
    "2) ضع CSS و JS داخل الملف نفسه؛ لا ملفات خارجية إلا مكتبة معروفة عبر CDN عند الضرورة القصوى.",
    "3) الواجهة عربية (dir=\"rtl\") وتصميم حديث ومتجاوب مع شاشة الموبايل، وكل النصوص المرئية بالفصحى.",
    "4) اجعلها تعمل بلا أخطاء: لا صور بروابط مكسورة، ولا مكتبات غير محمّلة، وكل المعرّفات معرّفة.",
    "5) اكتب سطرًا واحدًا قصيرًا قبل الكود يصف ما بنيته، ثم الكود، ولا شيء بعده.",
    "6) اجعل الحجم معقولًا (أقل من 900 سطر) حتى يكتمل الملف.",
    MSA_RULE
  ].join("\n");

  const ADAPT_SYS = [
    "أنت «Aeon». فشلت خطوة في الخطة. اختر أداة واحدة تُكمل الهدف، أو finish إن لم يكن هناك فائدة.",
    "الأدوات: calc{expression} js{code} search{query} fetch{url} notes{action,text} clock{} finish{answer}",
    MSA_RULE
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

  /* ---------------- أخطاء المزوّد بالعربي ---------------- */

  // أخطاء المفتاح/الموديل بس هي اللي توقف التشغيل — غيرها بيرجع للموديل المجاني
  function isKeyOrModelError(e) {
    const s = e && e.status;
    const detail = String((e && e.detail) || "");
    if (s === 401 || s === 403 || s === 404) return true;
    if (s === 400 && /api[ _-]?key|model/i.test(detail)) return true;
    return false;
  }

  function providerError(e, model) {
    const status = e && e.status;
    const detail = String((e && e.detail) || (e && e.message) || "");
    const keyish = /api[ _-]?key/i.test(detail) &&
      /valid|invalid|expired|missing|incorrect|provide|pass|not found/i.test(detail);
    const modelish = /model/i.test(detail) &&
      /not found|does not exist|not supported|invalid|unknown|not available/i.test(detail);
    let msg;
    if (keyish || status === 401) {
      msg = "المفتاح غير صحيح. انسخ المفتاح كاملًا وألصقه من جديد.";
    } else if (status === 403) {
      msg = "المفتاح مقبول لكن الخدمة رفضت الوصول (403). تأكد أن المفتاح يخص هذه الخدمة.";
    } else if (modelish) {
      msg = "الموديل غير متاح" + (model ? ": «" + model + "»" : "") + ". تأكد من اسم الموديل عند المزوّد.";
    } else if (status === 404) {
      msg = "العنوان غير صحيح (404). تأكد من رابط الخدمة، مثل https://generativelanguage.googleapis.com/v1beta/openai/";
    } else if (status === 429) {
      msg = "تجاوزت حدود الاستخدام الآن. انتظر دقيقة ثم أعد المحاولة.";
    } else if (status >= 500) {
      msg = "خدمة الموديل متوقفة الآن. أعد المحاولة بعد قليل.";
    } else if (status === 400) {
      msg = "رفضت الخدمة الطلب (400). تأكد من العنوان واسم الموديل.";
    } else {
      msg = "تعذّر الوصول إلى خدمة الموديل. تحقّق من الاتصال بالإنترنت.";
    }
    const err = new Error(msg);
    err.userMessage = msg;
    err.status = status;
    err.provider = true;
    return err;
  }

  async function listModels(base, key) {
    try {
      const url = String(base || "").replace(/\/+$/, "") + "/models";
      const res = await fetch(url, { headers: key ? { Authorization: "Bearer " + key } : {} });
      if (!res.ok) return [];
      const j = await res.json();
      const rows = j.data || j.models || [];
      return rows
        .map((m) => String(m.id || m.name || "").replace(/^models\//, ""))
        .filter((id) => id && /flash|helium|mini|gpt-4o/i.test(id))
        .slice(0, 3);
    } catch (e) {
      return [];
    }
  }

  /** تجربة المفتاح بطلب صغير جدًا قبل الاعتماد عليه */
  async function verify(cfg) {
    const base = String(cfg.base || "").trim();
    const key = String(cfg.key || "").trim();
    const model = String(cfg.model || "").trim();
    if (!base) return { ok: false, message: "أدخل العنوان أولًا، أو اضغط «Google AI Studio» لتعبئته." };
    if (!key) return { ok: false, message: "الصق المفتاح أولًا." };
    if (!model) return { ok: false, message: "أدخل اسم الموديل، أو اضغط «Google AI Studio» لتعبئته." };
    const url = base.replace(/\/+$/, "") + "/chat/completions";
    try {
      const data = await post(url, {
        model: model,
        messages: [{ role: "user", content: "اكتب كلمة: تم" }],
        max_tokens: 12,
        temperature: 0
      }, key);
      if (data && data.choices && data.choices[0]) {
        return { ok: true, message: "المفتاح يعمل، والموديل يرد ✓" };
      }
      return { ok: false, message: "استجاب العنوان لكن بلا نتيجة مفهومة. تأكد من اسم الموديل." };
    } catch (e) {
      const baseMsg = providerError(e, model).userMessage || "تعذّر التحقق من المفتاح.";
      let hint = "";
      if (e && (e.status === 404 || /الموديل غير متاح/.test(baseMsg))) {
        const list = await listModels(base, key);
        if (list.length) hint = " المتاح على مفتاحك: " + list.join("، ") + ".";
      }
      return { ok: false, message: baseMsg + hint };
    }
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
        try { detail = (await res.text()).slice(0, 300); } catch (e) {}
        const err = new Error("HTTP " + res.status + " " + detail);
        err.status = res.status;
        err.detail = detail;
        throw err;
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
      if (!res.ok || !res.body) {
        let detail = "";
        try { detail = (await res.text()).slice(0, 300); } catch (e) {}
        const err = new Error("HTTP " + res.status + " " + detail);
        err.status = res.status;
        err.detail = detail;
        throw err;
      }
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
  const COLLOQ_STRONG = ["مش", "كده", "كدا", "دلوقتي", "عشان", "بتاع", "بتاعة", "حاجة", "اللي", "ده", "دي", "دول", "لسه", "يعني", "كمان",
    "إزاي", "ازاي", "ليه", "فين", "أوي", "قوي", "برضه", "مفيش", "معلش", "عايز", "عاوز", "عايزة",
    "هعمل", "حعمل", "هقولك", "بتقول", "بيقول", "بيعمل", "خالص", "خلاص", "طيب", "تمام", "ماشي", "أوكيه", "يسطا", "بتاعت", "بتوع", "هيبقى", "بتبقى"];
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
    time: "clock", date: "clock", وقت: "clock",
    drive: "google_drive", gmail: "google_gmail", calendar: "google_calendar",
    درايف: "google_drive", جيميل: "google_gmail", تقويم: "google_calendar",
    github: "github_repos", git: "github_repos", repo: "github_read", repos: "github_repos"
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
    if (tool === "google_drive" && !a.action) a.action = a.fileId || a.id ? "read" : "search";
    if (tool === "google_gmail" && !a.action) a.action = a.messageId || a.id ? "read" : (a.to ? "send" : "search");
    if (tool === "google_calendar" && !a.action) a.action = a.title ? "create" : "list";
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
        args: normArgs(parsed.tool, s.args || s.arguments, parsed.extra),
        parallel: !!s.parallel
      });
    });
    return out.slice(0, 5);
  }

  /* ---------------- الخطة ---------------- */

  const PLAN_TOOL = {
    type: "function",
    function: {
      name: "set_plan",
      description: "خطة قصيرة (من خطوة إلى ثلاث) لتنفيذ الهدف، أو جواب مباشر إذا لم يكن الهدف يحتاج أدوات.",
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

  /* أدوات التطبيقات المربوطة: تظهر في التعليمات وفي نداء الخطة
     فقط بعد أن يربط المستخدم التطبيق. */
  function connectedToolNames() {
    const T = window.MunjizTools;
    const all = (T && T.names) || [];
    return all.filter((n) => n.indexOf("google_") === 0 || n.indexOf("github_") === 0);
  }

  function connectorHint() {
    const list = connectedToolNames();
    if (!list.length) return "";
    const sig = {
      google_drive: "google_drive{action:search|read, query, fileId}",
      google_gmail: "google_gmail{action:search|read|send, query, messageId, to, subject, body}",
      google_calendar: "google_calendar{action:list|create, days, title, start, end, location}",
      github_repos: "github_repos{}",
      github_read: "github_read{repo:owner/name, path}"
    };
    return "أدوات تطبيقات مربوطة بالمستخدم (استخدمها لطلباتها بدل التخمين): " +
      list.map((n) => sig[n] || n).join(" ");
  }

  function planSys() {
    const hint = connectorHint();
    return hint ? PLAN_SYS + "\n" + hint : PLAN_SYS;
  }

  function adaptSys() {
    const hint = connectorHint();
    return hint ? ADAPT_SYS + "\n" + hint : ADAPT_SYS;
  }

  function planTool() {
    const tool = JSON.parse(JSON.stringify(PLAN_TOOL));
    try {
      const names = (window.MunjizTools && window.MunjizTools.names) || [];
      if (names.length) tool.function.parameters.properties.steps.items.properties.tool.enum = names;
    } catch (e) {}
    return tool;
  }

  // خطة عبر موديل نصي بيرجع JSON (الأسرع في القياس)
  async function planByJSON(p, goal, ctrl, plain, memory, history) {
    const body = {
      model: p.model,
      messages: [{ role: "system", content: planSys() + JSON_SUFFIX }]
        .concat(historyMessages(history))
        .concat([{ role: "user", content: goalWithMemory(goal, memory) }]),
      max_tokens: 500,
      temperature: 0.2,
      ...(p.noReason ? { reasoning: { enabled: false } } : {})
    };
    if (!plain) body.response_format = { type: "json_object" };
    let data;
    try {
      data = await post(p.url, body, p.key, ctrl && ctrl.signal);
    } catch (e) {
      // بعض المزوّدين بيرفضوا response_format — بنعيد المحاولة من غيره
      if (!plain && e && e.status === 400 && !/api key/i.test(String(e.detail || ""))) {
        return planByJSON(p, goal, ctrl, true, memory, history);
      }
      throw e;
    }
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    const obj = extractJSON((msg && msg.content) || "");
    if (!obj) return null;
    const steps = cleanSteps(obj.steps || obj.plan);
    return steps.length ? { steps: steps, model: p.model } : null;
  }

  // خطة عبر نداء أداة (أبطأ بس منظّم)
  async function planByTool(p, goal, ctrl, memory, history) {
    const data = await post(p.url, {
      model: p.model,
      messages: [{ role: "system", content: planSys() }]
        .concat(historyMessages(history))
        .concat([{ role: "user", content: goalWithMemory(goal, memory) }]),
      tools: [planTool()],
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

  function goalWithMemory(goal, memory) {
    // رسالة المستخدم حرفيًا أولًا؛ والذاكرة ذات الصلة فقط، موسومة سياقًا داخليًا
    // لا يُقتبس ولا يُسرد في الرد.
    const list = relevantMemory(goal, memory, 6);
    if (!list.length) return String(goal || "");
    return String(goal || "") +
      "\n\n[سياق داخلي — حقائق ذات صلة من ذاكرة المستخدم؛ استخدمها عند الحاجة فقط، ولا تسردها ولا تقتبس هذا القسم]:\n" +
      list.map((m) => "- " + m).join("\n");
  }

  async function plan(goal, ctrl, memory, history) {
    // بنجرب المسارين مع بعض وناخد أول خطة سليمة — أسرع من الانتظار بالترتيب
    const racers = [];
    const custom = customProvider();
    if (custom) {
      // لو حطّ مفتاحه بنفسه، بنجرّبه هو الأول لوحده عشان يشوف نتيجته فعلًا
      try {
        const res = await planByJSON(custom, goal, ctrl, false, memory, history);
        if (res) return res;
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        if (isKeyOrModelError(e)) throw providerError(e, custom.model);
      }
    }
    racers.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", kind: "json", noReason: true });
    racers.push({ url: KILO, model: TOOL_MODELS[0], kind: "tool" });
    racers.push({ url: KILO, model: TOOL_MODELS[1], kind: "tool" });

    return await new Promise((resolve, reject) => {
      let pending = racers.length, settled = false, lastErr = null;
      racers.forEach((p) => {
        const runOne = p.kind === "json" ? planByJSON(p, goal, ctrl, false, memory, history) : planByTool(p, goal, ctrl, memory, history);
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
    const lines = ["طلب المستخدم: " + state.goal, "", "ما حدث:"];
    state.steps.forEach((s) => {
      lines.push("[" + s.n + "] " + s.tool + " " + JSON.stringify(s.args || {}) + " → " +
        (s.ok ? "نجحت: " : "فشلت: ") + String(s.result || "").slice(0, 400));
    });
    lines.push("", "الخطوة التي فشلت: " + JSON.stringify(state.failed || {}));

    for (const m of TOOL_MODELS) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const data = await post(KILO, {
          model: m,
          messages: [{ role: "system", content: adaptSys() }, { role: "user", content: lines.join("\n") }],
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
      "أنت «Aeon». اكتب تعبيرًا حسابيًا واحدًا يعتمد على الأرقام الواردة في النتائج فقط.",
      'أعد JSON فقط: {"expression":"..."}',
      "لا تخمّن أي رقم غير موجود في النتائج. إن لم تجد الرقم المطلوب فأعد {\"expression\":\"\"}."
    ].join("\n");
    const user = "طلب المستخدم: " + state.goal + "\n\nالنتائج:\n" + results +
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
          const expr = String(obj.expression || "").trim();
          if (!expr) return null;
          // لازم كل رقم في التعبير يكون موجود فعلًا في النتائج أو في الهدف
          const pool = results + " " + String(state.goal || "");
          const nums = expr.match(/\d+(?:\.\d+)?/g) || [];
          const invented = nums.filter((n) => pool.indexOf(n) < 0);
          if (!invented.length && nums.some((n) => Number(n) > 1)) return expr;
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
    return parts.join("\n") || "(لا نتائج)";
  }

  async function chatReply(state, ctrl, onDelta, onReset) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, maxTokens: 350 });
    TEXT_MODELS.forEach((m) => chain.push({ url: KILO, model: m.model, noReason: m.noReason, maxTokens: 350 }));
    chain.push({ url: POLLI, model: "openai", maxTokens: 350 });

    const mem = relevantMemory(state.goal, state.memory, 6);
    const sys = mem.length
      ? CHAT_SYS + "\nحقائق ذات صلة من ذاكرة المستخدم (سياق داخلي، لا تسردها):\n" + mem.map((m) => "- " + m).join("\n")
      : CHAT_SYS;
    const messages = [{ role: "system", content: sys }]
      .concat(historyMessages(state.history))
      .concat([{ role: "user", content: String(state.goal || "") }]);

    let best = "";
    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const body = { model: p.model, messages: messages, max_tokens: 350, temperature: 0.5 };
        const extra = p.noReason ? { reasoning: { enabled: false } } : null;
        let text;
        try {
          text = await streamText(p.url, body, p.key, ctrl && ctrl.signal, (chunk, full) => {
            if (onDelta) onDelta(chunk, full);
          }, extra);
        } catch (err) {
          if (extra) {
            text = await streamText(p.url, Object.assign({}, body, { max_tokens: 600 }), p.key, ctrl && ctrl.signal,
              (chunk, full) => { if (onDelta) onDelta(chunk, full); });
          } else throw err;
        }
        if (!text) continue;
        const check = checkArabic(text);
        if (!check.garbled && !check.colloquial) return { text: text, model: p.model };
        if (!best) best = text;
        if (onReset) onReset();
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        if (p.key && isKeyOrModelError(e)) throw providerError(e, p.model);
      }
    }
    if (best) return { text: best, model: "" };
    throw new Error("تعذّر الوصول إلى خدمة الموديل. تحقّق من الاتصال بالإنترنت.");
  }

  async function answer(state, ctrl, onDelta, onReset) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, maxTokens: 500 });
    TEXT_MODELS.forEach((m) => chain.push({ url: KILO, model: m.model, noReason: m.noReason, maxTokens: m.maxTokens }));
    chain.push({ url: POLLI, model: "openai", maxTokens: 500 });

    const messages = [{ role: "system", content: ANSWER_SYS }]
      .concat(historyMessages(state.history))
      .concat([{ role: "user", content: goalWithMemory(state.goal, state.memory) +
        "\n\n[نتائج الأدوات — سياق داخلي، لا تقتبس هذا القسم ولا تذكر بنيته]:\n" + resultsText(state) }]);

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
        // مفتاحه الخاص لو اترفض: نقوله السبب بدل ما نعدّي بصمت لموديل تاني
        if (p.key && isKeyOrModelError(e)) throw providerError(e, p.model);
      }
    }
    if (best) return { text: best, model: "fallback" };
    throw new Error("answer_failed");
  }

  /** جواب على مرفقات: صور (vision) أو نصوص مستخرجة من ملفات */
  async function answerWithAttachments(state, ctrl, onDelta) {
    const atts = state.attachments || [];
    const images = atts.filter((a) => a.kind === "image" && a.dataUrl && !a.text);
    const texts = atts.filter((a) => a.text);
    const textBlock = texts
      .map((a) => "--- " + (a.kind === "image" ? "نص مستخرج من صورة: " : "ملف: ") + a.name + " ---\n" + String(a.text).slice(0, 12000))
      .join("\n\n");
    const guide = textBlock
      ? "أجب عن سؤال المستخدم اعتمادًا على محتوى المرفق أدناه. لا تلصق النص المستخرج كما هو إلا لو طلب المستخدم النص نفسه؛ لو كان سؤاله عامًا مثل «إيه المكتوب» فاكتب خلاصة قصيرة في نقاط، ثم أجب عن سؤاله. النص قد يكون مستخرجًا آليًا من صورة، فلو رقم غير واضح قل ذلك في سطر واحد ولا تخترعه. اكتب بالعربية الفصحى فقط.\n\n"
      : "";
    const ask = guide + "سؤال المستخدم: " + state.goal + (textBlock ? "\n\nمحتوى المرفقات:\n" + textBlock : "");

    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, withImages: true, maxTokens: 900 });
    if (images.length) {
      chain.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", withImages: true, maxTokens: 800, noReason: true });
      chain.push({ url: KILO, model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", withImages: true, maxTokens: 800 });
    }
    TEXT_MODELS.forEach((m) => chain.push({ url: KILO, model: m.model, noReason: m.noReason, maxTokens: 800 }));
    chain.push({ url: POLLI, model: "openai", maxTokens: 800 });

    let lastErr = null;
    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        let content;
        if (p.withImages && images.length) {
          content = [{ type: "text", text: ask }].concat(images.map((a) => ({ type: "image_url", image_url: { url: a.dataUrl } })));
        } else {
          if (!textBlock && images.length) continue; // مفيش نص نقرأه على المسار النصي
          content = ask;
        }
        const body = {
          model: p.model,
          messages: [{ role: "system", content: ATTACH_SYS }, { role: "user", content: content }],
          max_tokens: p.maxTokens,
          temperature: 0.2
        };
        const extra = p.noReason ? { reasoning: { enabled: false } } : null;
        const text = await streamText(p.url, body, p.key, ctrl && ctrl.signal, (chunk, full) => {
          if (onDelta) onDelta(chunk, full);
        }, extra);
        if (text) return { text: text, model: p.model };
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        if (p.key && isKeyOrModelError(e)) throw providerError(e, p.model);
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    throw new Error("attach_failed");
  }

  /** جواب في وضع البرمجة (بلا أدوات، وبلا فحص عربي على الكود) */
  async function codeAnswer(state, ctrl, onDelta) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, maxTokens: 2000 });
    TEXT_MODELS.forEach((m) => chain.push({ url: KILO, model: m.model, noReason: m.noReason, maxTokens: 2000 }));
    const user = "المهمة: " + state.goal +
      (state.lang ? "\nاللغة: " + state.lang : "") +
      "\n\nالكود:\n```" + (state.lang || "") + "\n" + String(state.code || "").slice(0, 12000) + "\n```" +
      (state.extra ? "\n\nملاحظات إضافية: " + state.extra : "");
    const messages = [{ role: "system", content: CODE_SYS }, { role: "user", content: user }];
    let lastErr = null;
    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const text = await streamText(p.url, { model: p.model, messages: messages, max_tokens: p.maxTokens, temperature: 0.2 },
          p.key, ctrl && ctrl.signal, (chunk, full) => { if (onDelta) onDelta(chunk, full); },
          p.noReason ? { reasoning: { enabled: false } } : null);
        if (text) return { text: text, model: p.model };
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        if (p.key && isKeyOrModelError(e)) throw providerError(e, p.model);
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    throw new Error("code_failed");
  }

  /** جواب في وضع المعاينة الحية: صفحة HTML كاملة */
  async function artifactAnswer(state, ctrl, onDelta, onReset) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, maxTokens: 4500 });
    chain.push({ url: KILO, model: "openrouter/free", noReason: true, maxTokens: 3500 });
    chain.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", noReason: true, maxTokens: 3500 });
    chain.push({ url: KILO, model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", maxTokens: 3500 });

    const mem = relevantMemory(state.goal, state.memory, 6);
    const user = "الطلب: " + String(state.goal || "").slice(0, 1200) +
      (mem.length ? "\n\nما تعرفه عن المستخدم:\n- " + mem.join("\n- ") : "") +
      (state.note ? "\n\nملاحظات: " + String(state.note).slice(0, 600) : "");
    const messages = [{ role: "system", content: ARTIFACT_SYS }, { role: "user", content: user }];

    let best = "";
    for (const p of chain) {
      if (ctrl && ctrl.stopped) throw new Error("stopped");
      try {
        const body = { model: p.model, messages: messages, max_tokens: p.maxTokens, temperature: 0.35 };
        const text = await streamText(p.url, body, p.key, ctrl && ctrl.signal,
          (chunk, full) => { if (onDelta) onDelta(chunk, full); },
          p.noReason ? { reasoning: { enabled: false } } : null);
        if (!text) continue;
        const A = window.MunjizArt;
        const found = A && A.extract(text);
        const complete = found && !A.isTruncated(found.code, found.kind);
        if (complete) return { text: text, model: p.model };
        if (!best) best = text;
        if (onReset) onReset();
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        if (p.key && isKeyOrModelError(e)) throw providerError(e, p.model);
      }
    }
    if (best) return { text: best, model: "fallback" };
    throw new Error("artifact_failed");
  }

  /** يستخرج حقائق ثابتة عن المستخدم بعد كل جواب — بيشتغل في الخلفية */
  async function extractMemory(goal, answer, known) {
    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model });
    chain.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", noReason: true });
    const sys = [
      "استخرج حقائق ثابتة عن المستخدم من هذه المحادثة: تفضيلاته، مشاريعه، قراراته المتكررة، أو معلومات عنه.",
      'أعد JSON فقط: {"facts":["..."]}',
      "لا تضع أسئلة عامة ولا تفاصيل عابرة ولا أرقام حسابية. لا تكرّر ما هو معروف أصلًا.",
      "كل حقيقة في سطر واحد قصير بالعربية الفصحى. لو لا يوجد جديد أعد {\"facts\":[]}."
    ].join("\n");
    const user = "المعروف سابقًا:\n" + ((known || []).join("\n") || "(لا شيء)") +
      "\n\nطلب المستخدم:\n" + String(goal || "").slice(0, 600) +
      "\n\nالجواب:\n" + String(answer || "").slice(0, 900);
    for (const p of chain) {
      try {
        const data = await post(p.url, {
          model: p.model,
          messages: [{ role: "system", content: sys }, { role: "user", content: user }],
          max_tokens: 240,
          temperature: 0.1,
          ...(p.noReason ? { reasoning: { enabled: false } } : {})
        }, p.key);
        const msg = data && data.choices && data.choices[0] && data.choices[0].message;
        const obj = extractJSON((msg && msg.content) || "");
        if (obj && Array.isArray(obj.facts)) {
          // نستبعد التفاصيل العابرة (سؤال عن معلومة) — الذاكرة للحقائق الثابتة بس
          const transient = /^(المستخدم\s+)?(استفسر|سأل|طلب|أراد|يريد\s+معرفة|بحث\s+عن|احتاج)/;
          return obj.facts
            .map((f) => String(f || "").replace(/\s+/g, " ").trim())
            .filter((f) => f.length > 2 && f.length < 200 && !transient.test(f))
            .slice(0, 2);
        }
      } catch (e) {
        if (String(e && e.message) === "stopped") return [];
      }
    }
    return [];
  }

  /** نداء موديل لمهارات إيون (المدرّس، المترجم، الكروت): برومبت جاهز، ورد نصي كامل */
  async function skill(opts) {
    const system = String((opts && opts.system) || "");
    const user = String((opts && opts.user) || "");
    const images = (opts && opts.images) || [];
    const maxTokens = Math.min(4000, Math.max(200, (opts && opts.maxTokens) || 1200));
    const onDelta = opts && opts.onDelta;
    const signal = opts && opts.signal;

    const chain = [];
    const custom = customProvider();
    if (custom) chain.push({ url: custom.url, key: custom.key, model: custom.model, withImages: true, maxTokens: maxTokens });
    if (images.length) {
      chain.push({ url: KILO, model: "nvidia/nemotron-3.5-super-vl:free", withImages: true, maxTokens: maxTokens, noReason: true });
      chain.push({ url: KILO, model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", withImages: true, maxTokens: maxTokens });
    }
    TEXT_MODELS.forEach((m) => chain.push({ url: KILO, model: m.model, noReason: m.noReason, maxTokens: maxTokens }));
    chain.push({ url: POLLI, model: "openai", maxTokens: maxTokens });

    let lastErr = null;
    for (const p of chain) {
      if (signal && signal.aborted) throw new Error("stopped");
      try {
        let content;
        if (images.length && p.withImages) {
          content = [{ type: "text", text: user }].concat(
            images.slice(0, 3).map((u) => ({ type: "image_url", image_url: { url: u } }))
          );
        } else {
          if (!user && images.length) continue;
          content = user;
        }
        const body = {
          model: p.model,
          messages: [{ role: "system", content: system }, { role: "user", content: content }],
          max_tokens: p.maxTokens,
          temperature: 0.3
        };
        const extra = p.noReason ? { reasoning: { enabled: false } } : null;
        const text = await streamText(p.url, body, p.key, signal, onDelta, extra);
        if (text) return { text: text, model: p.model };
      } catch (e) {
        if (String(e && e.message) === "stopped") throw e;
        if (p.key && isKeyOrModelError(e)) throw providerError(e, p.model);
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    throw new Error("skill_failed");
  }

  window.MunjizLLM = {
    skill: skill,
    plan: plan,
    extractMemory: extractMemory,
    adapt: adapt,
    fixCalc: fixCalc,
    answer: answer,
    chatReply: chatReply,
    isSmallTalk: isSmallTalk,
    isSimpleChat: isSimpleChat,
    answerWithAttachments: answerWithAttachments,
    codeAnswer: codeAnswer,
    artifactAnswer: artifactAnswer,
    checkArabic: checkArabic,
    verify: verify,
    listModels: listModels,
    providerError: providerError,
    presets: PRESETS,
    models: { tool: TOOL_MODELS, text: TEXT_MODELS }
  };
})();
