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

  const activeRuns = new Map();            // runId → { runId, chatId, stop }
  let streamEl = null;                     // عنصر نص الجواب في الستريمنج
  let live = { active: false, runId: "", text: "" }; // حالة الستريمنج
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
    if (meta) meta.setAttribute("content", "#000000");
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
    install: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 4v10M8 10.5l4 4 4-4"/><path d="M5 18.5h14"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16v9.5H9l-5 4z"/></svg>',
    brain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9.5 4.5a3 3 0 0 0-3 3 2.8 2.8 0 0 0-1.5 5 2.8 2.8 0 0 0 2 4.5 2.7 2.7 0 0 0 2.5 2.5V4.5z"/><path d="M14.5 4.5a3 3 0 0 1 3 3 2.8 2.8 0 0 1 1.5 5 2.8 2.8 0 0 1-2 4.5 2.7 2.7 0 0 1-2.5 2.5V4.5z"/></svg>',
    backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v11M8 11l4 4 4-4"/><path d="M5 17v2.5h14V17"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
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
    const stats = S.stats();
    openSheet("القائمة",
      '<button class="menu-item" id="m-chats"><span class="ico">' + ICON.chat + "</span>المحادثات<small>" + stats.chats + "</small></button>" +
      '<button class="menu-item" id="m-memory"><span class="ico">' + ICON.brain + "</span>ذاكرة منجز<small>" + stats.memory + "</small></button>" +
      '<button class="menu-item" id="m-theme"><span class="ico">' + ICON.theme + "</span>المظهر" +
      "<small>" + (dark ? "غامق" : "فاتح") + "</small></button>" +
      '<button class="menu-item" id="m-settings"><span class="ico">' + ICON.gear + "</span>الإعدادات</button>" +
      '<button class="menu-item" id="m-notes"><span class="ico">' + ICON.note + "</span>ملاحظاتي<small>" + S.notes().length + "</small></button>" +
      '<button class="menu-item" id="m-backup"><span class="ico">' + ICON.backup + "</span>نسخة احتياطية</button>" +
      (showInstallItem()
        ? '<button class="menu-item" id="m-install"><span class="ico">' + ICON.install + "</span>ثبّت التطبيق<small>›</small></button>"
        : "") +
      '<button class="menu-item" id="m-about"><span class="ico">' + ICON.info + "</span>عن منجز</button>");

    const inst = document.getElementById("m-install");
    if (inst) inst.addEventListener("click", doInstall);

    document.getElementById("m-chats").addEventListener("click", () => { closeSheet(); location.hash = "#/chats"; });
    document.getElementById("m-memory").addEventListener("click", openMemory);
    document.getElementById("m-theme").addEventListener("click", () => { toggleTheme(); closeSheet(); });
    document.getElementById("m-settings").addEventListener("click", openSettings);
    document.getElementById("m-notes").addEventListener("click", openNotes);
    document.getElementById("m-backup").addEventListener("click", openBackup);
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
    const st = S.stats();
    openSheet("عن منجز",
      '<p class="small-note" style="text-align:right;font-size:14px;line-height:2;margin:0">' +
      "منجز وكيل ذكي يعمل داخل المتصفح: يضع خطة، وينفّذها بأدوات حقيقية (حساب، بحث، قراءة صفحات، برمجة، ملاحظات)، ويعرض كل خطوة أثناء تنفيذها." +
      "<br><br>المحادثات والذاكرة محفوظة على جهازك وحده: لا خادم ولا حساب، ولا شيء يُرسل إلى أحد غير النموذج الذي يكتب الجواب." +
      "<br><br>لأن البيانات على جهازك، فمسح بيانات المتصفح يمسحها. خُذ نسخة احتياطية من القائمة متى شئت." +
      "<br><br>" + st.chats + " محادثة · " + st.memory + " حقيقة في الذاكرة · الإصدار 3.0</p>");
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
        '<p class="hi" style="margin-top:10px;font-size:15px;line-height:1.9">يمكنك فتح تشغيلاتك السابقة، أما بدء محادثة جديدة فيحتاج اتصالًا.</p>' +
        '<a class="btn-ghost" href="#/chats" style="margin-top:18px;padding:12px 22px;border-radius:999px;background:var(--bg-soft);font-weight:700;font-size:14px">المحادثات</a>' +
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

  function sendMessage(chatId) {
    const goal = String(goalInput.value || "").trim();
    if (goal.length < 2) { toast("اكتب رسالة أولًا"); return; }
    if (!online) { toast("إرسال رسالة جديدة يحتاج اتصالًا بالإنترنت"); return; }

    let chat = chatId ? S.getChat(chatId) : null;
    if (chat && S.chatRuns(chat.id).some((r) => r.status === "running")) {
      toast("منجز يعمل على رسالة سابقة في هذه المحادثة");
      return;
    }
    if (!chat) chat = S.newChat();

    goalInput.value = "";
    updateSendButton();
    if (location.hash !== "#/c/" + chat.id) location.hash = "#/c/" + chat.id;

    const hooks = {
      onPlan: () => refreshChat(chat.id),
      onStep: () => refreshChat(chat.id),
      onStepDone: () => refreshChat(chat.id),
      onAnswerStart: (run) => {
        live = { active: true, runId: run.id, text: "" };
        refreshChat(chat.id);
      },
      onAnswerDelta: (run, full) => {
        live.text = full;
        if (streamEl && live.runId === run.id) streamEl.innerHTML = answerBody(full);
        else refreshChat(chat.id);
      },
      onAnswerReset: () => {
        live.text = "";
        if (streamEl) streamEl.innerHTML = "";
      },
      onEnd: (run) => {
        activeRuns.delete(run.id);
        live = { active: false, runId: "", text: "" };
        refreshChat(chat.id);
      }
    };

    const started = window.MunjizAgent.start(goal, { chatId: chat.id, hooks: hooks });
    activeRuns.set(started.run.id, started);
    renderChat(chat.id);
  }

  // للتوافق: أي كود قديم بينادي startRun
  function startRun(text) {
    if (text != null) goalInput.value = text;
    sendMessage(null);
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

  /* ---------------- تنسيق الجواب ---------------- */

  function inlineFormat(escaped) {
    return escaped.replace(/\*\*([^*]{1,80})\*\*/g, "<b>$1</b>");
  }

  function answerBody(text) {
    const lines = String(text || "").split(/\r?\n/);
    const out = [];
    let bullets = [];
    const flush = () => {
      if (!bullets.length) return;
      out.push('<ul class="ans-list">' + bullets.map((b) => "<li>" + inlineFormat(esc(b)) + "</li>").join("") + "</ul>");
      bullets = [];
    };
    lines.forEach((raw) => {
      const line = raw.trim();
      if (!line) { flush(); return; }
      const m = line.match(/^[-•*]\s+(.*)$/);
      if (m) { bullets.push(m[1]); return; }
      flush();
      out.push('<p class="ans-p">' + inlineFormat(esc(line)) + "</p>");
    });
    flush();
    return out.join("") || "";
  }

  function turnHTML(run) {
    const openSet = {};
    const steps = (run.steps || []).map((s) => stepHTML(s, openSet)).join("");
    const running = run.status === "running";
    const streaming = live.active && live.runId === run.id && !run.answer;
    const answerText = run.answer || (streaming ? live.text : "");
    const answerBlock = answerText || streaming
      ? '<div class="answer"><div class="answer-text' + (streaming ? " streaming" : "") + '" id="answer-' + run.id + '">' +
        answerBody(answerText) + "</div></div>"
      : "";
    const meta = !running && (run.totalMs || run.model)
      ? '<p class="small-note">' + (run.totalMs ? "استغرق " + fmtSecs(run.totalMs) : "") +
        (run.model ? (run.totalMs ? " · " : "") + esc(run.model) : "") + "</p>"
      : "";
    return '<div class="turn" data-run="' + run.id + '">' +
      '<div class="run-goal">' + esc(run.goal) + "</div>" +
      (steps ? '<div class="steps">' + steps + "</div>" : "") +
      answerBlock + meta + "</div>";
  }

  function thinkingHTML(run) {
    const label = !(run.plan && run.plan.length) && !run.steps.length
      ? "يضع الخطة…"
      : (run.steps.length && run.steps[run.steps.length - 1].status === "running" ? "ينفّذ…" : "يكتب الجواب…");
    return '<div class="thinking"><span class="dots"><i></i><i></i><i></i></span><span>' + label +
      '</span><button class="stop" data-stop="' + run.id + '">إيقاف</button></div>';
  }

  /* ---------------- شاشة المحادثة ---------------- */

  function renderChat(chatId) {
    const chat = S.getChat(chatId);
    composer.hidden = false;
    if (!chat) {
      topbar.innerHTML = '<div class="title"><b>منجز</b></div>';
      view.innerHTML = '<p class="empty">هذه المحادثة غير موجودة.</p>';
      return;
    }

    const runs = S.chatRuns(chat.id);
    const running = runs.find((r) => r.status === "running");

    topbar.innerHTML =
      '<a class="round-btn" href="#/chats" aria-label="المحادثات">' + ICON.back + "</a>" +
      '<div class="title"><b>' + esc(chat.title) + "</b><span>" +
      (running ? "يعمل الآن…" : esc(fmtTime(chat.updatedAt))) + "</span></div>" +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    view.innerHTML = runs.length
      ? runs.map(turnHTML).join("") + (running ? thinkingHTML(running) : "")
      : '<p class="empty">اكتب أول رسالة في هذه المحادثة.</p>';

    document.getElementById("menu-btn").addEventListener("click", openMenu);

    const lastStream = running ? document.getElementById("answer-" + running.id) : null;
    streamEl = lastStream || null;

    view.querySelectorAll(".step-line").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".step").classList.toggle("open"));
    });
    view.querySelectorAll("[data-stop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = activeRuns.get(btn.dataset.stop);
        if (rec) { rec.stop(); toast("جارٍ الإيقاف…"); }
        else toast("هذا التشغيل غير قائم الآن");
      });
    });

    goalInput.placeholder = "أكمل المحادثة…";
    updateSendButton();
    if (running) window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }

  function refreshChat(chatId) {
    if (location.hash !== "#/c/" + chatId) return;
    renderChat(chatId);
  }

  /* ---------------- التشغيلات ---------------- */

  function renderChats() {
    composer.hidden = true;
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>المحادثات</b></div>' +
      '<a class="round-btn" href="#/new" aria-label="محادثة جديدة">' + ICON.plus + "</a>";

    const chats = S.chats();
    view.innerHTML = chats.length
      ? '<div class="runs-title">' + chats.length + (chats.length === 1 ? " محادثة" : " محادثة") + "</div>" +
        chats.map((c) => {
          const last = S.lastRun(c.id);
          const working = S.chatRuns(c.id).some((r) => r.status === "running");
          const rawPreview = last ? String(last.answer || last.goal || "") : "";
          const preview = rawPreview
            ? rawPreview.split(/\r?\n/).map((l) => l.replace(/^\s*[-•*]\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean)[0].slice(0, 70)
            : "لا رسائل بعد";
          return '<div class="chat-row">' +
            '<a class="chat-open" href="#/c/' + c.id + '">' +
            '<div class="txt"><div class="g">' + esc(c.title) + "</div>" +
            '<div class="m">' + (working ? '<span class="live-dot"></span>يعمل الآن · ' : "") +
            esc(preview) + "</div></div>" +
            '<div class="m" style="white-space:nowrap">' + esc(fmtTime(c.updatedAt)) + "</div>" +
            "</a>" +
            '<button class="chat-more" data-chat="' + c.id + '" aria-label="خيارات">⋯</button>' +
            "</div>";
        }).join("")
      : '<p class="empty">لا توجد محادثات بعد.<br>ابدأ محادثة جديدة من الشاشة الرئيسية.</p>';

    view.querySelectorAll("[data-chat]").forEach((btn) => {
      btn.addEventListener("click", () => openChatActions(btn.dataset.chat));
    });
  }

  function openChatActions(chatId) {
    const chat = S.getChat(chatId);
    if (!chat) return;
    openSheet(chat.title,
      '<button class="menu-item" id="c-rename"><span class="ico">' + ICON.note + "</span>إعادة تسمية</button>" +
      '<button class="menu-item" id="c-open"><span class="ico">' + ICON.chat + "</span>فتح المحادثة</button>" +
      '<button class="menu-item" id="c-delete" style="color:var(--danger)"><span class="ico">' + ICON.trash + "</span>حذف المحادثة</button>");

    document.getElementById("c-open").addEventListener("click", () => { closeSheet(); location.hash = "#/c/" + chatId; });
    document.getElementById("c-rename").addEventListener("click", () => {
      const name = prompt("اسم المحادثة:", chat.title);
      if (name && name.trim()) { S.renameChat(chatId, name.trim()); closeSheet(); renderChats(); toast("تم التغيير"); }
    });
    document.getElementById("c-delete").addEventListener("click", () => {
      if (!confirm("حذف «" + chat.title + "» وكل رسائلها؟")) return;
      S.deleteChat(chatId);
      closeSheet();
      renderChats();
      toast("تم الحذف");
    });
  }

  /* ---------------- الذاكرة ---------------- */

  function openMemory() {
    const mem = S.memory();
    openSheet("ذاكرة منجز",
      '<p class="hint" style="margin:0 0 12px">' +
      "حقائق ثابتة عنك يستخدمها منجز في كل محادثة. يحفظها هو تلقائيًا، ويمكنك الإضافة أو الحذف." +
      "</p>" +
      '<div class="field" style="margin-bottom:12px"><input id="mem-new" placeholder="أضف ما تريد أن يتذكره (مثال: أحبّ الفصحى)" style="width:100%"></div>' +
      '<button class="btn-check" id="mem-add" style="margin-bottom:16px">أضف إلى الذاكرة</button>' +
      (mem.length
        ? mem.map((m) =>
            '<div class="mem-item"><span>' + esc(m.text) + "</span>" +
            '<button data-mem="' + m.id + '" aria-label="حذف">✕</button></div>').join("") +
          '<button class="menu-item" id="mem-clear" style="color:var(--danger);margin-top:8px">امسح الذاكرة كلها</button>'
        : '<p class="empty">الذاكرة فارغة الآن.<br>ستمتلئ وحدها مع استخدامك منجز.</p>'));

    document.getElementById("mem-add").addEventListener("click", () => {
      const inp = document.getElementById("mem-new");
      const t = inp.value.trim();
      if (t.length < 3) { toast("اكتب جملة أطول"); return; }
      S.addMemory(t);
      openMemory();
      toast("أُضيفت إلى الذاكرة");
    });
    sheetBody.querySelectorAll("[data-mem]").forEach((b) => {
      b.addEventListener("click", () => { S.removeMemory(b.dataset.mem); openMemory(); });
    });
    const clr = document.getElementById("mem-clear");
    if (clr) clr.addEventListener("click", () => {
      if (!confirm("مسح كل الذاكرة؟")) return;
      S.clearMemory();
      openMemory();
      toast("تم المسح");
    });
  }

  /* ---------------- نسخة احتياطية ---------------- */

  function openBackup() {
    const st = S.stats();
    openSheet("نسخة احتياطية",
      '<p class="hint" style="margin:0 0 14px">' +
      "المحادثات والذاكرة على جهازك وحده. لو مسحت بيانات المتصفح أو أعدت تثبيت التطبيق تختفي، " +
      "فخُذ نسخة بين الحين والآخر. النسخة ملف واحد فيه كل محادثاتك وذاكرتك وملاحظاتك — بلا مفتاح النموذج." +
      "</p>" +
      '<div class="mem-stat">' + st.chats + " محادثة · " + st.runs + " رسالة · " + st.memory + " حقيقة في الذاكرة</div>" +
      '<button class="btn-wide" id="bk-export" style="margin-top:14px">تنزيل النسخة</button>' +
      '<button class="btn-check" id="bk-import" style="margin-top:10px">استعادة بالدمج</button>' +
      '<button class="btn-check" id="bk-replace" style="margin-top:8px">استعادة كاملة (تحل محل الحالي)</button>');

    document.getElementById("bk-export").addEventListener("click", () => {
      try {
        const blob = new Blob([JSON.stringify(S.exportAll(), null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "munjiz-backup-" + new Date().toISOString().slice(0, 10) + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast("جارٍ تنزيل النسخة");
      } catch (e) {
        toast("تعذّر إنشاء النسخة");
      }
    });

    const pickFile = (mode) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/json,.json";
      input.onchange = () => {
        const f = input.files && input.files[0];
        if (!f) return;
        const fr = new FileReader();
        fr.onload = () => {
          try {
            const res = S.importAll(JSON.parse(String(fr.result)), mode);
            closeSheet();
            route();
            toast("تم الاستيراد: " + res.chats + " محادثة");
          } catch (e) {
            toast("الملف غير صالح");
          }
        };
        fr.readAsText(f);
      };
      input.click();
    };
    document.getElementById("bk-import").addEventListener("click", () => pickFile("merge"));
    document.getElementById("bk-replace").addEventListener("click", () => {
      if (!confirm("سيتم استبدال المحادثات والذاكرة الحالية ببيانات الملف. متابعة؟")) return;
      pickFile("replace");
    });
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
    if (e.key === "Enter") {
      e.preventDefault();
      const m = (location.hash || "").match(/^#\/c\/(.+)$/);
      sendMessage(m ? m[1] : null);
    }
  });
  sendBtn.addEventListener("click", () => {
    if (goalInput.value.trim()) {
      const m = (location.hash || "").match(/^#\/c\/(.+)$/);
      sendMessage(m ? m[1] : null);
    } else openExamples();
  });

  /* ---------------- التوجيه ---------------- */

  function route() {
    const hash = location.hash || "#/new";
    if (hash.startsWith("#/c/")) { renderChat(hash.slice(4)); return; }
    if (hash.startsWith("#/run/")) {
      const run = S.getRun(hash.slice(6));
      if (run && run.chatId) { location.replace("#/c/" + run.chatId); return; }
      location.replace("#/chats");
      return;
    }
    if (hash.startsWith("#/chats") || hash.startsWith("#/runs")) { renderChats(); return; }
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

  window.MunjizApp = {
    openMenu, openInstallHelp, openSettings, openMemory, openBackup, openChats: renderChats,
    setOnline: (v) => { online = !!v; route(); },
    send: (text) => { goalInput.value = text; const m = (location.hash || "").match(/^#\/c\/(.+)$/); sendMessage(m ? m[1] : null); },
    store: S
  };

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
