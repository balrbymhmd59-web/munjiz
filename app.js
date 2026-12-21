/* ============================================================
   منجز — الواجهة (نسخة نظيفة، بالفصحى)
   ------------------------------------------------------------
   الرئيسية: ترحيب في النص، وكبسولة إدخال واحدة في الأسفل
   (ميك + خانة + زر). القائمة في الهيدر فيها كل الحاجات الثانوية.
   شاشة التشغيل: الهدف، سطور الخطوات (تفتح بالضغط)، والجواب الكبير.
   التوجيه: #/new  #/runs  #/run/<id>
   ============================================================ */

(function () {
  const S = window.MunjizStore;
  const T = window.MunjizTools;
  const view = document.getElementById("view");
  const topbar = document.getElementById("topbar");
  const composer = document.getElementById("composer");
  const goalInput = document.getElementById("goal");
  const sendBtn = document.getElementById("send-btn");
  const micBtn = document.getElementById("mic-btn");
  const toastEl = document.getElementById("toast");
  const sheet = document.getElementById("sheet");
  const sheetTitle = document.getElementById("sheet-title");
  const sheetBody = document.getElementById("sheet-body");

  let active = null;                       // { runId, stop }
  let streamEl = null;                     // عنصر نص الجواب في الستريمنج
  let live = { active: false, text: "" };  // حالة الستريمنج الحالية
  let online = navigator.onLine;           // حالة الشبكة (بتتحدّث من أحداث المتصفح)
  let installPrompt = null;                // حدث تثبيت التطبيق (كروم/أندرويد)
  let installed = false;                   // اتثبّت خلاص؟

  /* ---------------- أدوات صغيرة ---------------- */

  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { toastEl.hidden = true; }, 2200);
  }

  function fmtTime(ts) {
    if (!ts) return "";
    try {
      return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
        .format(new Date(ts));
    } catch (e) { return ""; }
  }

  const fmtSecs = (ms) => {
    if (!ms && ms !== 0) return "";
    if (ms < 100) return "فوري";
    return ms < 1000 ? ms + " م.ث" : (ms / 1000).toFixed(1) + " ث";
  };

  const STATUS = { running: "جارٍ", done: "مكتمل", stopped: "متوقف", error: "تعذّر" };

  /* ---------------- المظهر ---------------- */

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t === "dark" ? "#0a0912" : "#ffffff");
  }

  function toggleTheme() {
    const next = S.settings().theme === "dark" ? "light" : "dark";
    S.setSettings({ theme: next });
    applyTheme(next);
    toast(next === "dark" ? "المظهر الغامق" : "المظهر الفاتح");
  }

  /* ---------------- التثبيت (PWA) ---------------- */

  const isStandalone = () =>
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true;

  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  function setupInstall() {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      installPrompt = e;
      refreshMenuIfOpen();
    });
    window.addEventListener("appinstalled", () => {
      installed = true;
      installPrompt = null;
      toast("تم تثبيت منجز");
    });
  }

  // لو القايمة مفتوحة، بنحدّثها عشان يظهر زرار التثبيت فورًا
  function refreshMenuIfOpen() {
    if (!sheet.hidden && sheetTitle.textContent === "القائمة") openMenu();
  }

  async function doInstall() {
    if (installPrompt) {
      installPrompt.prompt();
      try {
        const res = await installPrompt.userChoice;
        if (res && res.outcome === "accepted") toast("جارٍ التثبيت…");
      } catch (e) {}
      installPrompt = null;
      closeSheet();
      return;
    }
    openInstallHelp();
  }

  function openInstallHelp() {
    const ios = isIOS();
    openSheet("تثبيت التطبيق",
      (ios
        ? '<p class="small-note" style="text-align:right;font-size:14px;line-height:2;margin:0 0 14px">' +
          "لتثبيت منجز على الآيفون من متصفح سفاري:" +
          "<br>1) اضغط زر المشاركة في أسفل الشاشة (المربّع الذي يخرج منه سهم)." +
          "<br>2) اختر «إضافة إلى الشاشة الرئيسية»." +
          "<br>3) اضغط «إضافة» في أعلى الشاشة." +
          "<br><br>بعدها يفتح منجز كتطبيق مستقل، بلا شريط عنوان." +
          "</p>"
        : '<p class="small-note" style="text-align:right;font-size:14px;line-height:2;margin:0 0 14px">' +
          "لتثبيت منجز على أندرويد من متصفح كروم:" +
          "<br>1) اضغط قائمة النقاط الثلاث في أعلى المتصفح." +
          "<br>2) اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»." +
          "<br>3) أكّد التثبيت." +
          "<br><br>بعدها يفتح منجز كتطبيق مستقل، بلا شريط عنوان." +
          "</p>") +
      (isStandalone() ? '<p class="hint">منجز مفتوح الآن كتطبيق مثبَّت.</p>' : ""));
  }

  /* ---------------- أيقونات ---------------- */

  const ICON = {
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
    runs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    theme: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="4.2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M18.4 5.6l-1.5 1.5M7.1 16.9l-1.5 1.5"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7.5 19l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 13.6H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.7 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1A1.6 1.6 0 0 0 16.5 5l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.5z"/></svg>',
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M9 12.5h7M9 16h5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 8.2v.2"/></svg>',
    offline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M8.5 15.5a5 5 0 0 1 6.4-.6M5 12a10 10 0 0 1 4-2.3M15.5 9.6A10 10 0 0 1 19 12M12 19v.2"/></svg>',
    install: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 4v10M8 10.5l4 4 4-4"/><path d="M5 18.5h14"/></svg>'
  };

  /* ---------------- الشيت ---------------- */

  function openSheet(title, html) {
    sheetTitle.textContent = title;
    sheetBody.innerHTML = html;
    sheet.hidden = false;
  }
  const closeSheet = () => { sheet.hidden = true; };
  sheet.addEventListener("click", (e) => { if (e.target.closest("[data-close-sheet]")) closeSheet(); });

  /* ---------------- القائمة ---------------- */

  // زرار التثبيت يظهر لو المتصفح عرض التثبيت، أو على آيفون (سفاري مش بيبعت الحدث)
  function showInstallItem() {
    if (isStandalone() || installed) return false;
    return !!installPrompt || isIOS();
  }

  function openMenu() {
    const dark = S.settings().theme === "dark";
    openSheet("القائمة",
      '<button class="menu-item" id="m-runs"><span class="ico">' + ICON.runs + "</span>التشغيلات السابقة<small>" + S.runs().length + "</small></button>" +
      '<button class="menu-item" id="m-theme"><span class="ico">' + ICON.theme + "</span>المظهر" +
      "<small>" + (dark ? "غامق" : "فاتح") + "</small></button>" +
      '<button class="menu-item" id="m-settings"><span class="ico">' + ICON.gear + "</span>الإعدادات</button>" +
      '<button class="menu-item" id="m-notes"><span class="ico">' + ICON.note + "</span>ملاحظاتي<small>" + S.notes().length + "</small></button>" +
      (showInstallItem()
        ? '<button class="menu-item" id="m-install"><span class="ico">' + ICON.install + "</span>ثبّت التطبيق<small>›</small></button>"
        : "") +
      '<button class="menu-item" id="m-about"><span class="ico">' + ICON.info + "</span>عن منجز</button>");

    const inst = document.getElementById("m-install");
    if (inst) inst.addEventListener("click", doInstall);

    document.getElementById("m-runs").addEventListener("click", () => { closeSheet(); location.hash = "#/runs"; });
    document.getElementById("m-theme").addEventListener("click", () => { toggleTheme(); closeSheet(); });
    document.getElementById("m-settings").addEventListener("click", openSettings);
    document.getElementById("m-notes").addEventListener("click", openNotes);
    document.getElementById("m-about").addEventListener("click", openAbout);
  }

  function openSettings() {
    const s = S.settings();
    openSheet("الإعدادات",
      '<div class="field"><label>سرعة الرد</label><div class="seg" id="seg-speed">' +
      '<button data-q="fast" class="' + (s.quality !== "high" ? "on" : "") + '">أسرع</button>' +
      '<button data-q="high" class="' + (s.quality === "high" ? "on" : "") + '">أدق</button></div>' +
      '<p class="hint">الوضع الافتراضي هو «أسرع». اختر «أدق» إذا كانت الردود ضعيفة.</p></div>' +
      '<div class="field"><label>أقصى عدد خطوات</label><select id="sel-steps">' +
      [3, 4, 5, 6, 8].map((n) => '<option value="' + n + '"' + (Number(s.maxSteps) === n ? " selected" : "") + ">" + n + "</option>").join("") +
      "</select></div>" +
      '<div class="field"><label>نموذجك الخاص (اختياري)</label>' +
      '<div class="seg" id="preset-row">' +
      '<button type="button" data-preset="google">Google AI Studio</button>' +
      '<button type="button" data-preset="openai">OpenAI</button>' +
      "</div>" +
      '<input id="api-base" placeholder="https://api.openai.com/v1" value="' + esc(s.apiBase) + '" dir="ltr" style="margin-top:10px">' +
      '<input id="api-key" type="password" placeholder="الصق المفتاح هنا" value="' + esc(s.apiKey) + '" dir="ltr" style="margin-top:8px">' +
      '<input id="api-model" placeholder="gemini-3.5-flash-lite" value="' + esc(s.apiModel) + '" dir="ltr" style="margin-top:8px">' +
      '<button class="btn-check" id="test-key" style="margin-top:10px">تحقّق من المفتاح</button>' +
      '<p class="hint" id="key-status"></p>' +
      '<p class="hint">اضغط «Google AI Studio» فيُكتب العنوان والموديل وحدهما، ويبقى عليك لصق المفتاح. يُحفظ على جهازك فقط.</p></div>' +
      '<button class="btn-wide" id="save-settings">حفظ</button>');

    sheetBody.querySelectorAll("#seg-speed button").forEach((b) => {
      b.addEventListener("click", () => {
        S.setSettings({ quality: b.dataset.q });
        sheetBody.querySelectorAll("#seg-speed button").forEach((x) => x.classList.toggle("on", x === b));
      });
    });
    const statusEl = document.getElementById("key-status");
    const setStatus = (text, ok) => {
      statusEl.textContent = text || "";
      statusEl.style.color = ok === true ? "var(--ok)" : ok === false ? "var(--danger)" : "var(--dim)";
    };
    const presets = (window.MunjizLLM && window.MunjizLLM.presets) || {};
    Object.keys(presets).forEach((k) => {
      const p = presets[k];
      if (s.apiBase === p.base && s.apiModel === p.model) {
        const b = sheetBody.querySelector('#preset-row button[data-preset="' + k + '"]');
        if (b) b.classList.add("on");
      }
    });
    sheetBody.querySelectorAll("#preset-row button").forEach((b) => {
      b.addEventListener("click", () => {
        const p = presets[b.dataset.preset];
        if (!p) return;
        document.getElementById("api-base").value = p.base;
        document.getElementById("api-model").value = p.model;
        sheetBody.querySelectorAll("#preset-row button").forEach((x) => x.classList.toggle("on", x === b));
        setStatus("تم تعبئة العنوان والموديل. الصق المفتاح ثم اضغط «تحقّق من المفتاح».", null);
        const k = document.getElementById("api-key");
        if (!k.value) k.focus();
      });
    });
    document.getElementById("test-key").addEventListener("click", async () => {
      const base = document.getElementById("api-base").value.trim();
      const key = document.getElementById("api-key").value.trim();
      const model = document.getElementById("api-model").value.trim();
      if (!key) { setStatus("الصق المفتاح أولًا.", false); return; }
      setStatus("جارٍ التحقق…", null);
      try {
        const r = await window.MunjizLLM.verify({ base: base, key: key, model: model });
        setStatus(r.message, !!r.ok);
        if (r.ok) S.setSettings({ apiBase: base, apiKey: key, apiModel: model });
      } catch (e) {
        setStatus("تعذّر التحقق. تأكد من الاتصال ثم أعد المحاولة.", false);
      }
    });
    document.getElementById("save-settings").addEventListener("click", () => {
      S.setSettings({
        maxSteps: Number(document.getElementById("sel-steps").value),
        apiBase: document.getElementById("api-base").value.trim(),
        apiKey: document.getElementById("api-key").value.trim(),
        apiModel: document.getElementById("api-model").value.trim()
      });
      closeSheet();
      toast("تم الحفظ");
    });
  }

  function openNotes() {
    const notes = S.notes();
    openSheet("ملاحظاتي",
      notes.length
        ? notes.slice(0, 30).map((n) => '<div class="note-item">' + esc(n.text) + "<time>" + esc(fmtTime(n.at)) + "</time></div>").join("") +
          '<button class="menu-item" id="clear-notes" style="color:var(--danger)">مسح الملاحظات</button>'
        : '<p class="empty">لا توجد ملاحظات بعد. أداة «ملاحظات» تحفظ هنا عندما تطلب منها ذلك.</p>');
    const clr = document.getElementById("clear-notes");
    if (clr) clr.addEventListener("click", () => { S.clearNotes(); openNotes(); toast("تم المسح"); });
  }

  function openAbout() {
    openSheet("عن منجز",
      '<p class="small-note" style="text-align:right;font-size:14px;line-height:2;margin:0">' +
      "منجز وكيل ذكي يعمل داخل المتصفح: يضع خطة، وينفّذها بأدوات حقيقية (حساب، بحث، قراءة صفحات، برمجة، ملاحظات)، ويعرض كل خطوة أثناء تنفيذها." +
      "<br><br>لا حساب ولا خادم؛ التشغيلات محفوظة على جهازك. النموذج مجاني، لذا قد يستغرق الرد ثوانٍ وقد يبطؤ عند زيادة الاستخدام." +
      "<br><br>الإصدار 2.1</p>");
  }

  /* ---------------- الرئيسية ---------------- */

  function weekdayGreeting() {
    try {
      const day = new Intl.DateTimeFormat("ar-EG", { weekday: "long" }).format(new Date());
      return "نتمنى لك يوم " + day + " سعيدًا";
    } catch (e) {
      return "أهلاً بك";
    }
  }

  function renderHome() {
    composer.hidden = false;
    topbar.innerHTML =
      '<div class="title"></div>' +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    view.innerHTML = online
      ? '<section class="home">' +
        '<p class="hi">' + esc(weekdayGreeting()) + "</p>" +
        '<p class="ask">كيف أستطيع مساعدتك اليوم؟</p>' +
        "</section>"
      : '<section class="home offline">' +
        '<div class="offline-mark">' + ICON.offline + "</div>" +
        '<p class="ask">لا يوجد اتصال بالإنترنت</p>' +
        '<p class="hi" style="margin-top:10px;font-size:15px;line-height:1.9">يمكنك فتح تشغيلاتك السابقة، أما بدء تشغيل جديد فيحتاج اتصالًا.</p>' +
        '<a class="btn-ghost" href="#/runs" style="margin-top:18px;padding:12px 22px;border-radius:999px;background:var(--bg-soft);font-weight:700;font-size:14px">التشغيلات السابقة</a>' +
        "</section>";

    document.getElementById("menu-btn").addEventListener("click", openMenu);
    updateSendButton();
    if (!goalInput.value) goalInput.placeholder = "اسأل منجز";
  }

  function updateSendButton() {
    const has = goalInput.value.trim().length > 0;
    sendBtn.classList.toggle("accent", has);
    sendBtn.innerHTML = has
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  }

  function openExamples() {
    const examples = [
      "احسب 17% من 2450 وأخبرني بالناتج",
      "ما عدد سكان اليابان وأكبر ثلاث مدن فيها؟",
      "ابحث عن سعر الدولار اليوم في مصر واحسب 200 دولار بالجنيه",
      "احسب الفرق بين 12 مارس و4 يوليو",
      "سجّل في الملاحظات: مقابلة يوم الأحد الساعة الخامسة"
    ];
    openSheet("أمثلة",
      examples.map((e, i) => '<button class="menu-item" data-ex="' + i + '">' + esc(e) + "</button>").join(""));
    sheetBody.querySelectorAll("[data-ex]").forEach((b) => {
      b.addEventListener("click", () => {
        goalInput.value = examples[Number(b.dataset.ex)];
        closeSheet();
        updateSendButton();
        goalInput.focus();
      });
    });
  }

  /* ---------------- بدء تشغيل ---------------- */

  function startRun(text) {
    const goal = String(text == null ? goalInput.value : text).trim();
    if (goal.length < 3) { toast("اكتب هدفًا أولًا"); return; }
    if (active) { toast("هناك تشغيل قائم بالفعل"); return; }
    if (!online) { toast("بدء تشغيل جديد يحتاج اتصالًا بالإنترنت"); return; }

    goalInput.value = "";
    updateSendButton();

    const started = window.MunjizAgent.start(goal, {
      onRun: (run) => { location.hash = "#/run/" + run.id; },
      onPlan: refreshRun,
      onStep: refreshRun,
      onStepDone: refreshRun,
      onAnswerStart: () => { live = { active: true, text: "" }; refreshRun(); },
      onAnswerDelta: (run, full) => {
        live.text = full;
        if (streamEl) streamEl.textContent = full;
        else refreshRun();
      },
      onAnswerReset: () => { live.text = ""; if (streamEl) streamEl.textContent = ""; },
      onEnd: () => { active = null; live = { active: false, text: "" }; refreshRun(); }
    });
    active = { runId: started.run.id, stop: started.stop };
  }

  /* ---------------- شاشة التشغيل ---------------- */

  function stepHTML(step, openSet) {
    const tool = T.TOOLS[step.tool];
    const label = tool ? tool.label : step.tool;
    const cls = "step " + (step.status === "running" ? "running" : step.status === "failed" ? "failed" : "done") +
      (openSet[step.n] ? " open" : "");
    const argsText = step.tool === "clock" ? "" : JSON.stringify(step.args || {});
    return (
      '<div class="' + cls + '" data-step="' + step.n + '">' +
      '<button class="step-line">' +
      '<span class="step-mark">' + (step.status === "running" ? "<i></i>" : step.status === "failed" ? "!" : "✓") + "</span>" +
      '<span class="step-title">' + esc(step.title || label) + "</span>" +
      '<span class="step-tool">' + (step.status === "running" ? "جارٍ" : esc(fmtSecs(step.ms))) + "</span>" +
      '<span class="step-chevron">›</span>' +
      "</button>" +
      '<div class="step-detail">' +
      (argsText && argsText !== "{}" ? '<div class="args">' + esc(argsText.slice(0, 240)) + "</div>" : "") +
      '<div class="result">' + esc(step.result || (step.status === "running" ? "جارٍ التنفيذ…" : "لا نتيجة")) + "</div>" +
      "</div></div>"
    );
  }

  function renderRun(runId) {
    const run = S.getRun(runId);
    composer.hidden = true;
    if (!run) {
      topbar.innerHTML = '<div class="title"><b>منجز</b></div>';
      view.innerHTML = '<p class="empty">هذا التشغيل غير موجود.</p>';
      return;
    }

    topbar.innerHTML =
      '<a class="round-btn" href="#/runs" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>' + STATUS[run.status] + "</b><span>" + esc(fmtTime(run.createdAt)) + "</span></div>" +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    const openSet = {};
    view.querySelectorAll(".step.open").forEach((el) => { openSet[el.dataset.step] = true; });

    const running = run.status === "running";
    const steps = (run.steps || []).map((s) => stepHTML(s, openSet)).join("");
    const answerText = run.answer || (live.active ? live.text : "");
    const answerBlock = answerText
      ? '<div class="answer"><h3>الجواب</h3><div class="answer-text' +
        (live.active && !run.answer ? " streaming" : "") + '" id="answer-text">' + esc(answerText) + "</div></div>"
      : "";

    const thinking = running
      ? '<div class="thinking"><span class="dots"><i></i><i></i><i></i></span><span>' +
        (!(run.plan && run.plan.length) && !run.steps.length ? "يضع الخطة…"
          : (run.steps.length && run.steps[run.steps.length - 1].status === "running" ? "ينفّذ…" : "يكتب الجواب…")) +
        '</span><button class="stop" id="stop-btn">إيقاف</button></div>'
      : "";

    const foot = running
      ? ""
      : '<div class="run-foot"><button id="again-btn">تشغيل مرة أخرى</button><button id="new-btn">هدف جديد</button></div>' +
        '<p class="small-note">' + (run.totalMs ? "استغرق " + fmtSecs(run.totalMs) + " · " : "") + esc(run.model || "") + "</p>";

    view.innerHTML =
      '<div class="run-goal">' + esc(run.goal) + "</div>" +
      '<div class="run-meta">' + (run.plan && run.plan.length ? run.plan.length + (run.plan.length === 1 ? " خطوة" : " خطوات") : (running ? "جارٍ وضع الخطة" : "من دون خطوات")) + "</div>" +
      '<div class="steps" id="steps">' + steps + "</div>" +
      thinking + answerBlock + foot;

    document.getElementById("menu-btn").addEventListener("click", openMenu);
    streamEl = document.getElementById("answer-text");

    view.querySelectorAll(".step-line").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".step").classList.toggle("open"));
    });

    const stop = document.getElementById("stop-btn");
    if (stop) {
      stop.addEventListener("click", () => {
        if (active && active.runId === run.id) { active.stop(); toast("جارٍ الإيقاف…"); }
        else toast("هذا التشغيل غير قائم الآن");
      });
    }
    const again = document.getElementById("again-btn");
    if (again) again.addEventListener("click", () => startRun(run.goal));
    const nb = document.getElementById("new-btn");
    if (nb) nb.addEventListener("click", () => { location.hash = "#/new"; });

    if (running) window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }

  function refreshRun() {
    if (!location.hash.startsWith("#/run/")) return;
    renderRun(location.hash.slice(6));
  }

  /* ---------------- التشغيلات ---------------- */

  function renderRuns() {
    composer.hidden = true;
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>التشغيلات السابقة</b></div>' +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    const runs = S.runs();
    view.innerHTML = runs.length
      ? '<div class="runs-title">' + runs.length + " تشغيلًا</div>" +
        runs.map((r) =>
          '<a class="run-row" href="#/run/' + r.id + '">' +
          '<div class="txt"><div class="g">' + esc(r.goal) + "</div>" +
          '<div class="m">' + STATUS[r.status] + " · " + esc(fmtTime(r.createdAt)) +
          (r.totalMs ? " · " + fmtSecs(r.totalMs) : "") + "</div></div>" +
          '<div class="chev">‹</div></a>'
        ).join("")
      : '<p class="empty">لا توجد تشغيلات بعد.<br>ابدأ بهدف جديد من الشاشة الرئيسية.</p>';

    document.getElementById("menu-btn").addEventListener("click", openMenu);
  }

  /* ---------------- الصوت ---------------- */

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    micBtn.style.display = "none";
  } else {
    let rec = null, listening = false;
    micBtn.addEventListener("click", () => {
      if (listening && rec) { try { rec.stop(); } catch (e) {} return; }
      try {
        rec = new SR();
        rec.lang = "ar-SA";
        rec.interimResults = true;
        rec.continuous = false;
        rec.onresult = (e) => {
          let text = "";
          for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
          goalInput.value = text.trim();
          updateSendButton();
        };
        rec.onend = () => { listening = false; micBtn.classList.remove("accent"); };
        rec.onerror = () => { listening = false; micBtn.classList.remove("accent"); };
        rec.start();
        listening = true;
        micBtn.classList.add("accent");
      } catch (e) {
        toast("تعذّر تشغيل الميكروفون");
      }
    });
  }

  /* ---------------- الأحداث ---------------- */

  goalInput.addEventListener("input", updateSendButton);
  goalInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); startRun(); }
  });
  sendBtn.addEventListener("click", () => {
    if (goalInput.value.trim()) startRun();
    else openExamples();
  });

  /* ---------------- التوجيه ---------------- */

  function route() {
    const hash = location.hash || "#/new";
    if (hash.startsWith("#/run/")) { renderRun(hash.slice(6)); return; }
    if (hash.startsWith("#/runs")) { renderRuns(); return; }
    renderHome();
  }

  window.addEventListener("hashchange", route);

  // تشغيلات اتقطعت بسبب إغلاق الصفحة
  S.runs().forEach((r) => {
    if (r.status === "running") {
      S.updateRun(r.id, {
        status: "stopped",
        answer: r.answer || "توقف هذا التشغيل قبل اكتماله. جرّب تشغيله مرة أخرى.",
        finishedAt: r.finishedAt || Date.now()
      });
    }
  });

  window.addEventListener("online", () => { online = true; toast("عاد الاتصال"); route(); });
  window.addEventListener("offline", () => { online = false; toast("انقطع الاتصال"); route(); });

  window.MunjizApp = { openMenu, openInstallHelp, openSettings, setOnline: (v) => { online = !!v; route(); } };

  setupInstall();
  applyTheme(S.settings().theme);
  route();

  // تسجيل الـ Service Worker (يخلي التطبيق يفتح بسرعة ومن غير إنترنت)
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
    });
  }
})();
