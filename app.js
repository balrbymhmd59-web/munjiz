/* ============================================================
   Aeon — الواجهة (نسخة نظيفة، بالفصحى)
   ------------------------------------------------------------
   الرئيسية: ترحيب في النص، وكبسولة إدخال واحدة في الأسفل
   (ميك + خانة + زر). القائمة في الهيدر فيها كل الحاجات الثانوية.
   شاشة التشغيل: الهدف، سطور الخطوات (تفتح بالضغط)، والجواب الكبير.
   التوجيه: #/new  #/runs  #/run/<id>
   ============================================================ */

(function () {
  const S = window.MunjizStore;
  const T = window.MunjizTools;
  const A = window.MunjizArt;
  const C = window.MunjizCloud;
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
  let pending = [];                        // مرفقات الرسالة القادمة
  let artMode = false;                     // وضع المعاينة الحية للرسالة القادمة
  let pendingProjId = "";                  // مشروع بيتورّث لأول محادثة جديدة من صفحته
  let streamEl = null;                     // عنصر نص الجواب في الستريمنج
  let live = { active: false, runId: "", text: "" }; // حالة الستريمنج
  let online = navigator.onLine;           // حالة الشبكة (بتتحدّث من أحداث المتصفح)
  let installPrompt = null;                // حدث تثبيت التطبيق (كروم/أندرويد)
  let installed = false;                   // اتثبّت خلاص؟
  let authState = "pending";               // pending | in | out | offline — بوابة الدخول
  let me = null;                           // بروفايل الحساب الحالي من Firebase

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

  const STATUS = { running: "جارٍ", done: "مكتمل", stopped: "متوقف", error: "تعذّر", interrupted: "متقطع" };

  /* صيغة العدد العربية: 3-10 جمع، وما عدا ذلك مفرد */
  function arCount(n, few, one) {
    const k = Math.abs(Number(n) || 0) % 100;
    if (k >= 3 && k <= 10) return few;
    if (k === 1) return one;
    return one;
  }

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
      toast("تم تثبيت إيون");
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
          "لتثبيت إيون على الآيفون من متصفح سفاري:" +
          "<br>1) اضغط زر المشاركة في أسفل الشاشة (المربّع الذي يخرج منه سهم)." +
          "<br>2) اختر «إضافة إلى الشاشة الرئيسية»." +
          "<br>3) اضغط «إضافة» في أعلى الشاشة." +
          "<br><br>بعدها يفتح إيون كتطبيق مستقل، بلا شريط عنوان." +
          "</p>"
        : '<p class="small-note" style="text-align:right;font-size:14px;line-height:2;margin:0 0 14px">' +
          "لتثبيت إيون على أندرويد من متصفح كروم:" +
          "<br>1) اضغط قائمة النقاط الثلاث في أعلى المتصفح." +
          "<br>2) اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»." +
          "<br>3) أكّد التثبيت." +
          "<br><br>بعدها يفتح إيون كتطبيق مستقل، بلا شريط عنوان." +
          "</p>") +
      (isStandalone() ? '<p class="hint">إيون مفتوح الآن كتطبيق مثبَّت.</p>' : ""));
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
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/></svg>',
    clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 12.5l4.6-4.6a2.6 2.6 0 1 1 3.7 3.7L10.6 18a4.2 4.2 0 0 1-6-6l6-6"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5.5l10 6.5-10 6.5z"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 19h14"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.5-5.4"/><path d="M19 4v4h-4"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11L19 7.5v12H5z"/><path d="M8.5 4.5v5h7v-5"/><path d="M8.5 19v-5.5h7V19"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 19.5c1.4-3.4 4-5 7-5s5.6 1.6 7 5"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17.5h9.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-1A4 4 0 0 0 7 17.5z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6z"/><path d="M9.2 12.2l2 2 3.6-3.8"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>',
    flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v16"/><path d="M6 5h11l-2 3.5L17 12H6z"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L11.7 7.3"/><path d="M13.5 10.5a3.5 3.5 0 0 0-5 0L6 13a3.5 3.5 0 0 0 5 5l1.3-1.3"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 7h10v10H7z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/></svg>',
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5h6l2 2.5h9v9.5h-17z"/><path d="M3.5 7.5V5h6l2 2.5"/></svg>'
  };

  /* ---------------- الشيت ---------------- */

  let sheetCloseTimer = null;

  function openSheet(title, html) {
    if (authState !== "in") { renderGate(); return; }
    // لو الشيت بيتقفل ومفتوح واحد جديد: نلغي حركة الإغلاق فورًا
    if (sheetCloseTimer) { clearTimeout(sheetCloseTimer); sheetCloseTimer = null; }
    sheet.classList.remove("closing");
    sheetTitle.textContent = title;
    sheetBody.innerHTML = html;
    sheetBody.scrollTop = 0;
    sheet.hidden = false;
  }
  // الإغلاق بحركة قصيرة، ومن غير ما يأخر أي تنقل: closeSheet(true) يقفل على طول
  const closeSheet = (instant) => {
    if (sheet.hidden) return;
    if (sheetCloseTimer) { clearTimeout(sheetCloseTimer); sheetCloseTimer = null; }
    if (instant) { sheet.classList.remove("closing"); sheet.hidden = true; return; }
    sheet.classList.add("closing");
    sheetCloseTimer = setTimeout(() => {
      sheetCloseTimer = null;
      sheet.classList.remove("closing");
      sheet.hidden = true;
    }, 170);
  };
  sheet.addEventListener("click", (e) => { if (e.target.closest("[data-close-sheet]")) closeSheet(); });

  /* ---------------- القائمة ---------------- */

  // زرار التثبيت يظهر لو المتصفح عرض التثبيت، أو على آيفون (سفاري مش بيبعت الحدث)
  function showInstallItem() {
    if (isStandalone() || installed) return false;
    return !!installPrompt || isIOS();
  }

  function openMenu() {
    if (authState !== "in") { renderGate(); return; }
    const dark = S.settings().theme === "dark";
    const stats = S.stats();
    openSheet("القائمة",
      '<button class="menu-item" id="m-chats"><span class="ico">' + ICON.chat + "</span>المحادثات<small>" + stats.chats + "</small></button>" +
      '<button class="menu-item" id="m-skills"><span class="ico">' + ICON.spark + "</span>المهارات<small>4</small></button>" +
      '<button class="menu-item" id="m-projs"><span class="ico">' + ICON.folder + "</span>المشاريع<small>" + (stats.projs || 0) + "</small></button>" +
      '<button class="menu-item" id="m-tasks"><span class="ico">' + ICON.clock + "</span>المهام المجدولة<small>" + (stats.scheds || 0) + "</small></button>" +
      '<button class="menu-item" id="m-code"><span class="ico">' + ICON.code + "</span>البرمجة<small>" + (stats.snippets + stats.projects) + "</small></button>" +
      '<button class="menu-item" id="m-art"><span class="ico">' + ICON.play + "</span>المعاينات<small>" + stats.artifacts + "</small></button>" +
      (isFounder()
        ? '<button class="menu-item" id="m-admin"><span class="ico">' + ICON.shield + "</span>لوحة المؤسس<small>›</small></button>"
        : "") +
      '<button class="menu-item" id="m-account"><span class="ico">' + ICON.user + "</span>الحساب<small>" +
        esc(accountLabel()) + "</small></button>" +
      '<button class="menu-item" id="m-conn"><span class="ico">' + ICON.link + "</span>الربط<small>" +
        (connCount() ? String(connCount()) : "›") + "</small></button>" +
      '<button class="menu-item" id="m-memory"><span class="ico">' + ICON.brain + "</span>ذاكرة إيون<small>" + stats.memory + "</small></button>" +
      '<button class="menu-item" id="m-voice"><span class="ico">' + ICON.speaker + "</span>الوضع الصوتي<small>" +
        (voiceOn ? "مفعّل" : "متوقف") + "</small></button>" +
      '<button class="menu-item" id="m-theme"><span class="ico">' + ICON.theme + "</span>المظهر" +
      "<small>" + (dark ? "غامق" : "فاتح") + "</small></button>" +
      '<button class="menu-item" id="m-settings"><span class="ico">' + ICON.gear + "</span>الإعدادات</button>" +
      '<button class="menu-item" id="m-notes"><span class="ico">' + ICON.note + "</span>ملاحظاتي<small>" + S.notes().length + "</small></button>" +
      '<button class="menu-item" id="m-feedback"><span class="ico">' + ICON.flag + "</span>اقتراح أو شكوى</button>" +
      '<button class="menu-item" id="m-backup"><span class="ico">' + ICON.backup + "</span>نسخة احتياطية</button>" +
      (showInstallItem()
        ? '<button class="menu-item" id="m-install"><span class="ico">' + ICON.install + "</span>ثبّت التطبيق<small>›</small></button>"
        : "") +
      '<button class="menu-item" id="m-about"><span class="ico">' + ICON.info + "</span>عن إيون</button>");

    const inst = document.getElementById("m-install");
    if (inst) inst.addEventListener("click", doInstall);

    document.getElementById("m-chats").addEventListener("click", () => { closeSheet(); location.hash = "#/chats"; });
    const skillsItem = document.getElementById("m-skills");
    if (skillsItem) skillsItem.addEventListener("click", () => { closeSheet(); location.hash = "#/skills"; });
    const projsItem = document.getElementById("m-projs");
    if (projsItem) projsItem.addEventListener("click", () => { closeSheet(); location.hash = "#/projs"; });
    const tasksItem = document.getElementById("m-tasks");
    if (tasksItem) tasksItem.addEventListener("click", () => { closeSheet(); location.hash = "#/tasks"; });
    document.getElementById("m-code").addEventListener("click", () => { closeSheet(); location.hash = "#/code"; });
    document.getElementById("m-art").addEventListener("click", () => { closeSheet(); location.hash = "#/artifacts"; });
    const admItem = document.getElementById("m-admin");
    if (admItem) admItem.addEventListener("click", () => { closeSheet(); location.hash = "#/admin"; });
    document.getElementById("m-feedback").addEventListener("click", () => { closeSheet(); openFeedback(); });
    document.getElementById("m-account").addEventListener("click", () => { closeSheet(); location.hash = "#/account"; });
    const connItem = document.getElementById("m-conn");
    if (connItem) connItem.addEventListener("click", () => { closeSheet(); location.hash = "#/connectors"; });
    document.getElementById("m-memory").addEventListener("click", openMemory);
    const voiceItem = document.getElementById("m-voice");
    if (voiceItem) voiceItem.addEventListener("click", () => { setVoiceOn(!voiceOn); closeSheet(); });
    document.getElementById("m-theme").addEventListener("click", () => { toggleTheme(); closeSheet(); });
    document.getElementById("m-settings").addEventListener("click", openSettings);
    document.getElementById("m-notes").addEventListener("click", openNotes);
    document.getElementById("m-backup").addEventListener("click", openBackup);
    document.getElementById("m-about").addEventListener("click", openAbout);
  }

  /* ---------------- العمل في الخلفية ---------------- */

  function backgroundFieldHTML() {
    const bg = window.AeonBG;
    const on = bg ? bg.enabled() : true;
    const st = bg ? bg.state() : { perm: "unsupported", webview: false };
    const permText = st.perm === "granted"
      ? "الإشعارات مفعّلة."
      : st.perm === "denied"
      ? "الإشعارات مرفوضة من إعدادات المتصفح. افتح إعدادات الموقع وفعّلها."
      : st.perm === "unsupported"
      ? (st.webview
        ? "الإشعارات غير متاحة في نسخة الأندرويد. سنُخطرك داخل التطبيق عند عودتك."
        : "الإشعارات غير متاحة هنا. على آيفون: ثبّت التطبيق على الشاشة الرئيسية أولًا.")
      : "الإشعارات متوقفة. اضغط الزر أدناه للسماح بها.";
    return '<div class="field"><label>العمل في الخلفية</label>' +
      '<div class="seg" id="seg-bg">' +
      '<button data-bg="on" class="' + (on ? "on" : "") + '">مفعّل</button>' +
      '<button data-bg="off" class="' + (on ? "" : "on") + '">متوقف</button></div>' +
      '<p class="hint">إذا خرجت من التطبيق والرد قيد الكتابة، يستمر العمل ويُحفظ الجواب أولًا بأول. وإذا أغلق أندرويد التطبيق كليًا من الذاكرة، يتوقف العمل ويُكمل تلقائيًا عند عودتك.</p>' +
      '<button class="btn-check" id="bg-notify" style="margin-top:10px">' +
      (st.perm === "granted" ? "اختبر الإشعار" : "تشغيل الإشعارات") + '</button>' +
      '<p class="hint" id="bg-status">' + esc(permText) + '</p></div>';
  }

  function wireBackgroundField() {
    const bg = window.AeonBG;
    if (!bg) return;
    const seg = document.getElementById("seg-bg");
    if (seg) {
      seg.querySelectorAll("button").forEach((b) => {
        b.addEventListener("click", () => {
          const on = b.dataset.bg === "on";
          bg.setEnabled(on);
          seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
          toast(on ? "يستمر العمل في الخلفية" : "العمل في الخلفية متوقف");
        });
      });
    }
    const btn = document.getElementById("bg-notify");
    const statusEl = document.getElementById("bg-status");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      const st = bg.state();
      if (st.perm === "granted") {
        const r = await bg.test();
        if (statusEl) statusEl.textContent = r === "sent" ? "أُرسل إشعار تجريبي — راجع شريط الإشعارات." : "تعذّر إرسال الإشعار.";
        return;
      }
      const p = await bg.ask();
      if (statusEl) {
        statusEl.textContent = p === "granted"
          ? "الإشعارات مفعّلة. سيصلك إشعار عند اكتمال الرد وأنت خارج التطبيق."
          : p === "unsupported"
          ? "الإشعارات غير متاحة في هذا المتصفح."
          : "الإشعارات مرفوضة. تقدر تفعّلها من إعدادات الموقع في المتصفح.";
      }
      if (p === "granted") { btn.textContent = "اختبر الإشعار"; toast("الإشعارات مفعّلة"); }
    });
  }

  /* ---------------- إشعار الرد (Web Push) ---------------- */

  function notifyFieldHTML() {
    const N = window.AeonNotify;
    const ok = N ? N.supported() : false;
    const on = N ? N.on() : false;
    const hint = !ok
      ? "هذه الإشعارات غير متاحة هنا (نسخة الأندرويد المثبّتة APK لا تدعمها). سيكون الرد محفوظًا عند فتح التطبيق."
      : "إشعار عام «اكتمل رد Aeon» عند اكتمال التشغيل وأنت خارج التطبيق، دون أي نص من سؤالك أو جوابك. اختياري تمامًا، ويمكن إيقافه في أي وقت.";
    return '<div class="field"><label>إشعار عند اكتمال الرد</label>' +
      (ok
        ? '<div class="seg" id="seg-push">' +
          '<button data-push="on" class="' + (on ? "on" : "") + '">مفعّل</button>' +
          '<button data-push="off" class="' + (on ? "" : "on") + '">متوقف</button></div>'
        : "") +
      '<p class="hint" id="push-status">' + esc(hint) + '</p></div>';
  }

  function wireNotifyField() {
    const N = window.AeonNotify;
    const seg = document.getElementById("seg-push");
    if (!N || !seg) return;
    const statusEl = document.getElementById("push-status");
    seg.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", async () => {
        const want = b.dataset.push === "on";
        const r = want ? await N.enable() : await N.disable();
        const okOn = r === "on";
        seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", (x.dataset.push === "on") === okOn));
        if (statusEl) {
          statusEl.textContent = okOn
            ? "تم — سيصلك إشعار عند اكتمال الرد وأنت خارج التطبيق."
            : r === "denied"
            ? "الإشعارات مرفوضة من إعدادات المتصفح. يمكنك السماح بها من إعدادات الموقع."
            : r === "unsupported"
            ? "الإشعارات غير متاحة هنا (نسخة الأندرويد المثبّتة APK لا تدعمها)."
            : "الإشعارات متوقفة.";
        }
        toast(okOn ? "إشعار اكتمال الرد مفعّل" : "إشعار اكتمال الرد متوقف");
      });
    });
  }

  /* ---------------- التنفيذ على السيرفر ---------------- */

  function serverFieldHTML() {
    const s = S.settings();
    const on = s.server !== false;
    return '<div class="field"><label>التنفيذ على السيرفر</label>' +
      '<div class="seg" id="seg-srv">' +
      '<button data-srv="on" class="' + (on ? "on" : "") + '">مفعّل</button>' +
      '<button data-srv="off" class="' + (on ? "" : "on") + '">متوقف</button></div>' +
      '<p class="hint">يُنفَّذ العمل على السيرفر، فإذا أغلقت التطبيق كليًا يستمر الرد ويصل الجواب إلى حسابك. مفتاحك الشخصي لا يخرج من جهازك؛ والسيرفر يستخدم مفتاحه الخاص.</p></div>';
  }

  function wireServerField() {
    const seg = document.getElementById("seg-srv");
    if (!seg) return;
    seg.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        const on = b.dataset.srv === "on";
        S.setSettings({ server: on });
        seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        toast(on ? "سيُنفَّذ العمل على السيرفر" : "سيُنفَّذ العمل هنا في التطبيق");
      });
    });
  }

  // لو السيرفر مش متاح أو وقع: نكمّل هنا في التطبيق زي الأول
  function fallbackToLocal(run) {
    if (!run || activeRuns.has(run.id)) return;
    if (window.AeonSrv) window.AeonSrv.stop();
    S.updateRun(run.id, { server: false, serverState: "", status: "interrupted", autoResume: false });
    resumeRun(S.getRun(run.id), false);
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
      backgroundFieldHTML() +
      serverFieldHTML() +
      notifyFieldHTML() +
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
    wireBackgroundField();
    wireServerField();
    wireNotifyField();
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
    openSheet("عن إيون",
      '<p class="small-note" style="text-align:right;font-size:14px;line-height:2;margin:0">' +
      "إيون (Aeon) وكيل ذكي يعمل داخل المتصفح: يضع خطة، وينفّذها بأدوات حقيقية (حساب، بحث، قراءة صفحات، برمجة، ملاحظات)، ويعرض كل خطوة أثناء تنفيذها." +
      "<br><br>التطبيق بحساب: تسجّل ببريد إلكتروني وكلمة مرور، ومحادثاتك وذاكرتك تُحفظ على حسابك وتُزامَن بين أجهزتك، وتبقى منها نسخة على جهازك للعمل بلا إنترنت." +
      "<br><br>لا شيء يُرسل إلى أحد غير النموذج الذي يكتب الجواب. وإن مسحت بيانات المتصفح، فدخولك بحسابك يُعيد محادثاتك، وفي القائمة نسخة احتياطية متى شئت." +
      "<br><br>" + st.chats + " " + arCount(st.chats, "محادثات", "محادثة") + " · " + st.memory + " " + arCount(st.memory, "حقائق", "حقيقة") + " في الذاكرة · الإصدار 6.6</p>");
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
    const acc = S.account();
    const me = acc.list.filter((a) => a.uid === acc.current)[0];
    topbar.innerHTML =
      '<div class="title"></div>' +
      (me
        ? '<a class="round-btn acc-btn" href="#/account" aria-label="الحساب">' +
          (me.picture ? '<img src="' + esc(me.picture) + '" alt="">' : ICON.user) + "</a>"
        : "") +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    view.innerHTML = online
      ? '<section class="home">' +
        '<p class="hi">' + esc(weekdayGreeting()) + "</p>" +
        '<p class="ask">كيف أستطيع مساعدتك اليوم؟</p>' +
        (window.AeonSkills ? window.AeonSkills.homeStrip() : "") +
        "</section>"
      : '<section class="home offline">' +
        '<div class="offline-mark">' + ICON.offline + "</div>" +
        '<p class="ask">لا يوجد اتصال بالإنترنت</p>' +
        '<p class="hi" style="margin-top:10px;font-size:15px;line-height:1.9">يمكنك فتح تشغيلاتك السابقة، أما بدء محادثة جديدة فيحتاج اتصالًا.</p>' +
        '<a class="btn-ghost" href="#/chats" style="margin-top:18px;padding:12px 22px;border-radius:999px;background:var(--bg-soft);font-weight:600;font-size:14px">المحادثات</a>' +
        "</section>";

    document.getElementById("menu-btn").addEventListener("click", openMenu);
    updateSendButton();
    if (!goalInput.value) goalInput.placeholder = "اسأل Aeon";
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
      { t: "اعمل لي تطبيق مؤقت بومودورو بسيط", art: true },
      { t: "صمّم لي آلة حاسبة أنيقة تعمل على الموبايل", art: true },
      { t: "اعمل صفحة تهنئة عيد ميلاد فيها رسالة متحركة", art: true },
      { t: "احسب 17% من 2450 وأخبرني بالناتج" },
      { t: "ما عدد سكان اليابان وأكبر ثلاث مدن فيها؟" },
      { t: "ابحث عن سعر الدولار اليوم في مصر واحسب 200 دولار بالجنيه" }
    ];
    openSheet("أمثلة",
      examples.map((e, i) => '<button class="menu-item" data-ex="' + i + '">' +
        (e.art ? '<span class="ico">' + ICON.play + "</span>" : "") + esc(e.t) + "</button>").join(""));
    sheetBody.querySelectorAll("[data-ex]").forEach((b) => {
      b.addEventListener("click", () => {
        const ex = examples[Number(b.dataset.ex)];
        goalInput.value = ex.t;
        artMode = !!ex.art;
        renderAttachBar();
        closeSheet();
        updateSendButton();
        goalInput.focus();
      });
    });
  }

  /* ---------------- بدء تشغيل ---------------- */

  function makeHooks(chat) {
    return {
      onPlan: () => refreshChat(chat.id),
      onStep: () => refreshChat(chat.id),
      onStepDone: () => refreshChat(chat.id),
      onRun: (run) => {
        if (window.AeonBG) window.AeonBG.begin(run.id);
      },
      onAnswerStart: (run) => {
        live = { active: true, runId: run.id, text: "" };
        if (window.AeonBG) window.AeonBG.begin(run.id);
        refreshChat(chat.id);
      },
      onAnswerDelta: (run, full) => {
        if (run.mode === "artifact") return; // نبني في الخلفية ونعرض المعاينة جاهزة
        live.text = full;
        if (streamEl && live.runId === run.id) streamEl.innerHTML = answerBody(full);
        else refreshChat(chat.id);
      },
      onAnswerReset: () => {
        live.text = "";
        if (streamEl) streamEl.innerHTML = "";
      },
      onEnd: (run) => {
        if (voiceOn && run && run.answer && run.status !== "stopped") speak(run.answer);
        activeRuns.delete(run.id);
        live = { active: false, runId: "", text: "" };
        if (window.AeonBG) {
          window.AeonBG.end(run.id);
          // إشعار لما يكون بره التطبيق — بيتبعت من الـ Service Worker
          if (run.status !== "stopped") window.AeonBG.notifyDone(run);
        }
        refreshChat(chat.id);
      }
    };
  }

  function sendMessage(chatId, opts) {
    if (authState !== "in") { renderGate(); return; }
    let goal = String(goalInput.value || "").trim();
    if (goal.length < 2 && pending.length) goal = "اقرأ هذا المرفق وأخبرني بما فيه.";
    if (goal.length < 2) { toast("اكتب رسالة أولًا"); return; }
    if (!online) { toast("إرسال رسالة جديدة يحتاج اتصالًا بالإنترنت"); return; }
    // حد الضيف اليومي: يُحسب قبل بدء أي تشغيل
    if (window.AeonGuest && !window.AeonGuest.allow()) return;

    // طلب مجدول؟ («كل صباح ٨ الصبح ابعتلي ملخص يومي»)
    if (!(opts && opts.skipSched)) {
      const intent = parseSchedIntent(goal);
      if (intent) { openSchedConfirm(goal, intent); return; }
    }

    let chat = chatId ? S.getChat(chatId) : null;
    if (chat && S.chatRuns(chat.id).some((r) => r.status === "running")) {
      toast("إيون يعمل على رسالة سابقة في هذه المحادثة");
      return;
    }
    if (!chat) chat = S.newChat();
    // المحادثة الجديدة تورث مشروع الشاشة اللي جيت منها
    if (!chat.projectId && pendingProjId) {
      S.linkChat(pendingProjId, chat.id);
    }
    pendingProjId = "";

    goalInput.value = "";
    updateSendButton();
    const atts = pending.slice();
    pending = [];
    const mode = artMode ? "artifact" : "";
    artMode = false;
    renderAttachBar();
    if (location.hash !== "#/c/" + chat.id) location.hash = "#/c/" + chat.id;

    // محادثة بسيطة: رد محلي مباشر بلا خادم ولا خطة، فلا تنتظر ثواني طويلة
    const simpleChat = !atts.length && mode !== "artifact" &&
      window.MunjizLLM && window.MunjizLLM.isSimpleChat && window.MunjizLLM.isSimpleChat(goal);
    // التنفيذ على الخادم: يستمر الرد حتى لو أُغلق التطبيق كليًا
    if (!simpleChat && window.AeonSrv && window.AeonSrv.usable() && !atts.length && mode !== "artifact") {
      const run = S.newRun(goal, chat.id, { projectId: chat.projectId || "" });
      S.updateRun(run.id, { server: true, serverState: "starting" });
      renderChat(chat.id);
      window.AeonSrv.start(run).then((ok) => {
        if (!ok) { fallbackToLocal(run); return; }
        window.AeonSrv.watch(run.id, (r) => {
          refreshChat(chat.id);
          // السيرفر وقع أو رجّع خطأ: نكمّل هنا من غير ما ياخد باله
          if (r && r.status === "error" && !r.answer) fallbackToLocal(r);
        });
        setTimeout(() => {
          const cur = S.getRun(run.id);
          if (!cur) return;
          const progressed = (cur.plan || []).length || (cur.steps || []).length ||
            cur.answer || cur.answerDraft;
          // السيرفر ما بدأش خلال ١٥ ثانية: نكمّل هنا بدل ما الشاشة تفضل
          // واقفة على «يضع الخطة… على السيرفر» من غير نهاية.
          if (cur.status === "running" && !progressed &&
              (!cur.serverState || cur.serverState === "starting")) {
            fallbackToLocal(cur);
          }
        }, 15000);
      });
      return;
    }

    const hooks = makeHooks(chat);
    const started = window.MunjizAgent.start(goal, { chatId: chat.id, attachments: atts, mode: mode, hooks: hooks });    activeRuns.set(started.run.id, started);
    renderChat(chat.id);
  }

  // للتوافق: أي كود قديم بينادي startRun
  function startRun(text) {
    if (text != null) goalInput.value = text;
    sendMessage(null);
  }

  /* ---------------- استكمال تشغيل اتقطع ---------------- */

  // بيكمّل من آخر خطوة خلصت، والخطة متحفوظة زي ما هي
  function resumeRun(run, loud) {
    if (!run) return null;
    if (activeRuns.has(run.id)) return null;
    if (authState !== "in") { renderGate(); return null; }
    if (!online) { toast("الاستكمال يحتاج اتصالًا بالإنترنت"); return null; }
    const chat = run.chatId ? S.getChat(run.chatId) : null;
    if (!chat) { toast("هذه المحادثة غير موجودة"); return null; }
    const started = window.MunjizAgent.resume(run, { hooks: makeHooks(chat) });
    if (!started) return null;
    activeRuns.set(run.id, started);
    if (location.hash !== "#/c/" + chat.id) location.hash = "#/c/" + chat.id;
    else renderChat(chat.id);
    if (loud) toast("أُكمل من حيث توقّف");
    return started;
  }

  // تشغيلات اتقطعت (الصفحة اتقفلت أو النظام قتل التطبيق):
  // بنحفظ اللي اتكتب، وبنعلمها «متقطع»، والاستكمال يبقى أوتوماتيك
  // لو لسه فريش (آخر ساعتين).
  const RESUME_WINDOW = 2 * 60 * 60 * 1000;
  const SERVER_WINDOW = 6 * 60 * 1000;   // سيرفر لسه شغال: ما نقاطعوش
  let autoResumeDone = false;

  function markInterrupted() {
    S.runs().forEach((r) => {
      if (r.status !== "running") return;
      const age = Date.now() - (r.updatedAt || r.createdAt || 0);
      // تشغيل على السيرفر ولسه جديد: سيب السيرفر يخلّصه
      if (r.server && age < SERVER_WINDOW) return;
      const fresh = age < RESUME_WINDOW;
      S.updateRun(r.id, {
        status: "interrupted",
        server: false,
        answer: r.answer || r.answerDraft || "",
        autoResume: fresh,
        finishedAt: r.finishedAt || Date.now()
      });
    });
  }

  function autoResume() {
    if (autoResumeDone || authState !== "in" || !online) return;
    autoResumeDone = true;
    const list = S.runs().filter((r) => r.status === "interrupted" && r.autoResume &&
      Date.now() - (r.updatedAt || r.createdAt || 0) < RESUME_WINDOW);
    if (!list.length) return;
    // واحد بس، الأحدث — عشان ما نفتحش شغل كتير من غير ما يطلب
    const r = list[list.length - 1];
    const started = resumeRun(r, false);
    if (started) toast("أكملتُ العمل الذي كان جاريًا وأنت خارج التطبيق");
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

  /* ---------------- المرفقات ---------------- */

  const MAX_TEXT = 20000;

  function fmtSize(n) {
    if (n == null) return "";
    if (n < 1024) return n + " بايت";
    if (n < 1024 * 1024) return Math.round(n / 1024) + " ك.ب";
    return (n / (1024 * 1024)).toFixed(1) + " م.ب";
  }

  function renderAttachBar() {
    const bar = document.getElementById("attach-bar");
    if (!bar) return;
    const modeChip = artMode
      ? '<div class="att-chip mode-chip"><span>' + ICON.play + "معاينة حية</span>" +
        '<button type="button" id="mode-clear" aria-label="إلغاء">✕</button></div>'
      : "";
    if (!pending.length && !artMode) { bar.hidden = true; bar.innerHTML = ""; return; }
    bar.hidden = false;
    bar.innerHTML = modeChip + pending.map((a, i) =>
      '<div class="att-chip">' +
      (a.kind === "image" && a.dataUrl
        ? '<img src="' + a.dataUrl + '" alt="">'
        : '<span class="att-ico">' + (a.kind === "image" ? "🖼" : "📄") + "</span>") +
      '<span class="att-name">' + esc(a.name) + (a.text ? "" : " · يُقرأ عند الإرسال") + "</span>" +
      '<button class="att-x" data-att="' + i + '" aria-label="إزالة">✕</button>' +
      "</div>").join("");
    bar.querySelectorAll("[data-att]").forEach((b) => {
      b.addEventListener("click", () => { pending.splice(Number(b.dataset.att), 1); renderAttachBar(); });
    });
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("#mode-clear")) {
      artMode = false;
      renderAttachBar();
      updateSendButton();
      goalInput.placeholder = "اسأل Aeon";
    }
  });

  function hasVisionProvider() {
    const s = S.settings();
    return !!(s.apiKey && s.apiBase && s.apiModel);
  }

  function readDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 1280;
          let w = img.width, h = img.height;
          if (Math.max(w, h) > max) {
            const k = max / Math.max(w, h);
            w = Math.round(w * k);
            h = Math.round(h * k);
          }
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          let q = 0.82;
          let url = c.toDataURL("image/jpeg", q);
          while (url.length > 620000 && q > 0.45) { q -= 0.12; url = c.toDataURL("image/jpeg", q); }
          resolve(url);
        };
        img.onerror = reject;
        img.src = String(fr.result);
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve(true);
      s.onerror = () => reject(new Error("cdn"));
      document.head.appendChild(s);
    });
  }

  async function loadPdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    } catch (e) {}
    return window.pdfjsLib;
  }

  async function extractPdf(file) {
    const lib = await loadPdfJs();
    const buf = await file.arrayBuffer();
    const pdf = await lib.getDocument({ data: buf }).promise;
    const pages = Math.min(pdf.numPages, 12);
    let out = "";
    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      out += tc.items.map((it) => it.str).join(" ") + "\n\n";
      if (out.length > MAX_TEXT) break;
    }
    return { text: out.trim().slice(0, MAX_TEXT), pages: pdf.numPages };
  }

  async function extractDocx(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer);
    let eocd = -1;
    for (let i = buf.length - 22; i >= 0 && i > buf.length - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("zip");
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    let target = null;
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true);
      const compSize = dv.getUint32(off + 20, true);
      const nameLen = dv.getUint16(off + 28, true);
      const extraLen = dv.getUint16(off + 30, true);
      const commentLen = dv.getUint16(off + 32, true);
      const localOff = dv.getUint32(off + 42, true);
      const name = new TextDecoder().decode(buf.subarray(off + 46, off + 46 + nameLen));
      if (name === "word/document.xml") { target = { method: method, compSize: compSize, localOff: localOff }; break; }
      off += 46 + nameLen + extraLen + commentLen;
    }
    if (!target) throw new Error("docx");
    const lo = target.localOff;
    const lnameLen = dv.getUint16(lo + 26, true);
    const lextraLen = dv.getUint16(lo + 28, true);
    const start = lo + 30 + lnameLen + lextraLen;
    const comp = buf.subarray(start, start + target.compSize);
    let bytes;
    if (target.method === 0) {
      bytes = comp;
    } else {
      if (typeof DecompressionStream === "undefined") throw new Error("no_inflate");
      const ds = new DecompressionStream("deflate-raw");
      const stream = new Blob([comp]).stream().pipeThrough(ds);
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    const xml = new TextDecoder().decode(bytes);
    const text = xml
      .replace(/<w:p[^>]*>/g, "\n")
      .replace(/<w:tab[^>]*>/g, "\t")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, "\n\n");
    return { text: text.trim().slice(0, MAX_TEXT) };
  }

  async function ocrImage(dataUrl, onProgress) {
    if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
    const out = await window.Tesseract.recognize(dataUrl, "ara+eng", {
      tessedit_pageseg_mode: "6",
      logger: (m) => { if (onProgress && m.status === "recognizing text") onProgress(Math.round(m.progress * 100)); }
    });
    return String((out && out.data && out.data.text) || "").trim();
  }

  async function addFiles(files) {
    const list = Array.from(files || []);
    for (const f of list) {
      if (pending.length >= 3) { toast("ثلاثة مرفقات كحد أقصى في الرسالة"); break; }
      const name = f.name || "ملف";
      const ext = (name.split(".").pop() || "").toLowerCase();
      const base = { id: "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name, size: f.size };
      try {
        if (/^image\//.test(f.type || "")) {
          toast("أجهّز الصورة…");
          const rawUrl = await readDataUrl(f);
          const dataUrl = await compressImage(f);
          const att = Object.assign({}, base, { kind: "image", dataUrl: dataUrl, text: "" });
          pending.push(att);
          renderAttachBar();
          if (!hasVisionProvider()) {
            toast("أقرأ نص الصورة… (أول مرة تأخذ وقتًا)");
            try {
              att.text = await ocrImage(rawUrl, (pc) => { if (pc % 25 === 0) toast("قراءة الصورة… " + pc + "%"); });
            } catch (e) { att.text = ""; }
            if (att.text) toast("تم استخراج نص الصورة");
            renderAttachBar();
          }
        } else if (ext === "pdf") {
          toast("أستخرج نص PDF…");
          const r = await extractPdf(f);
          if (!r.text) throw new Error("empty");
          pending.push(Object.assign({}, base, { kind: "pdf", text: r.text, pages: r.pages }));
        } else if (ext === "docx") {
          toast("أستخرج نص الملف…");
          const r = await extractDocx(f);
          if (!r.text) throw new Error("empty");
          pending.push(Object.assign({}, base, { kind: "doc", text: r.text }));
        } else {
          const text = String(await f.text()).slice(0, MAX_TEXT);
          pending.push(Object.assign({}, base, { kind: "text", text: text }));
        }
      } catch (e) {
        toast("تعذّر قراءة «" + name + "». جرّب ملفًا نصيًا أو صورة أكثر وضوحًا.");
      }
      renderAttachBar();
    }
  }

  function pickFiles(kind) {
    const input = document.createElement("input");
    input.type = "file";
    if (kind === "image") {
      input.accept = "image/*";
      input.multiple = false;
    } else {
      input.accept = ".txt,.md,.markdown,.json,.csv,.log,.js,.mjs,.ts,.tsx,.jsx,.py,.java,.c,.h,.cpp,.cs,.go,.rs,.php,.rb,.swift,.kt,.sql,.html,.css,.scss,.xml,.yml,.yaml,.sh,.env,.pdf,.docx";
      input.multiple = true;
    }
    input.onchange = () => { addFiles(input.files); input.value = ""; };
    input.click();
  }

  function openAttachSheet() {
    openSheet("أضف إلى الرسالة",
      '<button class="menu-item" id="at-art"><span class="ico">' + ICON.play + "</span>تطبيق أو صفحة — معاينة حية<small>›</small></button>" +
      '<button class="menu-item" id="at-img"><span class="ico">' + ICON.clip + "</span>صورة أو لقطة شاشة</button>" +
      '<button class="menu-item" id="at-file"><span class="ico">' + ICON.note + "</span>ملف أو مستند</button>" +
      '<button class="menu-item" id="at-ex"><span class="ico">' + ICON.info + "</span>أمثلة جاهزة</button>" +
      '<p class="hint" style="margin-top:14px">الصور تُقرأ بالذكاء الاصطناعي، والملفات النصية وPDF وWord يُستخرج نصها على جهازك. ' +
      "ثلاثة مرفقات كحد أقصى.</p>");
    document.getElementById("at-art").addEventListener("click", () => {
      closeSheet();
      artMode = true;
      renderAttachBar();
      updateSendButton();
      goalInput.placeholder = "اكتب ما تريد بناءه…";
      goalInput.focus();
      toast("وضع المعاينة: اطلب تطبيقًا أو صفحة");
    });
    document.getElementById("at-img").addEventListener("click", () => { closeSheet(); pickFiles("image"); });
    document.getElementById("at-file").addEventListener("click", () => { closeSheet(); pickFiles("file"); });
    document.getElementById("at-ex").addEventListener("click", () => { closeSheet(); openExamples(); });
  }

  function attachmentsHTML(run) {
    const atts = run.attachments || [];
    if (!atts.length) return "";
    return '<div class="att-list">' + atts.map((a) => {
      if (a.kind === "image" && a.dataUrl) {
        return '<div class="att-view"><img src="' + a.dataUrl + '" alt="' + esc(a.name) + '"></div>';
      }
      const label = a.kind === "image" ? "صورة" : a.kind === "pdf" ? "PDF" : a.kind === "doc" ? "مستند" : "ملف";
      return '<div class="att-doc"><span class="att-ico">📄</span><span>' + esc(a.name) + "</span>" +
        "<small>" + label + (a.pages ? " · " + a.pages + " صفحة" : "") +
        (a.text ? " · نص مستخرج" : "") + "</small></div>";
    }).join("") + "</div>";
  }

  /* ---------------- تنسيق الجواب ---------------- */

  function inlineFormat(escaped) {
    return escaped
      .replace(/\*\*([^*]{1,80})\*\*/g, "<b>$1</b>")
      .replace(/`([^`]{1,120})`/g, '<code class="inline-code">$1</code>');
  }

  function proseHTML(chunk) {
    const lines = String(chunk || "").split(/\r?\n/);
    const out = [];
    let bullets = [];
    const flush = () => {
      if (!bullets.length) return;
      out.push('<ul class="ans-list">' + bullets.map((b) => '<li dir="auto">' + inlineFormat(esc(b)) + "</li>").join("") + "</ul>");
      bullets = [];
    };
    lines.forEach((raw) => {
      const line = raw.trim();
      if (!line) { flush(); return; }
      const m = line.match(/^[-•*]\s+(.*)$/);
      if (m) { bullets.push(m[1]); return; }
      flush();
      out.push('<p class="ans-p" dir="auto">' + inlineFormat(esc(line)) + "</p>");
    });
    flush();
    return out.join("");
  }

  function answerBody(text, skipPreview) {
    const src = String(text || "");
    if (src.indexOf("```") < 0) return proseHTML(src);
    const out = [];
    const re = /```([a-zA-Z0-9+#._-]*)\n?([\s\S]*?)```/g;
    let last = 0, m;
    while ((m = re.exec(src))) {
      const lang0 = (m[1] || "").toLowerCase();
      const code0 = m[2].replace(/\s+$/, "");
      // لو الصفحة معروضة كمعاينة حية، ما نكرّرهاش كنص طويل في المحادثة
      if (skipPreview && (lang0 === "html" || lang0 === "htm" || lang0 === "svg" || A.looksHtml(code0))) {
        if (m.index > last) out.push(proseHTML(src.slice(last, m.index)));
        last = m.index + m[0].length;
        continue;
      }
      if (m.index > last) out.push(proseHTML(src.slice(last, m.index)));
      const lang = lang0;
      const code = code0;
      out.push('<div class="code-block"><div class="code-head"><span>' + esc(lang || "code") +
        '</span><button class="code-copy" type="button">نسخ</button></div><pre dir="ltr"><code>' +
        esc(code) + "</code></pre></div>");
      last = m.index + m[0].length;
    }
    if (last < src.length) out.push(proseHTML(src.slice(last)));
    return out.join("");
  }

  function turnHTML(run) {
    const openSet = {};
    const steps = (run.steps || []).map((s) => stepHTML(s, openSet)).join("");
    const running = run.status === "running";
    const streaming = live.active && live.runId === run.id && !run.answer;
    const answerText = run.answer || (streaming ? live.text : "") || (running ? run.answerDraft || "" : "");
    const answerBlock = answerText
      ? '<div class="answer"><div class="answer-text' + (streaming ? " streaming" : "") + '" id="answer-' + run.id + '">' +
        answerBody(answerText, !!run.artifact) + "</div></div>"
      : "";
    const ocrUsed = (run.attachments || []).some((a) => a.kind === "image" && a.text);
    const meta = !running && (run.totalMs || ocrUsed)
      ? '<div class="turn-meta">' +
        (run.totalMs ? '<span class="meta-item">استغرق ' + esc(fmtSecs(run.totalMs)) + "</span>" : "") +
        (ocrUsed ? '<span class="meta-item">قُرئت الصورة على جهازك. راجع الأرقام إن كانت مهمة.</span>' : "") +
        "</div>"
      : "";
    return '<div class="turn" data-run="' + run.id + '">' +
      attachmentsHTML(run) +
      '<div class="run-goal">' + esc(run.goal) + "</div>" +
      (steps ? '<div class="steps">' + steps + "</div>" : "") +
      answerBlock + artifactHTML(run) +
      (run.status === "interrupted"
        ? '<button class="resume-btn" data-resume="' + run.id + '">أكمل من حيث توقّف</button>' +
          '<p class="bg-note">انقطع العمل قبل اكتماله (خروج من التطبيق أو إغلاق النظام). والجواب المكتوب محفوظ.</p>'
        : "") +
      meta + "</div>";
  }

  function thinkingHTML(run) {
    const label = run.mode === "artifact"
      ? "يبني المعاينة…"
      : window.MunjizLLM && window.MunjizLLM.isSimpleChat && window.MunjizLLM.isSimpleChat(run.goal)
      ? "يكتب الرد…"
      : !(run.plan && run.plan.length) && !run.steps.length
      ? "يضع الخطة…"
      : (run.steps.length && run.steps[run.steps.length - 1].status === "running" ? "ينفّذ…" : "يكتب الجواب…");
    const bgOn = !!(window.AeonBG && window.AeonBG.enabled());
    return '<div class="thinking"><span class="dots"><i></i><i></i><i></i></span><span>' + label +
      '</span>' + (run.server
        ? '<span class="bg-chip" title="يستمر العمل على السيرفر حتى لو أغلقت التطبيق">على السيرفر</span>'
        : bgOn
        ? '<span class="bg-chip" title="يستمر العمل إذا خرجت من التطبيق">يستمر في الخلفية</span>'
        : "") +
      (run.server ? "" : '<button class="stop" data-stop="' + run.id + '">إيقاف</button>') + '</div>';
  }

  /* ---------------- شاشة المحادثة ---------------- */

  function renderChat(chatId) {
    const chat = S.getChat(chatId);
    composer.hidden = false;
    if (!chat) {
      topbar.innerHTML = '<div class="title"><b>Aeon</b></div>';
      view.innerHTML = '<p class="empty">هذه المحادثة غير موجودة.</p>';
      return;
    }

    const runs = S.chatRuns(chat.id);
    const running = runs.find((r) => r.status === "running");

    const chatProj = S.projOfChat(chat.id);
    topbar.innerHTML =
      '<a class="round-btn" href="#/chats" aria-label="المحادثات">' + ICON.back + "</a>" +
      '<div class="title"><b>' + esc(chat.title) + "</b><span>" +
      (chatProj ? esc(chatProj.name) + " · " : "") +
      (running ? "يعمل الآن…" : esc(fmtTime(chat.updatedAt))) + "</span></div>" +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    view.innerHTML = runs.length
      ? runs.map(turnHTML).join("") + (running ? thinkingHTML(running) : "") + bgInviteHTML()
      : '<p class="empty">اكتب أول رسالة في هذه المحادثة.</p>';

    document.getElementById("menu-btn").addEventListener("click", openMenu);
    hydratePreviews(view);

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
    view.querySelectorAll("[data-resume]").forEach((btn) => {
      btn.addEventListener("click", () => resumeRun(S.getRun(btn.dataset.resume), true));
    });
    const inviteYes = document.getElementById("bg-invite-yes");
    if (inviteYes) {
      inviteYes.addEventListener("click", async () => {
        const p = await window.AeonBG.ask();
        S.setSettings({ notifyAsked: true });
        toast(p === "granted" ? "الإشعارات مفعّلة" : "الإشعارات غير مفعّلة — يمكنك تفعيلها من الإعدادات");
        renderChat(chat.id);
      });
    }
    const inviteNo = document.getElementById("bg-invite-no");
    if (inviteNo) inviteNo.addEventListener("click", () => { S.setSettings({ notifyAsked: true }); renderChat(chat.id); });

    goalInput.placeholder = "أكمل المحادثة…";
    updateSendButton();
    if (running) window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }

  function refreshChat(chatId) {
    if (location.hash !== "#/c/" + chatId) return;
    renderChat(chatId);
  }

  // عرض خفيف مرة واحدة بس: تفعّل الإشعارات؟
  function bgInviteHTML() {
    if (!window.AeonBG) return "";
    // الضيف ما يتعرضش لطلب الإشعارات: التشغيل في الخلفية مقفول في جلسته
    if (window.AeonGuest && window.AeonGuest.isGuest()) return "";
    const st = window.AeonBG.state();
    if (st.perm !== "default" || S.settings().notifyAsked) return "";
    return '<div class="bg-invite">' +
      '<p>هل أرسل إليك إشعارًا عند اكتمال الرد وأنت خارج التطبيق؟</p>' +
      '<div class="row"><button class="btn-check" id="bg-invite-yes">فعّل الإشعارات</button>' +
      '<button class="bg-skip" id="bg-invite-no">ليس الآن</button></div></div>';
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
      ? '<div class="runs-title">' + chats.length + " " + arCount(chats.length, "محادثات", "محادثة") + "</div>" +
        chats.map((c) => {
          const last = S.lastRun(c.id);
          const working = S.chatRuns(c.id).some((r) => r.status === "running");
          const rawPreview = last ? String(last.answer || last.goal || "") : "";
          const preview = rawPreview
            ? (rawPreview.split(/\r?\n/).map((l) => l.replace(/^\s*[-•*]\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean)[0] || "").slice(0, 110)
            : "لا رسائل بعد";
          return '<div class="chat-row">' +
            '<a class="chat-open" href="#/c/' + c.id + '">' +
            '<div class="txt"><div class="g">' + esc(c.title) + "</div>" +
            '<div class="m">' + (working ? '<span class="live-dot"></span>يعمل الآن · ' : "") +
            (c.projectId && S.getProj(c.projectId) ? '<span class="proj-tag">' + esc(S.getProj(c.projectId).name) + "</span> " : "") +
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
      '<button class="menu-item" id="c-export"><span class="ico">' + ICON.down + "</span>تصدير المحادثة</button>" +
      '<button class="menu-item" id="c-share"><span class="ico">' + ICON.link + "</span>" +
      (chat.shareToken ? "إدارة المشاركة" : "شارك المحادثة برابط") + "</button>" +
      '<button class="menu-item" id="c-proj"><span class="ico">' + ICON.folder + "</span>" +
      (S.projOfChat(chatId) ? "تغيير المشروع" : "أضف إلى مشروع") + "</button>" +
      '<button class="menu-item" id="c-delete" style="color:var(--danger)"><span class="ico">' + ICON.trash + "</span>حذف المحادثة</button>");

    document.getElementById("c-open").addEventListener("click", () => { closeSheet(); location.hash = "#/c/" + chatId; });
    const cExport = document.getElementById("c-export");
    if (cExport) cExport.addEventListener("click", () => openExport(chatId));
    const cShare = document.getElementById("c-share");
    if (cShare) cShare.addEventListener("click", () => openShare(chatId));
    const cProj = document.getElementById("c-proj");
    if (cProj) cProj.addEventListener("click", () => openChatProjectPicker(chatId));
    document.getElementById("c-rename").addEventListener("click", () => {
      openSheet("إعادة تسمية",
        '<div class="field"><label>اسم المحادثة</label><input id="rn-name" maxlength="60" value="' + esc(chat.title) + '"></div>' +
        '<button class="btn-wide" id="rn-save">حفظ الاسم</button>');
      const inp = document.getElementById("rn-name");
      if (inp) { try { inp.focus(); inp.select(); } catch (e) {} }
      const commit = () => {
        const v = inp ? inp.value.trim() : "";
        if (!v) { toast("اكتب اسمًا للمحادثة"); return; }
        S.renameChat(chatId, v);
        closeSheet();
        renderChats();
        toast("تم التغيير");
      };
      const saveBtn = document.getElementById("rn-save");
      if (saveBtn) saveBtn.addEventListener("click", commit);
      if (inp) inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } });
    });
    document.getElementById("c-delete").addEventListener("click", () => {
      if (!confirm("حذف «" + chat.title + "» وكل رسائلها؟")) return;
      S.deleteChat(chatId);
      closeSheet();
      renderChats();
      toast("تم الحذف");
    });
  }

  /* ---------------- تصدير المحادثة ----------------
     نص: ملف .txt ينزل على الجهاز.
     PDF: صفحة طباعة عربية RTL جوه إطار مخفي، ونفتح حوار الطباعة
     (حفظ كـPDF) — الطريقة الوحيدة اللي بتطلع عربي سليم بلا مكتبات. */

  function exportText(chat) {
    const runs = S.chatRuns(chat.id);
    const lines = ["Aeon — " + chat.title, "تاريخ التصدير: " + fmtTime(Date.now()), ""];
    runs.forEach((r, i) => {
      lines.push("(" + (i + 1) + ") " + String(r.goal || ""));
      lines.push(String(r.answer || r.answerDraft || ""));
      lines.push("");
      lines.push("----------------------------------------");
      lines.push("");
    });
    return lines.join("\n");
  }

  function downloadText(chat) {
    const text = exportText(chat);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (chat.title || "محادثة").replace(/[\\/:*?"<>|]/g, " ").trim().slice(0, 50) + ".txt";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
    return text;
  }

  function exportHTML(chat) {
    const runs = S.chatRuns(chat.id);
    const esc2 = esc;
    const body = runs.map((r, i) =>
      '<section class="t"><div class="q">' + esc2(r.goal || "") + "</div>" +
      '<div class="a">' + answerBody(String(r.answer || r.answerDraft || "")) + "</div></section>").join("");
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' +
      esc2(chat.title) + '</title><style>' +
      "@page{size:A4;margin:16mm}" +
      "body{font-family:'IBM Plex Sans Arabic',Tahoma,sans-serif;color:#111;line-height:1.9;margin:0}" +
      "h1{font-size:18px;margin:0 0 4px}.meta{color:#666;font-size:11px;margin-bottom:18px}" +
      ".t{margin:0 0 18px;page-break-inside:avoid;border-bottom:1px solid #e5e5e5;padding-bottom:14px}" +
      ".q{font-weight:700;font-size:13.5px;margin-bottom:8px}.a{font-size:12.5px;white-space:pre-wrap}" +
      ".a p{margin:0 0 8px}.a ul,.a ol{margin:0 0 8px;padding-inline-start:18px}" +
      "pre{background:#f5f5f5;padding:10px;border-radius:8px;font-size:11px;white-space:pre-wrap;direction:ltr;text-align:left}" +
      "</style></head><body><h1>" + esc2(chat.title) + "</h1>" +
      '<div class="meta">Aeon — تصدير محادثة · ' + esc2(fmtTime(Date.now())) + " · " +
      runs.length + " رسالة</div>" + body + "</body></html>";
  }

  function printChat(chat) {
    const html = exportHTML(chat);
    const old = document.getElementById("print-frame");
    if (old) old.remove();
    const fr = document.createElement("iframe");
    fr.id = "print-frame";
    fr.style.cssText = "position:fixed;left:-9999px;top:0;width:800px;height:1000px;border:0";
    document.body.appendChild(fr);
    const doc = fr.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      try {
        fr.contentWindow.focus();
        fr.contentWindow.print();
      } catch (e) { toast("تعذّر فتح الطباعة — جرّب من متصفح آخر"); }
    }, 350);
  }

  function openExport(chatId) {
    const chat = S.getChat(chatId);
    if (!chat) return;
    const runs = S.chatRuns(chat.id);
    if (!runs.length) { toast("لا يوجد محتوى للتصدير"); return; }
    openSheet("تصدير المحادثة",
      '<p class="proj-instr" style="margin-bottom:14px">' + runs.length + " " +
      arCount(runs.length, "رسائل", "رسالة") + " — نزّل نسخة نصية، أو اطبعها كـPDF." +
      "</p>" +
      '<button class="btn-wide" id="ex-txt">نزّل ملف نصي (.txt)</button>' +
      '<button class="btn-check" id="ex-pdf" style="margin-top:10px">PDF — طباعة ثم «حفظ كـPDF»</button>' +
      '<p class="hint" style="margin-top:10px;color:var(--dim);font-size:11.5px;line-height:1.8">في حوار الطباعة اختر «حفظ كـPDF» بدل الطابعة، فينزل الملف على جهازك بنفس التنسيق العربي.</p>');
    document.getElementById("ex-txt").addEventListener("click", () => {
      downloadText(chat);
      closeSheet();
      toast("نزل الملف النصي");
    });
    document.getElementById("ex-pdf").addEventListener("click", () => {
      closeSheet();
      printChat(chat);
    });
  }

  /* ---------------- مشاركة المحادثة برابط ----------------
     المحادثة بتتحوّل لصفحة قراءة عامة (بلا حساب) على العامل،
     والرابط يفضل شغال لحد ما المستخدم يوقف المشاركة. */

  function openShare(chatId) {
    const chat = S.getChat(chatId);
    if (!chat) return;
    const runs = S.chatRuns(chat.id).filter((r) => r.answer);
    if (!runs.length) { toast("لا يوجد رد في هذه المحادثة بعد"); return; }

    if (chat.shareToken) {
      const url = (window.AeonCron ? window.AeonCron.url : "") + "s/" + chat.shareToken;
      openSheet("المشاركة",
        '<p class="proj-instr" style="margin-bottom:12px">الرابط شغال، وأي حد يفتحه يقرأ المحادثة بلا حساب.</p>' +
        '<div class="share-link" id="share-url">' + esc(url) + "</div>" +
        '<button class="btn-check" id="share-copy" style="margin-top:10px">انسخ الرابط</button>' +
        '<button class="btn-wide" id="share-stop" style="margin-top:10px;background:var(--danger)">أوقف المشاركة</button>');
      document.getElementById("share-copy").addEventListener("click", () => { copyText(url); toast("نُسخ الرابط"); });
      document.getElementById("share-stop").addEventListener("click", async () => {
        await window.AeonCron.unshare(chat.shareToken);
        S.updateChat(chat.id, { shareToken: "" });
        closeSheet();
        toast("أُوقفت المشاركة — الرابط لم يعد يعمل");
      });
      return;
    }

    openSheet("شارك المحادثة",
      '<p class="proj-instr" style="margin-bottom:12px">هتتعمل صفحة قراءة فقط لهذه المحادثة (' +
      runs.length + " " + arCount(runs.length, "رسائل", "رسالة") + ')، بلا حساب وبلا تعديل. تقدر توقفها في أي وقت.</p>' +
      '<button class="btn-wide" id="share-make">أنشئ الرابط</button>');

    document.getElementById("share-make").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "جارٍ الإنشاء…";
      const turns = runs.slice(-20).map((r) => ({ q: r.goal || "", a: String(r.answer || "") }));
      const res = await window.AeonCron.share({ title: chat.title, turns: turns });
      if (!res || !res.ok) {
        btn.disabled = false;
        btn.textContent = "أنشئ الرابط";
        toast("تعذّر إنشاء الرابط — تأكد من الاتصال");
        return;
      }
      S.updateChat(chat.id, { shareToken: res.token });
      openShare(chat.id);
      copyText(res.url);
      toast("الرابط جاهز ومنسوخ");
    });
  }

  /* ---------------- المهام المجدولة ----------------
     «كل صباح ٨ الصبح ابعتلي ملخص يومي» → مهمة على السيرفر (Cloudflare
     Worker) بتنفّذ في وقتها وتكتب النتيجة في المحادثات، حتى لو
     التطبيق مقفول. النسخة المحلية للعرض والإدارة فقط. */

  const AR_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

  function fmtHM(hh, mm) {
    const h12 = ((hh + 11) % 12) + 1;
    const part = hh < 12 ? "ص" : "م";
    const m = String(mm || 0).padStart(2, "0");
    return h12 + ":" + m + " " + part;
  }

  function daysLabel(days) {
    const d = Array.isArray(days) ? days : [];
    if (!d.length) return "كل يوم";
    if (d.length === 5 && d.indexOf(0) >= 0 && d.indexOf(4) >= 0) return "أيام العمل";
    return d.map((x) => AR_DAYS[x]).join("، ");
  }

  /** يفهم «كل صباح ٨ الصبح…» من كلام المستخدم */
  function parseSchedIntent(text) {
    const raw = String(text || "");
    const norm = raw
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));

    const recRe = /كل\s*(يوم|صباح|مساء|أسبوع|اسبوع)|يومي[ًا]*|أيام\s*العمل|ايام\s*العمل|كل\s+(ال)?(سبت|أحد|احد|اثنين|ثلاثاء|أربعاء|اربعاء|خميس|جمعة|جمعه)/;
    if (!recRe.test(norm)) return null;

    let hh = null, mm = 0, matched = "";
    const tRe = /(\d{1,2})(?::(\d{1,2}))?\s*(الصبح|صباح[ًا]*|مساء[ًا]*|العصر|الظهر|الليل|بالليل|بعد\s*الظهر|ص|م)(?![ء-ي])/;
    const m = norm.match(tRe);
    if (m) {
      hh = Number(m[1]);
      mm = Number(m[2] || 0);
      matched = m[0];
      const w = m[3];
      const pm = /مساء|العصر|الظهر|الليل|^م$/.test(w);
      if (pm && hh < 12) hh += 12;
      if (!pm && hh === 12) hh = 0;
    } else {
      const p2 = norm.match(/(?:الساعة|الساعه)\s*(\d{1,2})(?::(\d{1,2}))?/);
      if (p2) {
        hh = Number(p2[1]);
        mm = Number(p2[2] || 0);
        matched = p2[0];
        if (/مساء|العصر|الليل|الظهر/.test(norm) && hh < 12) hh += 12;
      }
    }
    if (hh == null || !(hh >= 0 && hh <= 23)) hh = 8;

    let days = [];
    if (/أيام\s*العمل|ايام\s*العمل/.test(norm)) days = [0, 1, 2, 3, 4];
    else {
      const names = { "السبت": 6, "سبت": 6, "الأحد": 0, "احد": 0, "أحد": 0, "الاثنين": 1, "اثنين": 1, "الثلاثاء": 2, "ثلاثاء": 2, "الأربعاء": 3, "اربعاء": 3, "أربعاء": 3, "الخميس": 4, "خميس": 4, "الجمعة": 5, "جمعة": 5, "جمعه": 5 };
      Object.keys(names).forEach((k) => {
        if (new RegExp("كل\\s*" + k).test(norm)) days = [names[k]];
      });
    }

    let title = norm;
    if (matched) title = title.replace(matched, " ");
    title = title
      .replace(/كل\s*(يوم|صباح|مساء|أسبوع|اسبوع)|يومي[ًا]{1,2}|أيام\s*العمل|ايام\s*العمل/g, " ")
      .replace(/كل\s*(ال)?(سبت|أحد|احد|اثنين|ثلاثاء|أربعاء|اربعاء|خميس|جمعة|جمعه)/g, " ")
      .replace(/(^|\s)كل(\s|$)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (title.length < 4) title = raw.replace(/\s+/g, " ").trim().slice(0, 50);

    return { hh: hh, mm: mm, days: days, title: title.slice(0, 60), text: raw.trim().slice(0, 600) };
  }

  function schedWhenText(sc) {
    return daysLabel(sc.days) + " الساعة " + fmtHM(sc.hh, sc.mm);
  }

  function renderTasks() {
    composer.hidden = true;
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>المهام المجدولة</b></div>' +
      '<button class="round-btn" id="task-add" aria-label="مهمة جديدة">' + ICON.plus + "</button>";

    const list = S.scheds();
    view.innerHTML =
      '<div class="proj-intro">اكتب طلبك وحدّد الوقت، وAeon ينفّذه على السيرفر في وقته — حتى لو التطبيق مقفول — وتظهر النتيجة هنا في المحادثات.</div>' +
      (list.length
        ? list.map((sc) => '<div class="task-card' + (sc.enabled ? "" : " off") + '">' +
            '<div class="task-top">' +
              '<div class="task-time">' + fmtHM(sc.hh, sc.mm) + "</div>" +
              '<div class="task-title">' + esc(sc.title) + "</div>" +
              '<button class="task-switch' + (sc.enabled ? " on" : "") + '" data-task-toggle="' + sc.id + '" aria-label="تفعيل">' +
              "<span></span></button>" +
            "</div>" +
            '<div class="task-meta">' + daysLabel(sc.days) +
              (sc.lastAt ? " · آخر تشغيل " + fmtTime(sc.lastAt) : " · لم تُنفّذ بعد") +
              (sc.lastResult === "ok" ? " ✓" : sc.lastResult ? " · " + esc(sc.lastResult) : "") +
            "</div>" +
            '<div class="task-actions">' +
              '<button class="proj-mini" data-task-now="' + sc.id + '">جرّب الآن</button>' +
              '<button class="proj-mini" data-task-edit="' + sc.id + '">تعديل</button>' +
              '<button class="pr-x" data-task-del="' + sc.id + '" aria-label="حذف">✕</button>' +
            "</div></div>").join("")
        : '<p class="empty">لا مهام مجدولة بعد.<br>قل مثلًا: «كل صباح ٨ الصبح ابعتلي ملخص يومي».</p>') +
      '<button class="btn-wide" id="task-add-2">مهمة جديدة</button>';

    document.getElementById("task-add").addEventListener("click", () => openSchedForm(null));
    const b2 = document.getElementById("task-add-2");
    if (b2) b2.addEventListener("click", () => openSchedForm(null));

    view.querySelectorAll("[data-task-toggle]").forEach((b) => {
      b.addEventListener("click", async () => {
        const sc = S.getSched(b.dataset.taskToggle);
        if (!sc) return;
        const next = !sc.enabled;
        S.updateSched(sc.id, { enabled: next });
        renderTasks();
        const r = await window.AeonCron.save(S.getSched(sc.id));
        toast(next ? (r.ok ? "المهمة مفعّلة" : "مفعّلة على جهازك — السيرفر غير متاح الآن") : "المهمة متوقفة");
      });
    });
    view.querySelectorAll("[data-task-edit]").forEach((b) => {
      b.addEventListener("click", () => openSchedForm(S.getSched(b.dataset.taskEdit)));
    });
    view.querySelectorAll("[data-task-del]").forEach((b) => {
      b.addEventListener("click", async () => {
        const sc = S.getSched(b.dataset.taskDel);
        if (!sc) return;
        if (!confirm("حذف مهمة «" + sc.title + "»؟")) return;
        S.deleteSched(sc.id);
        renderTasks();
        window.AeonCron.remove(sc.id);
        toast("حُذفت المهمة");
      });
    });
    view.querySelectorAll("[data-task-now]").forEach((b) => {
      b.addEventListener("click", async () => {
        const sc = S.getSched(b.dataset.taskNow);
        if (!sc) return;
        b.disabled = true;
        b.textContent = "جارٍ التنفيذ…";
        const r = await window.AeonCron.runNow(sc.id);
        b.disabled = false;
        b.textContent = "جرّب الآن";
        if (r && r.ok) {
          S.updateSched(sc.id, { lastAt: Date.now(), lastResult: "ok" });
          renderTasks();
          toast("نُفّذت — المحادثة ظهرت في المحادثات");
        } else {
          toast("لم يعمل الآن: " + ((r && r.error) || "السيرفر غير متاح"));
        }
      });
    });

    if (window.AeonCron && window.AeonCron.ready()) {
      window.AeonCron.list().then((r) => {
        if (!r || !r.ok || !Array.isArray(r.items)) return;
        let changed = false;
        r.items.forEach((it) => {
          const local = S.getSched(it.id);
          if (!local) return;
          if ((it.lastAt || 0) > (local.lastAt || 0) || (it.lastResult && it.lastResult !== local.lastResult)) {
            S.updateSched(local.id, { lastAt: it.lastAt || local.lastAt, lastResult: it.lastResult || local.lastResult });
            changed = true;
          }
        });
        if (changed && location.hash.indexOf("#/tasks") === 0) renderTasks();
      });
    }
  }

  function openSchedForm(sc) {
    const isNew = !sc;
    const days = sc ? (sc.days || []) : [];
    const repeat = !days.length ? "daily" : (days.length === 5 && days.indexOf(0) >= 0 ? "work" : "weekly");
    openSheet(isNew ? "مهمة مجدولة" : "تعديل المهمة",
      '<div class="field"><label>اسم المهمة</label>' +
      '<input id="sc-title" maxlength="60" value="' + esc(sc ? sc.title : "") + '" placeholder="مثال: ملخص يومي"></div>' +
      '<div class="field"><label>الطلب الذي ينفّذه Aeon</label>' +
      '<textarea id="sc-text" rows="3" maxlength="600" placeholder="مثال: أرسل إليّ ملخصًا يوميًا لما أنجزته اليوم">' + esc(sc ? sc.text : "") + "</textarea></div>" +
      '<div class="field"><label>الوقت</label>' +
      '<input id="sc-time" type="time" value="' + (sc ? String(sc.hh).padStart(2, "0") + ":" + String(sc.mm).padStart(2, "0") : "08:00") + '"></div>' +
      '<div class="field"><label>التكرار</label>' +
      '<div class="seg" id="sc-repeat">' +
      '<button data-rep="daily" class="' + (repeat === "daily" ? "on" : "") + '">كل يوم</button>' +
      '<button data-rep="work" class="' + (repeat === "work" ? "on" : "") + '">أيام العمل</button>' +
      '<button data-rep="weekly" class="' + (repeat === "weekly" ? "on" : "") + '">أسبوعيًا</button>' +
      "</div></div>" +
      '<div class="field" id="sc-weekday-wrap"' + (repeat === "weekly" ? "" : " hidden") + '><label>اليوم</label>' +
      '<select id="sc-weekday">' + AR_DAYS.map((d, i) => '<option value="' + i + '"' + (days[0] === i ? " selected" : "") + ">" + d + "</option>").join("") + "</select></div>" +
      '<button class="btn-wide" id="sc-save">' + (isNew ? "أنشئ المهمة" : "حفظ") + "</button>" +
      '<p class="hint" id="sc-hint" style="margin-top:10px;color:var(--dim);font-size:11.5px;line-height:1.8">التنفيذ على السيرفر مجاني ويعمل والتطبيق مقفول. تُحفظ المهمة على حسابك.</p>');

    let rep = repeat;
    sheetBody.querySelectorAll("#sc-repeat button").forEach((b) => {
      b.addEventListener("click", () => {
        rep = b.dataset.rep;
        sheetBody.querySelectorAll("#sc-repeat button").forEach((x) => x.classList.toggle("on", x === b));
        const wrap = document.getElementById("sc-weekday-wrap");
        if (wrap) wrap.hidden = rep !== "weekly";
      });
    });

    document.getElementById("sc-save").addEventListener("click", async () => {
      const title = document.getElementById("sc-title").value.trim();
      const text = document.getElementById("sc-text").value.trim();
      const time = document.getElementById("sc-time").value || "08:00";
      const parts = time.split(":");
      const hh = Number(parts[0]);
      const mm = Number(parts[1] || 0);
      if (text.length < 3 && title.length < 3) { toast("اكتب طلب المهمة"); return; }
      const d = rep === "daily" ? [] : rep === "work" ? [0, 1, 2, 3, 4] : [Number(document.getElementById("sc-weekday").value || 0)];
      const patch = { title: title || text.slice(0, 50), text: text || title, hh: hh, mm: mm, days: d, tz: "Africa/Cairo", enabled: true };
      const saved = isNew ? S.addSched(patch) : S.updateSched(sc.id, patch);
      closeSheet();
      renderTasks();
      const r = await window.AeonCron.save(saved);
      toast(r.ok ? "المهمة محفوظة وستُنفّذ " + schedWhenText(saved) : "محفوظة على جهازك — التشغيل على السيرفر يحتاج اتصالًا");
    });
  }

  /** شيت تأكيد لما المستخدم يكتب طلبًا مجدولًا في المحادثة */
  function openSchedConfirm(goal, intent) {
    openSheet("أعملها مهمة مجدولة؟",
      '<p class="proj-instr" style="margin-bottom:14px">' + esc(intent.title) + "</p>" +
      '<div class="field"><label>الوقت</label>' +
      '<input id="cf-time" type="time" value="' + String(intent.hh).padStart(2, "0") + ":" + String(intent.mm).padStart(2, "0") + '"></div>' +
      '<div class="field"><label>التكرار</label>' +
      '<div class="seg" id="cf-repeat">' +
      '<button data-rep="daily" class="' + (intent.days.length ? "" : "on") + '">كل يوم</button>' +
      '<button data-rep="work" class="' + (intent.days.length === 5 ? "on" : "") + '">أيام العمل</button>' +
      '<button data-rep="weekly" class="' + (intent.days.length && intent.days.length !== 5 ? "on" : "") + '">أسبوعيًا</button>' +
      "</div></div>" +
      '<div class="field" id="cf-weekday-wrap"' + (intent.days.length && intent.days.length !== 5 ? "" : " hidden") + '><label>اليوم</label>' +
      '<select id="cf-weekday">' + AR_DAYS.map((d, i) => '<option value="' + i + '"' + (intent.days[0] === i ? " selected" : "") + ">" + d + "</option>").join("") + "</select></div>" +
      '<button class="btn-wide" id="cf-save">أنشئ المهمة</button>' +
      '<button class="btn-check" id="cf-send" style="margin-top:10px">لا، نفّذها الآن كرسالة عادية</button>');

    let rep = intent.days.length ? (intent.days.length === 5 ? "work" : "weekly") : "daily";
    sheetBody.querySelectorAll("#cf-repeat button").forEach((b) => {
      b.addEventListener("click", () => {
        rep = b.dataset.rep;
        sheetBody.querySelectorAll("#cf-repeat button").forEach((x) => x.classList.toggle("on", x === b));
        const wrap = document.getElementById("cf-weekday-wrap");
        if (wrap) wrap.hidden = rep !== "weekly";
      });
    });

    document.getElementById("cf-send").addEventListener("click", () => {
      closeSheet();
      sendMessage(null, { skipSched: true });
    });

    document.getElementById("cf-save").addEventListener("click", async () => {
      const time = document.getElementById("cf-time").value || "08:00";
      const parts = time.split(":");
      const d = rep === "daily" ? [] : rep === "work" ? [0, 1, 2, 3, 4] : [Number(document.getElementById("cf-weekday").value || 0)];
      const sc = S.addSched({
        title: intent.title, text: intent.text,
        hh: Number(parts[0]), mm: Number(parts[1] || 0), days: d, tz: "Africa/Cairo", enabled: true
      });
      closeSheet();
      const chat = S.newChat("مهمة مجدولة: " + sc.title);
      const run = S.newRun(sc.text, chat.id, {});
      S.updateRun(run.id, {
        status: "done",
        answer: "تمام. سأنفّذ «" + sc.title + "» " + schedWhenText(sc) + " على السيرفر، وستجد النتيجة هنا في المحادثات حتى لو كان التطبيق مغلقًا. يمكنك تعديلها أو إيقافها من: القائمة ← المهام المجدولة.",
        model: "Aeon",
        finishedAt: Date.now(),
        totalMs: 0
      });
      location.hash = "#/c/" + chat.id;
      const r = await window.AeonCron.save(sc);
      toast(r.ok ? "المهمة مجدولة " + schedWhenText(sc) : "محفوظة على جهازك — التشغيل على السيرفر يحتاج اتصالًا");
    });
  }

  /* ---------------- المشاريع ----------------
     المشروع = تعليمات دائمة + محادثات + ملفات. كل محادثة جوّاه
     بتاخد سياق المشروع في كل رد (store.contextFor). */

  function projChats(proj) {
    const seen = {};
    const out = [];
    (proj.chats || []).forEach((id) => {
      const c = S.getChat(id);
      if (c && !seen[id]) { seen[id] = true; out.push(c); }
    });
    S.chats().forEach((c) => {
      if (c.projectId === proj.id && !seen[c.id]) { seen[c.id] = true; out.push(c); }
    });
    return out;
  }

  function projFiles(proj) {
    return (proj.files || []).map((id) => S.getArtifact(id)).filter(Boolean);
  }

  function renderProjs() {
    composer.hidden = true;
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>المشاريع</b></div>' +
      '<button class="round-btn" id="proj-add" aria-label="مشروع جديد">' + ICON.plus + "</button>";

    const list = S.projs();
    view.innerHTML =
      '<div class="proj-intro">المشروع يجمع محادثاته وملفاته وتعليماته، فيبقى Aeon فاهمًا سياقه في كل محادثة داخله.</div>' +
      (list.length
        ? list.map((p) => {
            const chats = projChats(p).length;
            const files = projFiles(p).length;
            return '<a class="proj-card" href="#/p/' + p.id + '">' +
              '<div class="pc-top"><span class="pc-ico">' + ICON.folder + "</span>" +
              '<span class="pc-name">' + esc(p.name) + "</span></div>" +
              (p.desc ? '<div class="pc-desc">' + esc(p.desc) + "</div>" : "") +
              '<div class="pc-meta">' + chats + " " + arCount(chats, "محادثات", "محادثة") +
              " · " + files + " " + arCount(files, "ملفات", "ملف") + "</div></a>";
          }).join("")
        : '<p class="empty">لا توجد مشاريع بعد.<br>ابدأ مشروعًا وضع فيه تعليماته ومحادثاته وملفاته.</p>') +
      '<button class="btn-wide" id="proj-add-2">مشروع جديد</button>';

    document.getElementById("proj-add").addEventListener("click", () => openProjForm(null));
    const b2 = document.getElementById("proj-add-2");
    if (b2) b2.addEventListener("click", () => openProjForm(null));
  }

  function openProjForm(proj) {
    openSheet(proj ? "تعديل المشروع" : "مشروع جديد",
      '<div class="field"><label>اسم المشروع</label>' +
      '<input id="pj-name" maxlength="60" value="' + esc(proj ? proj.name : "") + '" placeholder="مثال: متجر الأنابيب"></div>' +
      '<div class="field"><label>وصف قصير (اختياري)</label>' +
      '<input id="pj-desc" maxlength="200" value="' + esc(proj ? proj.desc : "") + '" placeholder="عن المشروع في سطر"></div>' +
      '<div class="field"><label>تعليمات دائمة</label>' +
      '<textarea id="pj-instr" rows="4" maxlength="2000" placeholder="مثال: التزم الفصحى، واذكر الأسعار بالجنيه، ولا تقترح أدوات مدفوعة">' +
      esc(proj ? proj.instructions : "") + "</textarea></div>" +
      '<button class="btn-wide" id="pj-save">' + (proj ? "حفظ التعديلات" : "إنشاء المشروع") + "</button>");
    const name = document.getElementById("pj-name");
    if (name) { try { name.focus(); } catch (e) {} }
    document.getElementById("pj-save").addEventListener("click", () => {
      const v = name ? name.value.trim() : "";
      if (v.length < 2) { toast("اكتب اسمًا للمشروع"); return; }
      const patch = {
        name: v,
        desc: document.getElementById("pj-desc").value.trim(),
        instructions: document.getElementById("pj-instr").value.trim()
      };
      if (proj) {
        S.updateProj(proj.id, patch);
        closeSheet();
        renderProj(proj.id);
        toast("حُفظت التعديلات");
      } else {
        const created = S.addProj(patch);
        closeSheet();
        if (created) { location.hash = "#/p/" + created.id; toast("أُنشئ المشروع"); }
      }
    });
  }

  function renderProj(id) {
    composer.hidden = true;
    const proj = S.getProj(id);
    if (!proj) {
      topbar.innerHTML = '<a class="round-btn" href="#/projs" aria-label="رجوع">' + ICON.back + "</a>" +
        '<div class="title"><b>المشاريع</b></div><span></span>';
      view.innerHTML = '<p class="empty">هذا المشروع غير موجود.</p>';
      return;
    }
    const chats = projChats(proj);
    const files = projFiles(proj);
    topbar.innerHTML =
      '<a class="round-btn" href="#/projs" aria-label="المشاريع">' + ICON.back + "</a>" +
      '<div class="title"><b>' + esc(proj.name) + "</b><span>" +
      chats.length + " " + arCount(chats.length, "محادثات", "محادثة") + "</span></div>" +
      '<button class="round-btn" id="proj-menu" aria-label="خيارات">⋯</button>';

    view.innerHTML = '<section class="proj-page">' +
      (proj.desc ? '<p class="proj-desc">' + esc(proj.desc) + "</p>" : "") +
      '<div class="proj-block">' +
        '<div class="proj-head"><h3>تعليمات المشروع</h3>' +
        '<button class="proj-mini" id="pj-edit">تعديل</button></div>' +
        (proj.instructions
          ? '<p class="proj-instr">' + esc(proj.instructions) + "</p>"
          : '<p class="proj-instr muted">لا تعليمات بعد. أضف ما يجب أن يلتزم به Aeon في هذا المشروع.</p>') +
      "</div>" +
      '<div class="proj-block">' +
        '<div class="proj-head"><h3>المحادثات</h3>' +
        '<button class="proj-mini" id="pj-newchat">محادثة جديدة</button></div>' +
        (chats.length
          ? chats.map((c) => '<div class="proj-row">' +
              '<a class="pr-open" href="#/c/' + c.id + '">' +
              '<span class="pr-t">' + esc(c.title) + "</span>" +
              '<span class="pr-m">' + esc(fmtTime(c.updatedAt)) + "</span></a>" +
              '<button class="pr-x" data-pr-unchat="' + c.id + '" aria-label="إزالة من المشروع">✕</button></div>').join("")
          : '<p class="proj-instr muted">لا محادثات في المشروع بعد.</p>') +
      "</div>" +
      '<div class="proj-block">' +
        '<div class="proj-head"><h3>الملفات</h3>' +
        '<button class="proj-mini" id="pj-addfile">أضف ملفًا</button></div>' +
        (files.length
          ? files.map((f) => '<div class="proj-row">' +
              '<button class="pr-open pr-art" data-pr-open="' + f.id + '">' +
              '<span class="pr-t">' + esc(f.title) + "</span>" +
              '<span class="pr-m">' + (f.kind === "svg" ? "SVG" : "HTML") + "</span></button>" +
              '<button class="pr-x" data-pr-unfile="' + f.id + '" aria-label="إزالة">✕</button></div>').join("")
          : '<p class="proj-instr muted">لا ملفات بعد. أضف معاينة من معايناتك لتبقى جزءًا من سياق المشروع.</p>') +
      "</div>" +
      "</section>";

    document.getElementById("pj-edit").addEventListener("click", () => openProjForm(proj));
    document.getElementById("pj-newchat").addEventListener("click", () => {
      pendingProjId = proj.id;
      location.hash = "#/new";
      toast("اكتب أول رسالة، وستُفتح داخل المشروع");
    });
    document.getElementById("pj-addfile").addEventListener("click", () => openProjFiles(proj));
    document.getElementById("proj-menu").addEventListener("click", () => {
      openSheet(proj.name,
        '<button class="menu-item" id="pm-edit"><span class="ico">' + ICON.note + "</span>تعديل الاسم والتعليمات</button>" +
        '<button class="menu-item" id="pm-delete" style="color:var(--danger)"><span class="ico">' + ICON.trash + "</span>حذف المشروع</button>");
      document.getElementById("pm-edit").addEventListener("click", () => openProjForm(proj));
      document.getElementById("pm-delete").addEventListener("click", () => {
        if (!confirm("حذف مشروع «" + proj.name + "»؟ المحادثات والملفات تبقى كما هي.")) return;
        S.deleteProj(proj.id);
        closeSheet();
        location.hash = "#/projs";
        toast("حُذف المشروع");
      });
    });

    view.querySelectorAll("[data-pr-unchat]").forEach((b) => {
      b.addEventListener("click", () => {
        S.unlinkChat(b.dataset.prUnchat);
        renderProj(proj.id);
        toast("أُزيلت من المشروع");
      });
    });
    view.querySelectorAll("[data-pr-unfile]").forEach((b) => {
      b.addEventListener("click", () => {
        S.unlinkFile(proj.id, b.dataset.prUnfile);
        renderProj(proj.id);
        toast("أُزيل الملف");
      });
    });
    view.querySelectorAll("[data-pr-open]").forEach((b) => {
      b.addEventListener("click", () => openArtifactFull(b.dataset.prOpen, "p"));
    });
  }

  function openProjFiles(proj) {
    const have = {};
    (proj.files || []).forEach((id) => { have[id] = true; });
    const list = S.artifacts().filter((a) => !have[a.id]).slice(0, 30);
    if (!list.length) {
      openSheet("أضف ملفًا",
        '<p class="proj-instr muted">لا توجد معاينات أخرى. أنشئ معاينة داخل محادثة أولًا، ثم أضفها هنا.</p>');
      return;
    }
    openSheet("أضف ملفًا",
      list.map((a) => '<button class="menu-item" data-pf="' + a.id + '">' +
        '<span class="ico">' + ICON.play + "</span>" + esc(a.title) +
        "<small>" + (a.kind === "svg" ? "SVG" : "HTML") + "</small></button>").join(""));
    sheetBody.querySelectorAll("[data-pf]").forEach((b) => {
      b.addEventListener("click", () => {
        S.linkFile(proj.id, b.dataset.pf);
        closeSheet();
        renderProj(proj.id);
        toast("أُضيف للمشروع");
      });
    });
  }

  /** شيت «أضف المحادثة إلى مشروع» من قائمة المحادثة */
  function openChatProjectPicker(chatId) {
    const chat = S.getChat(chatId);
    if (!chat) return;
    const list = S.projs();
    openSheet("أضف إلى مشروع",
      (chat.projectId ? '<button class="menu-item" id="cp-none"><span class="ico">' + ICON.back + "</span>إخراج من المشروع الحالي</button>" : "") +
      (list.length
        ? list.map((p) => '<button class="menu-item" data-cp="' + p.id + '">' +
            '<span class="ico">' + ICON.folder + "</span>" + esc(p.name) +
            "<small>" + (chat.projectId === p.id ? "مضافة" : "›") + "</small></button>").join("")
        : '<p class="proj-instr muted">لا مشاريع بعد.</p>') +
      '<button class="menu-item" id="cp-new"><span class="ico">' + ICON.plus + "</span>مشروع جديد</button>");

    sheetBody.querySelectorAll("[data-cp]").forEach((b) => {
      b.addEventListener("click", () => {
        S.linkChat(b.dataset.cp, chatId);
        closeSheet();
        toast("أُضيفت للمشروع");
        refreshChat(chatId);
      });
    });
    const none = document.getElementById("cp-none");
    if (none) none.addEventListener("click", () => {
      S.unlinkChat(chatId);
      closeSheet();
      toast("أُخرجت من المشروع");
      refreshChat(chatId);
    });
    document.getElementById("cp-new").addEventListener("click", () => {
      openProjForm(null);
      const save = document.getElementById("pj-save");
      if (save) {
        save.addEventListener("click", () => {
          const last = S.projs()[0];
          if (last && !S.getChat(chatId).projectId) {
            S.linkChat(last.id, chatId);
            toast("أُنشئ المشروع وأُضيفت المحادثة إليه");
            refreshChat(chatId);
          }
        }, { once: true });
      }
    });
  }

  /* ---------------- قسم البرمجة ---------------- */

  const CODE_LANGS = [
    ["auto", "تلقائي"], ["js", "JavaScript"], ["ts", "TypeScript"], ["python", "Python"],
    ["html", "HTML"], ["css", "CSS"], ["php", "PHP"], ["java", "Java"], ["csharp", "C#"],
    ["cpp", "C++"], ["sql", "SQL"], ["bash", "Shell"], ["other", "أخرى"]
  ];
  const CODE_QUICK = ["اشرح هذا الكود", "أصلح الخطأ فيه", "حسّن الكود", "اكتب اختبارات له"];

  const codeDraft = { lang: "auto", code: "", question: "اشرح هذا الكود" };

  function renderCode(initialTab) {
    const tab = initialTab || "new";
    composer.hidden = true;
    const st = S.stats();
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>البرمجة</b><span>' + st.snippets + " " + arCount(st.snippets, "مقتطفات", "مقتطف") + " · " + st.projects + " " + arCount(st.projects, "مشاريع", "مشروع") + "</span></div>" +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    view.innerHTML =
      '<div class="code-tabs">' +
      '<button data-ctab="new" class="' + (tab === "new" ? "on" : "") + '">كود جديد</button>' +
      '<button data-ctab="snippets" class="' + (tab === "snippets" ? "on" : "") + '">مقتطفاتي (' + st.snippets + ")</button>" +
      '<button data-ctab="projects" class="' + (tab === "projects" ? "on" : "") + '">مشاريعي (' + st.projects + ")</button>" +
      "</div><div id=\"code-panel\"></div>";

    document.getElementById("menu-btn").addEventListener("click", openMenu);
    view.querySelectorAll("[data-ctab]").forEach((b) => {
      b.addEventListener("click", () => {
        view.querySelectorAll("[data-ctab]").forEach((x) => x.classList.toggle("on", x === b));
        renderCodePanel(b.dataset.ctab);
      });
    });
    renderCodePanel(tab);
  }

  function renderCodePanel(tab) {
    const panel = document.getElementById("code-panel");
    if (!panel) return;

    if (tab === "new") {
      panel.innerHTML =
        '<div class="field"><label>اللغة</label><select id="code-lang">' +
        CODE_LANGS.map((l) => '<option value="' + l[0] + '"' + (codeDraft.lang === l[0] ? " selected" : "") + ">" + l[1] + "</option>").join("") +
        "</select></div>" +
        '<div class="field"><label>الكود</label>' +
        '<textarea id="code-input" class="code-input" dir="ltr" spellcheck="false" placeholder="ألصق الكود هنا…">' + esc(codeDraft.code) + "</textarea></div>" +
        '<div class="field"><label>ماذا تريد من Aeon؟</label>' +
        '<input id="code-q" value="' + esc(codeDraft.question) + '"></div>' +
        '<div class="code-chips">' + CODE_QUICK.map((q) => '<button type="button" data-q="' + esc(q) + '">' + esc(q) + "</button>").join("") + "</div>" +
        '<button class="btn-wide" id="code-send" style="margin-top:14px">أرسل إلى Aeon</button>' +
        '<button class="btn-check" id="code-save" style="margin-top:10px">احفظ كمقتطف</button>' +
        '<p class="hint" style="margin-top:12px">وضع البرمجة يجاوب مباشرة بلا أدوات: كود كامل داخل صندوق نسخ، وشرح قصير تحته.</p>';

      const ta = document.getElementById("code-input");
      ta.addEventListener("input", () => { codeDraft.code = ta.value; });
      const q = document.getElementById("code-q");
      q.addEventListener("input", () => { codeDraft.question = q.value; });
      document.getElementById("code-lang").addEventListener("change", (e) => { codeDraft.lang = e.target.value; });
      panel.querySelectorAll("[data-q]").forEach((b) => {
        b.addEventListener("click", () => { q.value = b.dataset.q; codeDraft.question = b.dataset.q; });
      });
      document.getElementById("code-send").addEventListener("click", sendCode);
      document.getElementById("code-save").addEventListener("click", () => {
        const code = document.getElementById("code-input").value.trim();
        if (!code) { toast("لا يوجد كود لحفظه"); return; }
        S.addSnippet({ title: code.split("\n")[0].slice(0, 60), lang: codeDraft.lang, code: code });
        toast("حُفظ في مقتطفاتي");
        renderCode();
      });
      return;
    }

    if (tab === "snippets") {
      const list = S.snippets();
      panel.innerHTML = list.length
        ? list.map((sn) =>
            '<div class="snip"><div class="snip-head"><b>' + esc(sn.title) + "</b><small>" +
            esc(sn.lang || "") + " · " + esc(fmtTime(sn.at)) + "</small></div>" +
            '<pre dir="ltr" class="snip-code">' + esc(sn.code.slice(0, 400)) + (sn.code.length > 400 ? "\n…" : "") + "</pre>" +
            '<div class="snip-actions">' +
            '<button data-snip-open="' + sn.id + '">فتح في المحرر</button>' +
            '<button data-snip-copy="' + sn.id + '">نسخ</button>' +
            '<button data-snip-del="' + sn.id + '" class="danger">حذف</button>' +
            "</div></div>").join("")
        : '<p class="empty">لا مقتطفات بعد.<br>احفظ أي كود من تبويب «كود جديد».</p>';

      panel.querySelectorAll("[data-snip-open]").forEach((b) => {
        b.addEventListener("click", () => {
          const sn = S.snippets().find((x) => x.id === b.dataset.snipOpen);
          if (!sn) return;
          codeDraft.code = sn.code;
          codeDraft.lang = sn.lang || "auto";
          view.querySelectorAll("[data-ctab]").forEach((x) => x.classList.toggle("on", x.dataset.ctab === "new"));
          renderCodePanel("new");
        });
      });
      panel.querySelectorAll("[data-snip-copy]").forEach((b) => {
        b.addEventListener("click", () => {
          const sn = S.snippets().find((x) => x.id === b.dataset.snipCopy);
          if (sn) copyText(sn.code);
        });
      });
      panel.querySelectorAll("[data-snip-del]").forEach((b) => {
        b.addEventListener("click", () => {
          S.deleteSnippet(b.dataset.snipDel);
          renderCode("snippets");
          toast("حُذف");
        });
      });
      return;
    }

    // المشاريع
    const projects = S.projects();
    panel.innerHTML =
      '<div class="field"><label>مشروع جديد</label>' +
      '<input id="pr-name" placeholder="اسم المشروع">' +
      '<input id="pr-desc" placeholder="سطر عن المشروع" style="margin-top:8px">' +
      '<input id="pr-link" placeholder="رابط المستودع أو الموقع (اختياري)" dir="ltr" style="margin-top:8px">' +
      '<button class="btn-check" id="pr-add" style="margin-top:10px">أضف المشروع</button></div>' +
      (projects.length
        ? projects.map((p) =>
            '<div class="proj"><div class="proj-head"><b>' + esc(p.name) + "</b>" +
            '<button data-pr-del="' + p.id + '" aria-label="حذف">✕</button></div>' +
            (p.desc ? '<p class="proj-desc">' + esc(p.desc) + "</p>" : "") +
            (p.link ? '<a class="proj-link" href="' + esc(p.link) + '" target="_blank" rel="noopener" dir="ltr">' + esc(p.link) + "</a>" : "") +
            "</div>").join("")
        : '<p class="empty">لا مشاريع بعد.<br>أضف أول مشروع لتجمع فيه ما تبنيه.</p>');

    document.getElementById("pr-add").addEventListener("click", () => {
      const name = document.getElementById("pr-name").value.trim();
      if (name.length < 2) { toast("اكتب اسم المشروع"); return; }
      S.addProject({
        name: name,
        desc: document.getElementById("pr-desc").value.trim(),
        link: document.getElementById("pr-link").value.trim()
      });
      renderCode("projects");
      toast("أُضيف المشروع");
    });
    panel.querySelectorAll("[data-pr-del]").forEach((b) => {
      b.addEventListener("click", () => {
        S.deleteProject(b.dataset.prDel);
        renderCode("projects");
        toast("حُذف");
      });
    });
  }

  function sendCode() {
    const ta = document.getElementById("code-input");
    const code = ta ? ta.value.trim() : "";
    const qEl = document.getElementById("code-q");
    const question = (qEl && qEl.value.trim()) || "اشرح هذا الكود";
    const lang = codeDraft.lang || "auto";
    if (!code) { toast("ألصق الكود أولًا"); return; }
    if (!online) { toast("الإرسال يحتاج اتصالًا بالإنترنت"); return; }

    const chat = S.newChat("برمجة: " + (question.length > 28 ? question.slice(0, 28) + "…" : question));
    location.hash = "#/c/" + chat.id;
    const started = window.MunjizAgent.start(question, {
      chatId: chat.id, mode: "code", code: code, lang: lang, hooks: makeHooks(chat)
    });
    activeRuns.set(started.run.id, started);
    renderChat(chat.id);
  }

  function copyText(text) {
    const t = String(text || "");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(() => toast("نُسخ"), () => fallbackCopy(t));
    } else fallbackCopy(t);
  }
  function fallbackCopy(t) {
    try {
      const ta = document.createElement("textarea");
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      toast("نُسخ");
    } catch (e) { toast("تعذّر النسخ"); }
  }


  /* ---------------- المعاينات الحية (Artifacts) ---------------- */

  // كل معاينة بتتحمّل في iframe معزول. المستند بيتحط من JS مش في HTML
  // عشان ما نضطرش نهرب الكود كله جوه سمة.
  function hydratePreviews(root) {
    if (!root) return;
    root.querySelectorAll("iframe[data-art-frame]").forEach((fr) => {
      if (fr.dataset.ready) return;
      const art = S.getArtifact(fr.dataset.artFrame);
      if (!art) return;
      fr.srcdoc = A.docFor(art.code, art.kind);
      fr.dataset.ready = "1";
    });
  }

  // صور مصغّرة حقيقية في قائمة المعاينات: نفس المستند في إطار صغير بلا سكربتات
  const MAX_THUMBS = 8;
  function hydrateThumbs(root) {
    if (!root) return;
    const frames = Array.prototype.slice.call(root.querySelectorAll("iframe[data-thumb]"));
    frames.forEach((fr, i) => {
      const art = S.getArtifact(fr.dataset.thumb);
      if (i >= MAX_THUMBS || !art) {
        if (fr.parentNode) fr.parentNode.classList.add("no-thumb");
        fr.remove();
        return;
      }
      fr.srcdoc = A.docFor(art.code, art.kind);
    });
  }

  function artifactHTML(run) {
    if (!run || !run.artifact) return "";
    const art = S.getArtifact(run.artifact);
    if (!art) return "";
    return '<div class="art-card" data-art="' + art.id + '">' +
      '<div class="art-head">' +
        '<span class="art-ico">' + ICON.play + "</span>" +
        '<div class="art-title"><b>' + esc(art.title) + "</b><small>معاينة حية · " +
          (art.kind === "svg" ? "SVG" : "HTML") + "</small></div>" +
        '<div class="art-seg">' +
          '<button type="button" class="on" data-art-tab="p">معاينة</button>' +
          '<button type="button" data-art-tab="c">الكود</button>' +
        "</div>" +
      "</div>" +
      '<div class="art-pane" data-pane="p"><iframe class="art-frame" data-art-frame="' + art.id +
        '" sandbox="allow-scripts allow-modals" title="' + esc(art.title) + '" loading="lazy"></iframe></div>' +
      '<div class="art-pane" data-pane="c" hidden><pre class="art-code" dir="ltr"><code>' + esc(art.code) + "</code></pre></div>" +
      (art.truncated ? '<p class="art-warn">قد يكون الكود ناقصًا. جرّب «إعادة التوليد» أو اطلب صفحة أبسط.</p>' : "") +
      '<div class="art-actions">' +
        '<button type="button" data-art-full="' + art.id + '">' + ICON.expand + "ملء الشاشة</button>" +
        '<button type="button" data-art-edit="' + art.id + '">تعديل</button>' +
        '<button type="button" data-art-dl="' + art.id + '">' + ICON.down + "تنزيل</button>" +
        '<button type="button" data-art-save="' + art.id + '"' + (art.saved ? ' class="done"' : "") + ">" +
          (art.saved ? "محفوظة ✓" : ICON.save + "حفظ") + "</button>" +
      "</div>" +
      '<p class="art-note">تعمل في صندوق معزول: لا تصل إلى محادثاتك ولا ذاكرتك ولا مفتاحك.</p>' +
      "</div>";
  }

  function saveArtifact(id) {
    const art = S.getArtifact(id);
    if (!art) return;
    S.updateArtifact(id, { saved: true });
    toast("حُفظت في المعاينات");
    route();
  }

  /* ----- ملء الشاشة ----- */

  let afState = null;   // { id, tab, draft }

  function ensureArtifactFull() {
    let el = document.getElementById("art-full");
    if (el) return el;
    el = document.createElement("div");
    el.id = "art-full";
    el.className = "art-full";
    el.hidden = true;
    el.innerHTML =
      '<header class="art-full-head">' +
        '<button type="button" class="round-btn" id="af-close" aria-label="إغلاق">✕</button>' +
        '<div class="art-full-title" id="af-title"></div>' +
        '<button type="button" class="round-btn" id="af-menu" aria-label="خيارات">⋯</button>' +
      "</header>" +
      '<div class="art-full-bar" id="af-bar"></div>' +
      '<div class="art-full-body" id="af-body"></div>';
    document.body.appendChild(el);
    el.querySelector("#af-close").addEventListener("click", closeArtifactFull);
    el.querySelector("#af-menu").addEventListener("click", openArtifactMenu);
    el.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-af-tab]");
      if (tab) { afState.tab = tab.dataset.afTab; renderArtifactFull(); return; }
      const act = e.target.closest("[data-af-act]");
      if (!act) return;
      const act2 = act.dataset.afAct;
      if (act2 === "reload") { afState.draft = null; afState.tab = "p"; renderArtifactFull(); }
      if (act2 === "dl") { const art = S.getArtifact(afState.id); if (art) A.download(afState.draft != null ? Object.assign({}, art, { code: afState.draft }) : art); }
      if (act2 === "save") saveArtifact(afState.id);
      if (act2 === "apply") {
        const ta = document.getElementById("af-editor");
        if (ta) { afState.draft = ta.value; afState.tab = "p"; renderArtifactFull(); }
      }
      if (act2 === "keep") {
        const ta = document.getElementById("af-editor");
        if (ta && ta.value.trim()) {
          S.updateArtifact(afState.id, { code: ta.value, truncated: false });
          afState.draft = null;
          toast("حُفظ التعديل");
          renderArtifactFull();
        }
      }
      if (act2 === "revert") {
        const art = S.getArtifact(afState.id);
        if (art) { S.updateArtifact(afState.id, { code: art.originalCode || art.code }); }
      }
    });
    return el;
  }

  function openArtifactFull(id, tab) {
    const art = S.getArtifact(id);
    if (!art) { toast("المعاينة غير موجودة"); return; }
    const el = ensureArtifactFull();
    afState = { id: id, tab: tab || "p", draft: null };
    el.hidden = false;
    document.body.style.overflow = "hidden";
    renderArtifactFull();
  }

  function closeArtifactFull() {
    const el = document.getElementById("art-full");
    if (el) el.hidden = true;
    document.body.style.overflow = "";
    afState = null;
    route();
  }

  function renderArtifactFull() {
    const el = ensureArtifactFull();
    const art = S.getArtifact(afState.id);
    if (!art) { closeArtifactFull(); return; }
    el.querySelector("#af-title").innerHTML = "<b>" + esc(art.title) + "</b><span>" +
      (afState.draft != null ? "نسخة معدّلة · " : "") + (art.kind === "svg" ? "SVG" : "HTML") + "</span>";
    el.querySelector("#af-bar").innerHTML =
      '<div class="art-seg art-seg-lg">' +
        '<button type="button" data-af-tab="p" class="' + (afState.tab === "p" ? "on" : "") + '">معاينة</button>' +
        '<button type="button" data-af-tab="c" class="' + (afState.tab === "c" ? "on" : "") + '">الكود</button>' +
        '<button type="button" data-af-tab="e" class="' + (afState.tab === "e" ? "on" : "") + '">تعديل</button>' +
      "</div>" +
      '<div class="art-tools">' +
        '<button type="button" data-af-act="reload" aria-label="إعادة تشغيل">' + ICON.refresh + "</button>" +
        '<button type="button" data-af-act="dl" aria-label="تنزيل">' + ICON.down + "</button>" +
        '<button type="button" data-af-act="save" aria-label="حفظ">' + ICON.save + "</button>" +
      "</div>";

    const body = el.querySelector("#af-body");
    const code = afState.draft != null ? afState.draft : art.code;
    if (afState.tab === "p") {
      body.innerHTML = '<iframe class="art-full-frame" sandbox="allow-scripts allow-modals" title="' + esc(art.title) + '"></iframe>';
      const fr = body.querySelector("iframe");
      fr.srcdoc = A.docFor(code, art.kind);
    } else if (afState.tab === "c") {
      body.innerHTML = '<pre class="art-code art-code-full" dir="ltr"><code>' + esc(code) + "</code></pre>";
    } else {
      body.innerHTML = '<textarea id="af-editor" class="art-editor" dir="ltr" spellcheck="false">' + esc(code) + "</textarea>" +
        '<div class="art-edit-actions">' +
          '<button type="button" class="btn-wide" data-af-act="apply">شغّل التعديل</button>' +
          '<button type="button" class="btn-check" data-af-act="keep">احفظ التعديل</button>' +
        "</div>";
    }
  }

  function openArtifactMenu() {
    const art = S.getArtifact(afState && afState.id);
    if (!art) return;
    openSheet("المعاينة",
      '<button class="menu-item" id="af-save"><span class="ico">' + ICON.save + "</span>" +
        (art.saved ? "محفوظة في المعاينات" : "احفظها في المعاينات") + "</button>" +
      '<button class="menu-item" id="af-dl"><span class="ico">' + ICON.down + "</span>تنزيل الملف</button>" +
      '<button class="menu-item" id="af-copy"><span class="ico">' + ICON.note + "</span>نسخ الكود</button>" +
      '<button class="menu-item" id="af-open-chat"><span class="ico">' + ICON.chat + "</span>اذهب إلى المحادثة</button>" +
      '<button class="menu-item" id="af-del" style="color:var(--danger)"><span class="ico">' + ICON.trash + "</span>حذف المعاينة</button>");
    const close = () => { closeSheet(); };
    document.getElementById("af-save").addEventListener("click", () => { saveArtifact(art.id); close(); renderArtifactFull(); });
    document.getElementById("af-dl").addEventListener("click", () => { A.download(art); close(); });
    document.getElementById("af-copy").addEventListener("click", () => { copyText(art.code); close(); });
    document.getElementById("af-open-chat").addEventListener("click", () => {
      close();
      const chatId = art.chatId;
      closeArtifactFull();
      if (chatId) location.hash = "#/c/" + chatId;
    });
    document.getElementById("af-del").addEventListener("click", () => {
      if (!confirm("حذف هذه المعاينة؟")) return;
      S.deleteArtifact(art.id);
      close();
      closeArtifactFull();
      toast("حُذفت");
    });
  }

  /* ----- شاشة المعاينات ----- */

  function renderArtifacts() {
    composer.hidden = true;
    const list = S.artifacts();
    const saved = list.filter((a) => a.saved);
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>المعاينات</b><span>' + list.length + " معاينة · " + saved.length + " محفوظة</span></div>" +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    view.innerHTML = list.length
      ? '<div class="art-grid">' + list.map((a) =>
          '<div class="art-row" data-art-open="' + a.id + '">' +
            '<div class="art-thumb ' + (a.kind === "svg" ? "svg" : "html") + '"><iframe data-thumb="' + a.id + '" tabindex="-1" aria-hidden="true" sandbox="" loading="lazy"></iframe><span class="art-thumb-play">' + ICON.play + "</span></div>" +
            '<div class="art-row-txt"><b>' + esc(a.title) + "</b><small>" +
              (a.saved ? "محفوظة · " : "") + (a.kind === "svg" ? "SVG" : "HTML") + " · " + esc(fmtTime(a.at)) + "</small></div>" +
            '<button type="button" class="art-row-btn" data-art-dl="' + a.id + '" aria-label="تنزيل">' + ICON.down + "</button>" +
            '<button type="button" class="art-row-btn danger" data-art-del="' + a.id + '" aria-label="حذف">' + ICON.trash + "</button>" +
          "</div>").join("") + "</div>"
      : '<p class="empty">لا معاينات بعد.<br>اطلب من Aeon تطبيقًا أو صفحة، وستظهر هنا تعمل مباشرة.</p>';

    document.getElementById("menu-btn").addEventListener("click", openMenu);
    hydratePreviews(view);
    hydrateThumbs(view);
  }


  /* ---------------- الحساب والمزامنة ---------------- */

  function currentAccount() {
    const acc = S.account();
    return acc.list.filter((a) => a.uid === acc.current)[0] || null;
  }

  /** المؤسس: الدور بييجي من السحابة (إيميل المؤسس)، مش من إعداد محلي */
  function isFounder() {
    const me = currentAccount();
    return !!(me && me.role === "founder");
  }

  function accountLabel() {
    const acc = S.account();
    const me = acc.list.filter((a) => a.uid === acc.current)[0];
    return me ? (me.name || me.email || "حسابي") : "تسجيل الدخول";
  }

  function syncLabel() {
    const st = C ? C.status() : { status: "local" };
    if (!S.account().current) return "بدون حساب";
    if (st.status === "synced") return "متزامن";
    if (st.status === "syncing") return "جارٍ الحفظ…";
    if (st.status === "connecting") return "يتصل…";
    if (st.status === "error") return "تعذّرت المزامنة";
    return "على الجهاز";
  }

  const AUTH_ERRORS = {
    "auth/invalid-email": "صيغة البريد الإلكتروني غير صحيحة.",
    "auth/missing-password": "اكتب كلمة المرور.",
    "auth/weak-password": "كلمة المرور ضعيفة: ستة أحرف على الأقل.",
    "auth/email-already-in-use": "هذا البريد مسجَّل بالفعل — سجّل الدخول بدل إنشاء حساب.",
    "auth/wrong-password": "كلمة المرور غير صحيحة.",
    "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/invalid-login-credentials": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/user-not-found": "لا يوجد حساب بهذا البريد.",
    "auth/too-many-requests": "محاولات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مجددًا.",
    "auth/network-request-failed": "لا يوجد اتصال بالإنترنت.",
    "auth/missing-email": "اكتب البريد الإلكتروني أولًا.",
    "auth/operation-not-allowed": "تسجيل الدخول بالبريد غير مفعّل في المشروع."
  };

  function authErrorText(e) {
    const code = String((e && e.code) || "");
    if (AUTH_ERRORS[code]) return AUTH_ERRORS[code];
    if (/popup-closed|cancelled-popup/i.test(code) || String(e && e.message) === "cancelled") {
      return "أُلغي تسجيل الدخول بجوجل.";
    }
    if (/popup|operation-not-supported|disallowed|web-storage/i.test(code)) {
      return "منع المتصفح نافذة جوجل. حاول تسجيل الدخول بالبريد.";
    }
    if (/unauthorized-domain/i.test(code)) return "النطاق غير مصرّح به في Firebase.";
    if (/network/i.test(code)) return "لا يوجد اتصال بالإنترنت.";
    return "تعذّر إتمام العملية" + (code ? " (" + code.replace("auth/", "") + ")" : "") + ".";
  }

  const accMode = { mode: "in", busy: false, error: "", notice: "", name: "", email: "" };

  /* ---------------- بوابة الدخول ----------------
     التطبيق لا يعمل بدون حساب: لا محادثات ولا إعدادات ولا لوحة مؤسس
     قبل تسجيل الدخول. أول دخول بينقل بيانات الجهاز للحساب. */

  const GOOGLE_BTN = '<button class="btn-google" id="acc-in">' + '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.8 6.1C12.2 13.2 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-2.8-.4-4.1H24v8.5h12.5c-.3 2.1-1.6 5.2-4.6 7.3l7.6 5.9c4.5-4.2 6.6-10.3 6.6-17.6z"/><path fill="#FBBC05" d="M10.3 28.7A14.6 14.6 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.5 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.6l-7.6-5.9c-2 1.4-4.7 2.4-7.6 2.4-6.4 0-11.8-3.7-13.7-9.8l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/></svg>' + "الدخول بحساب جوجل</button>";

  function authFormHTML(isIn, googleOk) {
    return '<div class="acc-hero">' + ICON.cloud + "</div>" +
      '<h3 class="acc-h">' + (isIn ? "سجّل الدخول إلى حسابك" : "أنشئ حسابًا") + "</h3>" +
      '<p class="acc-p">محادثاتك وذاكرتك ومشاريعك محفوظة في حسابك، وتجدها على أي جهاز تسجّل الدخول منه.</p>' +
      '<div class="acc-seg">' +
        '<button type="button" data-acc-mode="in" class="' + (isIn ? "on" : "") + '">تسجيل الدخول</button>' +
        '<button type="button" data-acc-mode="up" class="' + (!isIn ? "on" : "") + '">حساب جديد</button>' +
      "</div>" +
      (isIn ? "" : '<div class="field"><label>الاسم</label><input id="acc-name" autocomplete="name" placeholder="اسمك" value="' + esc(accMode.name) + '"></div>') +
      '<div class="field"><label>البريد الإلكتروني</label><input id="acc-email" type="email" dir="ltr" autocomplete="email" placeholder="name@example.com" value="' + esc(accMode.email) + '"></div>' +
       '<div class="field"><label>كلمة المرور</label><input id="acc-pass" type="password" dir="ltr" autocomplete="' + (isIn ? "current-password" : "new-password") + '" placeholder="' + (isIn ? "كلمة المرور" : "ستة أحرف على الأقل") + '"></div>' +
      (accMode.error ? '<p class="acc-err">' + esc(accMode.error) + "</p>" : "") +
      (accMode.notice ? '<p class="acc-ok">' + esc(accMode.notice) + "</p>" : "") +
      '<button class="btn-wide" id="acc-submit">' + (isIn ? "تسجيل الدخول" : "إنشاء الحساب") + "</button>" +
      (isIn ? '<button class="btn-ghost acc-forgot" id="acc-forgot">نسيت كلمة المرور؟</button>' : "") +
      (googleOk ? '<div class="acc-or"><span>أو</span></div>' + GOOGLE_BTN : "");
  }

  function bindAuthForm() {
    view.querySelectorAll("[data-acc-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        accMode.mode = b.dataset.accMode;
        accMode.error = "";
        accMode.notice = "";
        renderAuthScreen();
      });
    });

    const submit = document.getElementById("acc-submit");
    if (submit) submit.addEventListener("click", doEmailAuth);

    const nameIn = document.getElementById("acc-name");
    if (nameIn) nameIn.addEventListener("input", () => { accMode.name = nameIn.value; });
    const mailIn = document.getElementById("acc-email");
    if (mailIn) mailIn.addEventListener("input", () => { accMode.email = mailIn.value; });

    const pass = document.getElementById("acc-pass");
    if (pass) pass.addEventListener("keydown", (e) => { if (e.key === "Enter") doEmailAuth(); });
    const mail = document.getElementById("acc-email");
    if (mail) mail.addEventListener("keydown", (e) => { if (e.key === "Enter") doEmailAuth(); });

    const forgot = document.getElementById("acc-forgot");
    if (forgot) forgot.addEventListener("click", doForgotPassword);

    const inBtn = document.getElementById("acc-in");
    if (inBtn) inBtn.addEventListener("click", doSignIn);
  }

  function renderAuthScreen() {
    if (authState === "in") renderAccount();
    else renderGate();
  }

  /** شاشة الدخول الإجبارية: مفيش قائمة ولا رجوع ولا أي محتوى */
  function renderGate() {
    closeSheet(true);
    composer.hidden = true;
    const ab = document.getElementById("attach-bar");
    if (ab) ab.hidden = true;
    topbar.innerHTML = "";

    if (authState === "pending") {
      view.innerHTML =
        '<section class="gate">' +
          '<div class="gate-brand">' + ICON.cloud + "</div>" +
          '<h1 class="gate-name">إيون Aeon</h1>' +
          '<p class="gate-sub">جارٍ الفتح…</p>' +
        "</section>";
      // شبكة أمان: لو الجلسة اتحلّت والشاشة ما اتبلّغتش، نطابق الحالة بنفسنا
      // بدل ما التطبيق يفضل على «جارٍ الفتح…» للأبد.
      if (!renderGate._poll) {
        renderGate._poll = setInterval(() => {
          if (authState !== "pending") { clearInterval(renderGate._poll); renderGate._poll = 0; return; }
          if (C && C.authResolved && C.authResolved()) {
            clearInterval(renderGate._poll); renderGate._poll = 0;
            authState = (C.uid && C.uid()) ? "in" : "out";
            try { route(); } catch (e) {}
          }
        }, 800);
      }
      return;
    }

    // رابط ضيف في العنوان؟ ما نمسحوش: الجلسة بتتفتح منه
    if (!/^#\/g\//.test(location.hash || "")) {
      try { if (location.hash !== "#/account") history.replaceState(null, "", "#/account"); } catch (e) {}
    }

    const off = authState === "offline";
    view.innerHTML =
      '<section class="gate">' +
        '<div class="gate-brand">' + ICON.cloud + "</div>" +
        '<h1 class="gate-name">إيون Aeon</h1>' +
        '<p class="gate-sub">' + (off
          ? "تحتاج إلى اتصال بالإنترنت لتسجيل الدخول."
          : "مساعد عربي بالفصحى: محادثة وذاكرة ومشاريع ومهارات وصوت، وتنفيذ مهام بأدوات حقيقية.") + "</p>" +
        '<div class="acc-card">' + authFormHTML(accMode.mode === "in", C && !C.isWebView()) + "</div>" +
        (off ? '<button class="btn-wide" id="gate-retry">أعد المحاولة</button>' : "") +
        '<p class="gate-foot">محادثاتك المحفوظة على الجهاز تنتقل إلى حسابك فور تسجيل الدخول. ' +
        '<a href="privacy.html">سياسة الخصوصية</a></p>' +
      "</section>";

    bindAuthForm();

    const retry = document.getElementById("gate-retry");
    if (retry) retry.addEventListener("click", () => {
      authState = "pending";
      renderGate();
      if (C) C.ready().then(() => {}).catch(() => { authState = "offline"; renderGate(); });
    });
  }

  /* ---------------- الإعدادات ----------------
     كل مفتاح هنا بيغيّر سلوك فعلي، والاختيار بيتحفظ في حساب المستخدم
     (Firestore) زي باقي الإعدادات، فبيفضل بعد إعادة التثبيت. */
  function settingsRows() {
    const st = S.settings();
    return [
      { key: "voiceReply", on: st.voiceReply !== false, t: "أجوبة صوتية", d: "إيون يقرأ ردوده بصوته، والضغط على الزر يوقف القراءة." },
      { key: "background", on: st.background !== false, t: "العمل في الخلفية", d: "تستمر المهمة إذا خرجت من التطبيق، وتجد الجواب عند عودتك." },
      { key: "notify", on: st.notify !== false, t: "إشعارات", d: "إشعار على الجهاز عند اكتمال المهمة وأنت خارج التطبيق." }
    ];
  }

  function settingsHTML() {
    return settingsRows().map((r) =>
      '<div class="set-row"><div><b>' + esc(r.t) + "</b><small>" + esc(r.d) + "</small></div>" +
      '<button class="sw' + (r.on ? " on" : "") + '" data-set="' + r.key + '" role="switch" aria-checked="' + (r.on ? "true" : "false") + '" aria-label="' + esc(r.t) + '"><i></i></button></div>'
    ).join("");
  }

  async function openSettings() {
    openSheet("الإعدادات", settingsHTML() +
      '<p class="hint" style="margin-top:14px">تُحفظ هذه الاختيارات في حسابك، فتبقى كما هي على أي جهاز.</p>');
    const body = document.getElementById("sheet-body") || document;
    body.querySelectorAll("[data-set]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const key = btn.dataset.set;
        const next = !btn.classList.contains("on");
        if (key === "notify" && next) {
          try {
            const p = await window.AeonBG.ask();
            if (p !== "granted") { toast("الإشعارات مغلقة من إعدادات الجهاز"); return; }
          } catch (e) { toast("تعذّر طلب الإذن"); return; }
        }
        if (key === "background" && window.AeonBg) window.AeonBG.setEnabled(next);
        if (key === "voiceReply") { setVoiceOn(next); }
        else S.setSettings({ [key]: next });
        btn.classList.toggle("on", next);
        btn.setAttribute("aria-checked", next ? "true" : "false");
        toast(next ? "تم التفعيل" : "تم الإيقاف");
      });
    });
  }

  function renderAccount() {
    if (authState !== "in") { renderGate(); return; }
    composer.hidden = true;
    const acc = S.account();
    const me = acc.list.filter((a) => a.uid === acc.current)[0];
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>الحساب</b><span>' + esc(me ? "متصل" : "بدون حساب") + "</span></div>" +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    const others = acc.list.filter((a) => a.uid !== acc.current);
    let body;

    // جلسة ضيف: شاشة حساب مبسّطة + نموذج إنشاء حساب يحتفظ بالمحادثة
    if (window.AeonGuest && window.AeonGuest.isGuest()) {
      const g = window.AeonGuest.info();
      accMode.mode = "up";
      view.innerHTML =
        '<section class="gate">' +
          '<div class="gate-brand">' + ICON.spark + "</div>" +
          '<h1 class="gate-name">جلسة ضيف</h1>' +
          '<p class="gate-sub">' + (g.expired
            ? "انتهت جلسة الضيف. أنشئ حسابًا وتنتقل محادثاتك إليه كما هي."
            : "أنت تستخدم Aeon بلا حساب. لك " + g.cap + " رسالة في اليوم، والجلسة " + g.hours + " ساعة.") + "</p>" +
          '<div class="acc-card">' +
            '<div class="acc-sync"><span class="dot ' + (g.expired ? "" : "ok") + '"></span>' +
              (g.expired ? "انتهت الجلسة" : "متبقٍ اليوم " + g.left + " من " + g.cap) + "</div>" +
          "</div>" +
          '<div class="acc-card" style="margin-top:12px">' + authFormHTML(false, C && !C.isWebView()) + "</div>" +
          '<p class="gate-foot">كل ما كتبته في جلسة الضيف ينتقل إلى حسابك الجديد، ويُحفظ على أي جهاز تدخل منه.</p>' +
        "</section>";
      bindAuthForm();
      return;
    }

    if (me) {
      body = '<div class="acc-card">' +
        '<div class="acc-me">' +
          (me.picture ? '<img class="acc-avatar" src="' + esc(me.picture) + '" alt="">' : '<div class="acc-avatar ph">' + ICON.user + "</div>") +
          '<div class="acc-id"><b>' + esc(me.name) +
            (me.role === "founder" ? '<span class="founder-chip">مؤسس</span>' : "") +
            "</b><small>" + esc(me.email) + "</small></div>" +
        "</div>" +
        '<div class="acc-sync"><span class="dot ' + (syncLabel() === "متزامن" ? "ok" : "") + '"></span>' + esc(syncLabel()) + "</div>" +
        '<button class="btn-wide" id="acc-sync">مزامنة الآن</button>' +
        (me.role === "founder"
          ? '<button class="btn-check" id="acc-admin" style="margin-top:10px">لوحة المؤسس</button>' +
            '<button class="btn-check" id="acc-guest-link" style="margin-top:10px">رابط ضيف (مرة واحدة)</button>'
          : "") +
        '<button class="btn-check" id="acc-settings" style="margin-top:10px">الإعدادات</button>' +
        '<button class="btn-check" id="acc-out" style="margin-top:10px">تسجيل الخروج</button>' +
      "</div>";
    } else {
      // احتياطي: الشاشة دي مش بتظهر بعد بوابة الدخول
      body = '<div class="acc-card">' + authFormHTML(accMode.mode === "in", C && !C.isWebView()) + "</div>";
    }

    view.innerHTML = body +
      '<p class="acc-note">' + ICON.cloud +
        "<span>محادثاتك محفوظة في حسابك على جوجل (Firestore) وتتزامن بين أجهزتك. وتبقى نسخة محلية على الجهاز فيعمل إيون بلا إنترنت، " +
        "و«نسخة احتياطية» في القائمة تنزّل كل شيء في ملف. مفتاح النموذج لا يُرفع إلى السحابة — يبقى على هذا الجهاز وحده.</span></p>" +
      (others.length
        ? '<div class="acc-others"><h4>حسابات دخلت من هذا الجهاز</h4>' +
          others.map((a) => '<div class="acc-row">' +
            (a.picture ? '<img src="' + esc(a.picture) + '" alt="">' : "") +
            "<span>" + esc(a.name) + "<small>" + esc(a.email) + "</small></span></div>").join("") +
          '<p class="hint">للدخول بحساب آخر، سجّل الخروج ثم سجّل الدخول بالبريد أو بجوجل.</p></div>'
        : "") +
      '<p class="hint" style="margin-top:18px">الخروج لا يمسح شيئًا: بياناتك تبقى في حسابك وفي نسخة الجهاز.</p>';

    document.getElementById("menu-btn").addEventListener("click", openMenu);

    bindAuthForm();

    const adminBtn = document.getElementById("acc-admin");
    if (adminBtn) adminBtn.addEventListener("click", () => { location.hash = "#/admin"; });

    const guestBtn = document.getElementById("acc-guest-link");
    if (guestBtn) guestBtn.addEventListener("click", () => { if (window.AeonGuest) window.AeonGuest.mintSheet(); });

    const setBtn = document.getElementById("acc-settings");
    if (setBtn) setBtn.addEventListener("click", openSettings);

    const outBtn = document.getElementById("acc-out");
    if (outBtn) outBtn.addEventListener("click", async () => {
      // تأكيد بخطوتين داخل الزر نفسه: نافذة confirm قد تُحجب صامتًا في بعض البيئات
      if (!outBtn.dataset.armed) {
        outBtn.dataset.armed = "1";
        outBtn.textContent = "اضغط مجددًا لتأكيد الخروج — بياناتك تبقى محفوظة";
        setTimeout(() => {
          if (outBtn.isConnected) { delete outBtn.dataset.armed; outBtn.textContent = "تسجيل الخروج"; }
        }, 10000);
        return;
      }
      outBtn.disabled = true;
      outBtn.textContent = "جارٍ تسجيل الخروج…";
      try {
        await C.signOut();
        try { localStorage.removeItem("munjiz.guest.v1"); localStorage.removeItem("munjiz.guest.uid"); } catch (e) {}
        authState = "out";
        accMode.error = "";
        toast("سجّلت الخروج من الحساب");
        try { history.replaceState(null, "", "#/account"); } catch (e) {}
        route();
      } catch (e) {
        outBtn.disabled = false;
        delete outBtn.dataset.armed;
        outBtn.textContent = "تسجيل الخروج";
        toast("تعذّر تسجيل الخروج. حاول مجددًا.");
      }
    });

    const syncBtn = document.getElementById("acc-sync");
    if (syncBtn) syncBtn.addEventListener("click", async () => {
      syncBtn.disabled = true;
      try { S.syncAll(); await C.pushNow(); toast("تمت المزامنة"); }
      catch (e) { toast("تعذّرت المزامنة الآن"); }
      syncBtn.disabled = false;
      renderAccount();
    });

  }

  async function doEmailAuth() {
    if (!C || accMode.busy) return;
    const emailEl = document.getElementById("acc-email");
    const passEl = document.getElementById("acc-pass");
    const nameEl = document.getElementById("acc-name");
    const email = emailEl ? emailEl.value.trim() : "";
    const pass = passEl ? passEl.value : "";
    const name = nameEl ? nameEl.value.trim() : "";
    const btn = document.getElementById("acc-submit");

    // نحتفظ بالاسم والإيميل: الشاشة بتتعاد رسمها عند أي خطأ،
    // وكان المستخدم يضطر يكتبهم من الأول.
    accMode.name = name;
    accMode.email = email;

    if (!email) { accMode.error = "اكتب البريد الإلكتروني."; renderAccount(); return; }
    if (pass.length < 6) { accMode.error = "كلمة المرور ستة أحرف على الأقل."; renderAccount(); return; }

    accMode.busy = true;
    accMode.error = "";
    if (btn) { btn.disabled = true; btn.textContent = accMode.mode === "in" ? "جارٍ الدخول…" : "جارٍ الإنشاء…"; }
    try {
      const p = accMode.mode === "in"
        ? await C.emailSignIn(email, pass)
        : await C.emailSignUp(email, pass, name);
      accMode.busy = false;
      accMode.error = "";
      accMode.notice = "";
      toast("أهلًا بك " + ((p && (p.name || p.email)) || ""));
      authState = "in";
      location.hash = "#/new";
      route();
    } catch (e) {
      accMode.busy = false;
      accMode.error = authErrorText(e);
      renderAccount();
      const em = document.getElementById("acc-email");
      if (em) em.value = email;
    }
  }

  async function doForgotPassword() {
    const emailEl = document.getElementById("acc-email");
    const email = emailEl ? emailEl.value.trim() : "";
    if (!email) { accMode.error = "اكتب البريد الإلكتروني أولًا، ثم اضغط «نسيت كلمة المرور»."; renderAccount(); return; }
    try {
      await C.resetPassword(email);
      accMode.error = "";
      accMode.notice = "أرسلنا إلى بريدك رسالة تحتوي رابط تعيين كلمة مرور جديدة. راجع صندوق الوارد (أو مجلد الرسائل المزعجة).";
      renderAccount();
    } catch (e) {
      accMode.error = authErrorText(e);
      accMode.notice = "";
      renderAccount();
    }
  }

  async function doSignIn() {
    if (!C) { toast("المزامنة غير متاحة"); return; }
    const btn = document.getElementById("acc-in");
    const btnHTML = btn ? btn.innerHTML : "";
    if (btn) { btn.disabled = true; btn.textContent = "جارٍ الدخول…"; }
    let redirecting = false;
    try {
      const p = await C.signIn();
      if (!p) { redirecting = true; return; }   // تحويل كامل: الصفحة تغادر
      toast("أهلًا بك " + (p.name || ""));
      authState = "in";
      location.hash = "#/new";
      route();
    } catch (e) {
      // إغلاق نافذة جوجل أو إلغاؤها: رسالة فصحى وزر يعمل من جديد
      accMode.error = authErrorText(e);
      renderAccount();
    } finally {
      if (!redirecting && btn && btn.isConnected) {
        btn.disabled = false;
        btn.innerHTML = btnHTML;
      }
    }
  }


  /* ---------------- المؤسس ---------------- */

  const FB_KIND = { suggestion: "اقتراح", complaint: "شكوى" };

  function timeAgo(ts) {
    if (!ts) return "—";
    const diff = Date.now() - Number(ts);
    if (diff < 0) return "الآن";
    const m = Math.floor(diff / 60000);
    if (m < 1) return "الآن";
    if (m < 60) return "قبل " + m + " دقيقة";
    const h = Math.floor(m / 60);
    if (h < 24) return "قبل " + h + " ساعة";
    const d = Math.floor(h / 24);
    if (d < 30) return "قبل " + d + " يوم";
    try { return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short" }).format(new Date(Number(ts))); }
    catch (e) { return "—"; }
  }

  function openFeedback() {
    if (!S.account().current) {
      toast("سجّل الدخول أولًا ليصل الاقتراح");
      location.hash = "#/account";
      return;
    }
    openSheet("اقتراح أو شكوى",
      '<div class="seg" id="fb-kind">' +
        '<button type="button" data-fb="suggestion" class="on">اقتراح</button>' +
        '<button type="button" data-fb="complaint">شكوى</button>' +
      "</div>" +
      '<div class="field" style="margin-top:16px"><label>التفاصيل</label>' +
        '<textarea id="fb-text" rows="4" placeholder="اكتب ما في ذهنك — اقتراح لميزة، أو أمر يضايقك"></textarea></div>' +
      '<button class="btn-wide" id="fb-send">إرسال</button>' +
      '<p class="hint" style="margin-top:14px;line-height:1.8">تصل الرسالة إلى المؤسس فقط، ومعها اسمك وبريدك ليتمكن من الرد عليك.</p>');

    let kind = "suggestion";
    document.querySelectorAll("#fb-kind [data-fb]").forEach((b) => {
      b.addEventListener("click", () => {
        kind = b.dataset.fb;
        document.querySelectorAll("#fb-kind [data-fb]").forEach((x) => x.classList.toggle("on", x === b));
      });
    });
    document.getElementById("fb-send").addEventListener("click", async () => {
      const ta = document.getElementById("fb-text");
      const text = (ta && ta.value || "").trim();
      const btn = document.getElementById("fb-send");
      if (text.length < 3) { toast("اكتب التفاصيل أولًا"); return; }
      btn.disabled = true;
      btn.textContent = "جارٍ الإرسال…";
      try {
        await C.sendFeedback(kind, text);
        closeSheet();
        toast("وصلت — شكرًا لك");
      } catch (e) {
        btn.disabled = false;
        btn.textContent = "إرسال";
        toast("تعذّر الإرسال، أعد المحاولة");
      }
    });
  }

  function admCard(n, label) {
    return '<div class="adm-card"><b>' + (Number(n) || 0) + "</b><span>" + label + "</span></div>";
  }

  function adminHTML(d) {
    const users = (d && d.users) || [];
    const feedback = (d && d.feedback) || [];
    const totalMessages = users.reduce((n, u) => n + (Number(u.messages) || 0), 0);
    const totalChats = users.reduce((n, u) => n + (Number(u.chats) || 0), 0);
    const unread = feedback.filter((f) => !f.read).length;
    const dayAgo = Date.now() - 86400000;
    const active = users.filter((u) => Number(u.updatedAt) >= dayAgo).length;
    const sorted = users.slice().sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));

    return '<div class="adm-grid">' +
        admCard(users.length, "مستخدمين") +
        admCard(totalMessages, "رسائل") +
        admCard(totalChats, "محادثات") +
        admCard(active, "نشِط آخر ٢٤ ساعة") +
      "</div>" +
      '<h3 class="adm-h">المستخدمون</h3>' +
      (sorted.length
        ? '<div class="adm-list">' + sorted.map((u) =>
            '<div class="adm-row">' +
              '<div class="adm-who"><b>' + esc(u.name || u.email || "بدون اسم") +
                (u.role === "founder" ? '<span class="founder-chip">مؤسس</span>' : "") + "</b>" +
                '<small dir="ltr">' + esc(u.email || "") + "</small></div>" +
              '<div class="adm-nums"><b>' + (Number(u.messages) || 0) + "</b><small>رسالة</small></div>" +
              '<div class="adm-nums"><b>' + (Number(u.chats) || 0) + "</b><small>محادثة</small></div>" +
              '<div class="adm-when">' + esc(timeAgo(u.updatedAt)) + "</div>" +
            "</div>").join("") + "</div>"
        : '<div class="adm-empty">لا يوجد مستخدمون غيرك بعد. سيظهر هنا أول مستخدم يدخل بحساب.</div>') +
      '<h3 class="adm-h">الاقتراحات والشكاوى' +
        (unread ? '<span class="adm-badge">' + unread + " جديد</span>" : "") + "</h3>" +
      (feedback.length
        ? '<div class="adm-list">' + feedback.map((f) =>
            '<div class="adm-fb' + (f.read ? " read" : "") + '">' +
              '<div class="adm-fb-top">' +
                '<span class="adm-kind ' + (f.kind === "complaint" ? "bad" : "") + '">' + esc(FB_KIND[f.kind] || "اقتراح") + "</span>" +
                "<b>" + esc(f.name || f.email || "مستخدم") + "</b>" +
                "<small>" + esc(timeAgo(f.at)) + "</small>" +
              "</div>" +
              '<p class="adm-fb-text">' + esc(f.text || "") + "</p>" +
              '<button class="btn-check" data-fb-read="' + esc(f.id) + '" data-fb-to="' + (f.read ? "unread" : "read") + '">' +
                (f.read ? "رجّعها غير مقروءة" : "علّمها مقروءة") + "</button>" +
            "</div>").join("") + "</div>"
        : '<div class="adm-empty">لا توجد اقتراحات أو شكاوى بعد.</div>') +
      '<p class="hint" style="margin:22px 16px 40px;text-align:center;line-height:1.8">' +
        "تأتي هذه الأرقام من كل جهاز يكتب عدّاداته في السحابة مع المزامنة. ومحتوى محادثات المستخدمين لا يُقرأ هنا — عدّادات فقط." +
      "</p>";
  }

  function renderAdmin() {
    composer.hidden = true;
    const me = currentAccount();
    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>لوحة المؤسس</b><span>' + esc(me ? me.email : "") + "</span></div>" +
      '<button class="round-btn" id="adm-refresh" aria-label="تحديث">' + ICON.refresh + "</button>";

    if (!isFounder()) {
      view.innerHTML = '<section class="home"><p class="ask">هذه الصفحة للمؤسس</p>' +
        '<p class="hi" style="margin-top:10px;font-size:15px;line-height:1.9">سجّل الدخول بحساب المؤسس لعرض إحصائيات التطبيق والاقتراحات.</p></section>';
      return;
    }

    view.innerHTML = '<div id="adm-body"><p class="hint" style="text-align:center;margin-top:44px">جارٍ التحميل…</p></div>';
    const body = document.getElementById("adm-body");

    async function load() {
      const btn = document.getElementById("adm-refresh");
      if (btn) btn.disabled = true;
      body.innerHTML = '<p class="hint" style="text-align:center;margin-top:44px">جارٍ التحميل…</p>';
      let d;
      try { d = await C.adminOverview(); }
      catch (e) {
        if (btn) btn.disabled = false;
        body.innerHTML = '<div class="adm-empty" style="margin-top:24px">تعذّر تحميل البيانات (' +
          esc(String((e && e.code) || "error")) + ").<br>إذا كانت هذه أول مرة، فانشر قواعد Firestore الجديدة ثم اضغط «تحديث».</div>";
        return;
      }
      if (btn) btn.disabled = false;
      body.innerHTML = adminHTML(d);
      body.querySelectorAll("[data-fb-read]").forEach((b) => {
        b.addEventListener("click", async () => {
          b.disabled = true;
          try { await C.markFeedbackRead(b.dataset.fbRead, b.dataset.fbTo !== "unread"); load(); }
          catch (e) { b.disabled = false; toast("تعذّر التحديث"); }
        });
      });
    }

    const r = document.getElementById("adm-refresh");
    if (r) r.addEventListener("click", load);
    load();
  }

  /* ---------------- الذاكرة ---------------- */

  function openMemory() {
    const mem = S.memory();
    openSheet("ذاكرة إيون",
      '<p class="hint" style="margin:0 0 12px">' +
      "حقائق ثابتة عنك يستخدمها إيون عند الحاجة فقط، ولا يسردها في ردوده. يحفظها تلقائيًا، ويمكنك الإضافة أو الحذف." +
      "</p>" +
      '<div class="field" style="margin-bottom:12px"><input id="mem-new" placeholder="أضف ما تريد أن يتذكره (مثال: أحبّ الفصحى)" style="width:100%"></div>' +
      '<button class="btn-check" id="mem-add" style="margin-bottom:16px">أضف إلى الذاكرة</button>' +
      (mem.length
        ? mem.map((m) =>
            '<div class="mem-item"><span>' + esc(m.text) + "</span>" +
            '<button data-mem="' + m.id + '" aria-label="حذف">✕</button></div>').join("") +
          '<button class="menu-item" id="mem-clear" style="color:var(--danger);margin-top:8px">امسح الذاكرة كلها</button>'
        : '<p class="empty">الذاكرة فارغة الآن.<br>ستمتلئ وحدها مع استخدامك إيون.</p>'));

    document.getElementById("mem-add").addEventListener("click", () => {
      const inp = document.getElementById("mem-new");
      const t = inp.value.trim();
      if (t.length < 3) { toast("اكتب جملة أطول"); return; }
      const added = S.addMemory(t);
      if (!added) { toast("هذه الحقيقة محفوظة في الذاكرة من قبل"); return; }
      openMemory();
      toast("أُضيفت إلى الذاكرة");
    });
    sheetBody.querySelectorAll("[data-mem]").forEach((b) => {
      b.addEventListener("click", () => {
        // حذف بخطوتين: الأولى تطلب التأكيد، والثانية تحذف فعلًا
        if (!b.dataset.armed) {
          b.dataset.armed = "1";
          b.textContent = "تأكيد؟";
          b.setAttribute("aria-label", "تأكيد الحذف");
          setTimeout(() => {
            if (b.isConnected) { delete b.dataset.armed; b.textContent = "✕"; b.setAttribute("aria-label", "حذف"); }
          }, 10000);
          return;
        }
        S.removeMemory(b.dataset.mem);
        openMemory();
        toast("حُذفت من الذاكرة");
      });
    });
    const clr = document.getElementById("mem-clear");
    if (clr) clr.addEventListener("click", () => {
      if (!clr.dataset.armed) {
        clr.dataset.armed = "1";
        clr.textContent = "اضغط مجددًا لتأكيد مسح الذاكرة كلها";
        setTimeout(() => {
          if (clr.isConnected) { delete clr.dataset.armed; clr.textContent = "امسح الذاكرة كلها"; }
        }, 10000);
        return;
      }
      S.clearMemory();
      openMemory();
      toast("مُسحت الذاكرة");
    });
  }

  /* ---------------- نسخة احتياطية ---------------- */

  function openBackup() {
    const st = S.stats();
    openSheet("نسخة احتياطية",
      '<p class="hint" style="margin:0 0 14px">' +
      "محادثاتك محفوظة على حسابك وعلى جهازك معًا. والنسخة الاحتياطية ملف واحد فيه كل محادثاتك وذاكرتك وملاحظاتك — بلا مفتاح النموذج — " +
      "تأخذها متى شئت، وتستعيدها على أي جهاز." +
      "</p>" +
      '<div class="mem-stat">' + st.chats + " " + arCount(st.chats, "محادثات", "محادثة") + " · " + st.runs + " " + arCount(st.runs, "رسائل", "رسالة") + " · " + st.memory + " " + arCount(st.memory, "حقائق", "حقيقة") + " في الذاكرة</div>" +
      '<button class="btn-wide" id="bk-export" style="margin-top:14px">تنزيل النسخة</button>' +
      '<button class="btn-check" id="bk-import" style="margin-top:10px">استعادة بالدمج</button>' +
      '<button class="btn-check" id="bk-replace" style="margin-top:8px">استعادة كاملة (تحل محل الحالي)</button>');

    document.getElementById("bk-export").addEventListener("click", () => {
      try {
        const blob = new Blob([JSON.stringify(S.exportAll(), null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "aeon-backup-" + new Date().toISOString().slice(0, 10) + ".json";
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
            try { S.syncAll(); if (window.MunjizCloud && window.MunjizCloud.pushNow) window.MunjizCloud.pushNow(); } catch (e) {}
            closeSheet();
            route();
            toast("تم الاستيراد: " + res.chats + " " + arCount(res.chats, "محادثات", "محادثة"));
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

  /* ---------------- الوضع الصوتي ----------------
     يسمعك بالميكروفون (نفس زر الميك) ويرد عليك بصوت عربي
     من محرك النطق المدمج في الجهاز: بلا خدمة مدفوعة وبلا إنترنت. */

  const synth = window.speechSynthesis || null;
  // مصدر واحد للحقيقة: voiceReply (نفس مفتاح الإعدادات «أجوبة صوتية»)
  let voiceOn = !(S.settings() && S.settings().voiceReply === false);
  let voiceBar = null;

  function arVoice() {
    if (!synth) return null;
    const list = synth.getVoices() || [];
    return list.filter((v) => /^ar/i.test(v.lang))[0] ||
      list.filter((v) => /arabic|عربي/i.test(v.name))[0] || null;
  }

  function cleanForSpeech(text) {
    return String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_#>`~]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hideVoiceBar() {
    if (voiceBar) voiceBar.hidden = true;
  }

  function showVoiceBar() {
    if (!voiceBar) {
      voiceBar = document.createElement("div");
      voiceBar.className = "voice-bar";
      voiceBar.innerHTML = '<span class="vb-dot"></span><span class="vb-txt">جارٍ القراءة بصوت عالٍ</span>' +
        '<button id="vb-stop">' + ICON.stop + "إيقاف</button>";
      document.body.appendChild(voiceBar);
      voiceBar.querySelector("#vb-stop").addEventListener("click", () => { stopVoice(); toast("أُوقف الصوت"); });
    }
    voiceBar.hidden = false;
  }

  function stopVoice() {
    if (synth) { try { synth.cancel(); } catch (e) {} }
    hideVoiceBar();
  }

  function speak(text) {
    if (!voiceOn) return;
    // النطق عن طريق السيرفر لو متاح (WebView ما فيهوش speechSynthesis)
    if (window.AeonVoice) { try { window.AeonVoice.speak(text); return; } catch (e) {} }
    if (!synth) { toast("القراءة الصوتية غير متاحة في هذا المتصفح"); return; }
    const t = cleanForSpeech(text).slice(0, 1400);
    if (!t) return;
    stopVoice();
    const u = new SpeechSynthesisUtterance(t);
    const v = arVoice();
    if (v) u.voice = v;
    u.lang = v ? v.lang : "ar-SA";
    u.rate = 0.98;
    u.pitch = 1;
    u.onstart = showVoiceBar;
    u.onend = hideVoiceBar;
    u.onerror = hideVoiceBar;
    try { synth.speak(u); showVoiceBar(); } catch (e) { hideVoiceBar(); }
  }

  function setVoiceOn(on) {
    voiceOn = !!on;
    S.setSettings({ voice: voiceOn, voiceReply: voiceOn });
    const b = document.getElementById("voice-btn");
    if (b) b.classList.toggle("on", voiceOn);
    if (!voiceOn) stopVoice();
    toast(voiceOn ? "الوضع الصوتي مفعّل — سأستمع إليك وأرد بصوت" : "الوضع الصوتي متوقف");
  }

  function mountVoiceToggle() {
    if (!synth || document.getElementById("voice-btn")) return;
    const b = document.createElement("button");
    b.className = "round-btn";
    b.id = "voice-btn";
    b.setAttribute("aria-label", "الوضع الصوتي");
    b.innerHTML = ICON.speaker;
    b.classList.toggle("on", voiceOn);
    b.addEventListener("click", () => setVoiceOn(!voiceOn));
    composer.insertBefore(b, composer.firstChild);
    if (synth.getVoices && !(synth.getVoices() || []).length) {
      try { synth.addEventListener("voiceschanged", () => {}); } catch (e) {}
    }
  }

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let micRec = null, micListening = false;

  // إذن الميكروفون: بنسأل الجهاز وقت الحاجة، ولو مرفوض بنقول للمستخدم
  // إزاي يفتحه بدل ما الزرار يفشل بصمت.
  function micPermState() {
    return new Promise((resolve) => {
      try {
        if (!navigator.permissions || !navigator.permissions.query) return resolve("unknown");
        navigator.permissions.query({ name: "microphone" }).then((st) => resolve((st && st.state) || "unknown"))
          .catch(() => resolve("unknown"));
      } catch (e) { resolve("unknown"); }
    });
  }

  function micHelp(code) {
    const unsupported = code === "unsupported";
    openSheet("الميكروفون",
      '<div class="field">' +
      "<p style='margin:0 0 10px'>" + (unsupported
        ? "لا يستطيع إيون الوصول إلى الميكروفون على هذا الجهاز. اكتب سؤالك، أو حاول من جهاز آخر."
        : code === "denied"
        ? "إذن الميكروفون مغلق، فلن يستطيع إيون استخدامه وحده. افتحه من إعدادات الجهاز ثم اضغط «حاول مجددًا»."
        : "تعذّر الوصول إلى الميكروفون. تأكد أنه غير مستخدم في تطبيق آخر وحاول مجددًا.") + "</p>" +
      (code === "denied"
        ? "<p style='color:var(--dim);font-size:13px;line-height:1.9'>أندرويد: الإعدادات ← التطبيقات ← إيون ← الأذونات ← الميكروفون ← اسمح.<br>آيفون: الإعدادات ← إيون ← الميكروفون ← اسمح.</p>"
        : "") +
      '<button class="btn-wide" id="mic-retry">حاول مجددًا</button></div>');
    const r = document.getElementById("mic-retry");
    if (r) r.addEventListener("click", () => { closeSheet(); startListening(); });
  }

  function startListening() {
    // المسار الافتراضي: تسجيل في الصفحة وتفريغ على السيرفر.
    // أندرويد WebView ما فيهوش Web Speech، فالمسار القديم مش موجود أصلًا.
    if (window.AeonVoice && window.AeonVoice.supported()) {
      if (micListening) return;
      micListening = true;
      micBtn.classList.add("accent");
      micHelpState = "listening";
      window.AeonVoice.listen({
        onState: function (s) {
          if (s === "recording") toast("أستمع إليك… تحدث، واضغط الزر مجددًا عند الانتهاء");
          else if (s === "thinking") toast("بفرّغ الكلام…");
        },
        onText: function (t) {
          micListening = false;
          micBtn.classList.remove("accent");
          if (t) { goalInput.value = t; updateSendButton(); }
        },
        onError: function (code) {
          micListening = false;
          micBtn.classList.remove("accent");
          micHelp(code === "no_speech" ? "error" : code);
        }
      });
      return;
    }
    micPermState().then((st) => {
      if (st === "denied") { micHelp("denied"); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { micHelp("unsupported"); return; }
      try {
        micRec = new SR();
        const rec = micRec;
        rec.lang = "ar-SA";
        rec.interimResults = true;
        rec.continuous = false;
        rec.onresult = (e) => {
          let text = "";
          for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
          goalInput.value = text.trim();
          updateSendButton();
        };
        rec.onend = () => { micListening = false; micBtn.classList.remove("accent"); };
        rec.onerror = (ev) => {
          micListening = false;
          micBtn.classList.remove("accent");
          const code = ev && ev.error === "not-allowed" ? "denied" : ev && ev.error === "service-not-allowed" ? "denied" : "error";
          micHelp(code);
        };
        rec.start();
        micListening = true;
        micBtn.classList.add("accent");
      } catch (e) {
        micHelp("error");
      }
    });
  }

  const canVoice = () => !!(window.AeonVoice && window.AeonVoice.supported());
  if (!SR && !canVoice()) {
    micBtn.style.display = "none";
  } else {
    micBtn.addEventListener("click", () => {
      if (micListening) {
        if (window.AeonVoice && window.AeonVoice.recording()) {
          micListening = false;
          micBtn.classList.remove("accent");
          window.AeonVoice.stop();
          return;
        }
        if (micRec) { try { micRec.stop(); } catch (e) {} }
        return;
      }
      startListening();
    });
  }

  /* ---------------- auto update ----------------
     On every launch, and whenever the app returns to the foreground,
     fetch version.json with no-store. If the published build is newer
     than the running one, reload once into the new build. */

  const BUILD = 73;

  async function checkBuild() {
    try {
      // رابط ضيف في العنوان: ما نعملش إعادة تحميل وسط فتح الجلسة،
      // لأن إعادة التحميل ممكنة تقع بعد ما الرابط يتحرق وقبل ما الجلسة تُحفظ
      if (/^#\/g\//.test(location.hash || "")) return;
      const res = await fetch("version.json?x=" + Date.now(), { cache: "no-store" });
      if (!res.ok) return;
      const jv = await res.json();
      const live = Number(jv && jv.v) || 0;
      if (live > BUILD) {
        // لو الرابط الحالي أصلًا على النسخة الجديدة ولسه الكود قديم، ما نعيدش التحميل في حلقة.
        // غير كده نعيد التحميل دايمًا: حارس الجلسة القديم كان بيمنع التحديث لو الرابط المجرد خدم نسخة مخزنة.
        const curB = new URLSearchParams(location.search || "").get("b");
        if (curB === String(live)) return;
        const url = location.pathname + "?b=" + live + (location.hash || "");
        try { location.replace(url); } catch (e) { location.reload(); }
      }
    } catch (e) {}
  }

  checkBuild();
  setTimeout(checkBuild, 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkBuild();
  });
  window.addEventListener("focus", () => checkBuild());

  mountVoiceToggle();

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
    if (goalInput.value.trim() || pending.length) {
      const m = (location.hash || "").match(/^#\/c\/(.+)$/);
      sendMessage(m ? m[1] : null);
    } else openAttachSheet();
  });

  /* ---------------- التوجيه ---------------- */

  /* ---------------- الربط بتطبيقات خارجية ---------------- */

  function connCount() {
    const AC = window.AeonConn;
    return AC ? AC.connectedIds().length : 0;
  }

  let connFetched = false;
  let connBusy = false;

  function connCard(p) {
    const AC = window.AeonConn;
    const st = AC ? AC.info(p.id) : null;
    const on = !!(st && st.status === "connected");
    const ready = AC ? AC.isReady(p.id) : false;
    const chip = on
      ? '<span class="conn-chip ok">مربوط</span>'
      : p.soon
      ? '<span class="conn-chip">قريبًا</span>'
      : ready
      ? '<span class="conn-chip">غير مربوط</span>'
      : '<span class="conn-chip wait">بانتظار الإعداد</span>';

    let action = "";
    if (on) {
      action = '<button class="btn-check" data-conn-off="' + esc(p.id) + '">فصل الحساب</button>';
    } else if (!p.soon) {
      action = '<button class="btn-wide" data-conn-on="' + esc(p.id) + '"' + (ready ? "" : " disabled") + ">ربط " + esc(p.name) + "</button>" +
        (ready ? "" : '<p class="hint">يحتاج إعدادًا لمرة واحدة على حسابك، ثم يعمل.</p>');
    }

    return '<div class="conn-card">' +
      '<div class="conn-head">' +
        '<span class="conn-logo" style="background:' + esc(p.color) + '">' + (p.mark || esc(String(p.name).charAt(0))) + "</span>" +
        '<div class="conn-id"><b>' + esc(p.name) + "</b><small>" + esc(p.sub) + "</small></div>" +
        chip +
      "</div>" +
      '<p class="conn-what">' + esc(p.what) + "</p>" +
      (on && st && st.account ? '<p class="conn-acc">الحساب: ' + esc(st.account) + "</p>" : "") +
      (p.soon ? '<p class="hint">سيكون متاحًا بعد إعداد تطبيق GitHub على حسابك.</p>' : "") +
      action +
      "</div>";
  }

  function renderConnectors() {
    if (authState !== "in") { renderGate(); return; }
    composer.hidden = true;

    const AC = window.AeonConn;
    const res = AC ? AC.takeResult() : null;
    if (res) {
      if (res.ok) {
        toast("تم ربط " + AC.label(res.provider) + (res.account ? " — " + res.account : ""));
      } else {
        toast("لم يكتمل الربط. جرّب مرة أخرى.");
      }
    }

    topbar.innerHTML =
      '<a class="round-btn" href="#/new" aria-label="رجوع">' + ICON.back + "</a>" +
      '<div class="title"><b>الربط</b><span>تطبيقات خارجية</span></div>' +
      '<button class="round-btn" id="menu-btn" aria-label="القائمة">' + ICON.menu + "</button>";

    const list = AC ? AC.providers : [];
    view.innerHTML =
      '<p class="acc-note">' + ICON.link +
        "<span>اربط حسابك مرة واحدة، وبعدها يستطيع Aeon أن يقرأ من التطبيق وينفّذ فيه داخل المحادثة. " +
        "يمكنك فصل أي تطبيق في أي وقت.</span></p>" +
      '<div class="conn-list">' + list.map(connCard).join("") + "</div>" +
      '<p class="hint" style="margin-top:20px">الرموز محفوظة مشفّرة على السيرفر، ولا تُرسل إلى المتصفح. ' +
      'فصل التطبيق يلغي الإذن عند المزوّد ويحذف الرمز.</p>';

    document.getElementById("menu-btn").addEventListener("click", openMenu);

    view.querySelectorAll("[data-conn-on]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (connBusy || !AC) return;
        connBusy = true;
        b.disabled = true;
        b.textContent = "جارٍ التحويل…";
        try {
          await AC.connect(b.dataset.connOn);
        } catch (e) {
          connBusy = false;
          b.disabled = false;
          b.textContent = "ربط " + AC.label(b.dataset.connOn);
          toast((e && e.message_ar) || "تعذّر بدء الربط الآن.");
        }
      });
    });

    view.querySelectorAll("[data-conn-off]").forEach((b) => {
      b.addEventListener("click", async () => {
        const id = b.dataset.connOff;
        if (connBusy || !AC) return;
        if (!confirm("فصل " + AC.label(id) + "؟ سيتوقف Aeon عن قراءة بياناته حتى تربطه من جديد.")) return;
        connBusy = true;
        b.disabled = true;
        try {
          await AC.disconnect(id);
          toast("تم فصل " + AC.label(id));
        } catch (e) {
          toast("تعذّر الفصل الآن.");
        }
        connBusy = false;
        renderConnectors();
      });
    });

    if (!connFetched && AC) {
      connFetched = true;
      AC.load(true).then(() => {
        if ((location.hash || "").startsWith("#/connectors")) renderConnectors();
      });
    }
  }

  function route() {
    // باب الضيف: رابط مستعمل، أو جلسة منتهية، أو جلسة بتُفتح الآن
    if (window.AeonGuest) {
      const block = window.AeonGuest.blocking();
      if (block) { window.AeonGuest.renderBlock(); return; }
    }
    if (authState !== "in") { renderGate(); return; }
    // أي تنقّل يقفل الشيت المفتوح: زرار الرجوع في أندرويد يغيّر المسار
    // من غير ما يقفل الشيت، فكان المستخدم يوصل لشاشة تانية والشيت لسه فوقها.
    try { closeSheet(true); } catch (e) {}
    const hash = location.hash || "#/new";
    // شاشة الطوارئ بتاعة «رفيق» بتتحط فوق الصفحة كلها؛ لو المستخدم ساب
    // رفيق وهي مفتوحة كانت بتفضل تغطي التطبيق كله وما ينفعش يدوس حاجة.
    try {
      const ov = document.getElementById("rf-overlay");
      if (ov && hash.indexOf("#/skill/rafiq") !== 0) ov.remove();
    } catch (e) {}
    if (hash.startsWith("#/c/")) { renderChat(hash.slice(4)); return; }
    if (hash.startsWith("#/run/")) {
      const run = S.getRun(hash.slice(6));
      if (run && run.chatId) { location.replace("#/c/" + run.chatId); return; }
      location.replace("#/chats");
      return;
    }
    if (hash.startsWith("#/chats") || hash.startsWith("#/runs")) { renderChats(); return; }
    if (hash.startsWith("#/projs")) { renderProjs(); return; }
    if (hash.startsWith("#/tasks")) { renderTasks(); return; }
    if (hash.startsWith("#/p/")) { renderProj(hash.slice(4)); return; }
    if (hash.startsWith("#/code")) { renderCode(); return; }
    if (hash.startsWith("#/artifacts")) { renderArtifacts(); return; }
    if (hash.startsWith("#/account")) { renderAccount(); return; }
    if (hash.startsWith("#/connectors")) { renderConnectors(); return; }
    if (hash.startsWith("#/admin")) { renderAdmin(); return; }
    if (hash.startsWith("#/skills") || hash.startsWith("#/skill/")) {
      if (window.AeonSkills) { window.AeonSkills.render(hash); return; }
    }
    renderHome();
  }

  view.addEventListener("click", (e) => {
    const copy = e.target.closest(".code-copy");
    if (copy) {
      const block = copy.closest(".code-block");
      const code = block && block.querySelector("code");
      if (code) copyText(code.textContent);
      return;
    }

    // المعاينات: تبويب معاينة/كود داخل الكارت
    const tab = e.target.closest("[data-art-tab]");
    if (tab) {
      const card = tab.closest(".art-card");
      card.querySelectorAll("[data-art-tab]").forEach((b) => b.classList.toggle("on", b === tab));
      card.querySelectorAll("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.artTab; });
      return;
    }

    const dl = e.target.closest("[data-art-dl]");
    if (dl) {
      const art = S.getArtifact(dl.dataset.artDl);
      if (art) A.download(art);
      return;
    }
    const del = e.target.closest("[data-art-del]");
    if (del) {
      const art = S.getArtifact(del.dataset.artDel);
      if (art && confirm("حذف «" + art.title + "»؟")) {
        S.deleteArtifact(art.id);
        renderArtifacts();
        toast("حُذفت");
      }
      return;
    }
    const save = e.target.closest("[data-art-save]");
    if (save) { saveArtifact(save.dataset.artSave); return; }
    const full = e.target.closest("[data-art-full]");
    if (full) { openArtifactFull(full.dataset.artFull, "p"); return; }
    const edit = e.target.closest("[data-art-edit]");
    if (edit) { openArtifactFull(edit.dataset.artEdit, "e"); return; }
    const open = e.target.closest("[data-art-open]");
    if (open) { openArtifactFull(open.dataset.artOpen, "p"); return; }
  });

  /* ---------------- إيماءات الأزرار ----------------
     لكل زر إيماءة تناسب وظيفته. الحركة ما بتأخّر أي تنفيذ: الأكشن
     بيشتغل الأول، وبعدين نضيف كلاس الحركة (transform/opacity فقط).
     الترتيب مهم: الأكثر تحديدًا الأول. */
  const MOTION = [
    ["#send-btn", "an-send"],                 // يضغط وينطلق
    [".art-row-btn.danger", "an-shrink"],     // حذف: ينكمش ويستقر
    [".snip-actions .danger", "an-shrink"],
    [".proj-head button", "an-shrink"],
    [".mem-item button", "an-shrink"],
    [".att-x", "an-shrink"],
    ["[data-conn-off]", "an-shrink"],
    ["[data-art-dl]", "an-down"],              // تنزيل: نزلة صغيرة
    ["[data-af-act='dl']", "an-down"],
    ["#bk-export", "an-down"],
    ["#af-dl", "an-down"],
    ["#adm-refresh", "an-spin"],               // تحديث: دورة
    ["[data-af-act='reload']", "an-spin"],
    [".code-copy", "an-pop"],                 // نسخ: نبضة تأكيد
    ["[data-snip-copy]", "an-pop"],
    ["#af-copy", "an-pop"],
    [".seg button", "an-snap"],               // مفتاح: تجاوز خفيف
    [".code-tabs button", "an-snap"],
    [".art-seg button", "an-snap"],
    ["[data-conn-on]", "an-snap"],
    [".chat-open", "an-nudge"],                // صف محادثة: يتقدم ناحية البداية
    [".chat-more", "an-tap"],
    [".round-btn", "an-tap"],                  // أزرار دائرية
    [".art-actions button", "an-tap"],
    [".art-tools button", "an-tap"],
    [".art-row-btn", "an-tap"],
    [".code-chips button", "an-tap"],
    [".step-line", "an-tap"],
    [".btn-wide", "an-press"],                 // زر أساسي عريض
    [".btn-check", "an-press"],
    [".btn-google", "an-press"],
    [".acc-forgot", "an-press"]
  ];

  document.addEventListener("click", (e) => {
    const target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    for (let i = 0; i < MOTION.length; i++) {
      const el = target.closest(MOTION[i][0]);
      if (!el) continue;
      const name = MOTION[i][1];
      el.classList.remove(name);
      void el.offsetWidth;            // إعادة تشغيل الحركة على نفس العنصر
      el.classList.add(name);
      el.addEventListener("animationend", () => el.classList.remove(name), { once: true });
      break;
    }
  }, true);

  window.addEventListener("hashchange", route);

  // تشغيلات اتقطعت بسبب إغلاق الصفحة أو قفل النظام: بنحفظ اللي اتكتب
  // وبنعلّمها «متقطع»، والاستكمال بيحصل أوتوماتيك لما يرجع.
  markInterrupted();

  // تسخين السيرفر + متابعة أي تشغيل شغال عليه
  function watchServerRuns() {
    if (!window.AeonSrv) return;
    S.runs().forEach((r) => {
      if (!r.server || r.status !== "running") return;
      // تشغيل «starting» من غير أي تقدّم: السيرفر ما بدأش، نكمّل هنا
      const age = Date.now() - (r.updatedAt || r.createdAt || 0);
      const progressed = (r.plan || []).length || (r.steps || []).length || r.answer || r.answerDraft;
      if (!progressed && (!r.serverState || r.serverState === "starting") && age > 60000) {
        fallbackToLocal(r);
        return;
      }
      window.AeonSrv.watch(r.id, (cur) => {
        const m = (location.hash || "").match(/^#\/c\/(.+)$/);
        if (m && cur && cur.chatId === m[1]) renderChat(m[1]);
      });
    });
  }
  if (window.AeonSrv) window.AeonSrv.warm();
  setTimeout(watchServerRuns, 800);

  // الرجوع للتطبيق: لو كان فيه تشغيل شغال ومفيش نبضة من فترة، يبقى اتجمّد
  if (window.AeonBG) {
    window.AeonBG.onVisible((info) => {
      const stale = S.runs().filter((r) => r.status === "running" && !activeRuns.has(r.id) &&
        !(r.server && Date.now() - (r.updatedAt || r.createdAt || 0) < SERVER_WINDOW));
      if (stale.length) { stale.forEach((r) => { r.status = "interrupted"; r.autoResume = true; S.updateRun(r.id, { status: "interrupted", autoResume: true }); }); }
      autoResume();
      watchServerRuns();
      const interrupted = S.runs().filter((r) => r.status === "interrupted");
      if (interrupted.length && !activeRuns.size) {
        // في تشغيل متقطع ومحتاج زرار «كمّل» — منعملش إشعار مزعج
        const m = (location.hash || "").match(/^#\/c\/(.+)$/);
        if (m) renderChat(m[1]);
      }
      if (info && info.away > 60000 && window.AeonBG.state().perm !== "granted") {
        const done = S.runs().filter((r) => r.status === "done" && Date.now() - (r.finishedAt || 0) < info.away + 5000);
        if (done.length) toast("اكتمل الرد الذي كان قيد الكتابة");
      }
    });
  }

  // إشعار اتضغط: نفتح المحادثة بتاعته
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      const d = e.data || {};
      if (d.type === "aeon-open" && d.chatId) {
        if (authState === "in") location.hash = "#/c/" + d.chatId;
        else route();
      }
    });
  }

  window.addEventListener("online", () => { online = true; toast("عاد الاتصال"); route(); autoResume(); if (window.AeonSrv) window.AeonSrv.warm(); watchServerRuns(); });
  window.addEventListener("offline", () => { online = false; toast("انقطع الاتصال"); route(); });

  window.MunjizApp = {
    route: () => route(),
    openSheet: (t, h) => openSheet(t, h),
    closeSheet: (i) => closeSheet(i),
    toast: toast,
    copy: copyText,
    openMenu, openInstallHelp, openSettings, openMemory, openBackup, openChats: renderChats,
    setOnline: (v) => { online = !!v; route(); },
    attach: (list) => { pending = Array.isArray(list) ? list : []; renderAttachBar(); return pending.length; },
    addFiles: (files) => addFiles(files),
    openAttachSheet: openAttachSheet,
    renderCode: renderCode,
    openArtifact: openArtifactFull,
    artifacts: renderArtifacts,
    sendCode: sendCode,
    send: (text) => { goalInput.value = text; const m = (location.hash || "").match(/^#\/c\/(.+)$/); sendMessage(m ? m[1] : null); },
    store: S
  };

  // المهارات الأربع (المدرّس، مترجم الفيديو، رفيق، الكروت): ملف مستقل بياخد الشاشة
  if (window.AeonSkills) {
    window.AeonSkills.mount({
      view: view,
      topbar: topbar,
      composer: composer,
      toast: toast,
      esc: esc,
      openMenu: openMenu
    });
  }

  setupInstall();
  applyTheme(S.settings().theme);
  if (C) C.attachStore(S);
  // باب الضيف لازم يبدأ قبل أول رسم: بوابة الدخول كانت بتكتب #/account
  // في العنوان فتضيع نهاية الرابط قبل ما جلسة الضيف تُفتح.
  if (window.AeonGuest) window.AeonGuest.init();
  route();

  /* الحساب: التطبيق مايفتحش غير بحساب. بنستعيد الجلسة، ولو مفيش حساب
     بنقف على شاشة الدخول — مفيش وصول للمحادثات ولا الإعدادات. */
  if (C) {
    C.onAuth((p) => {
      me = p || null;
      authState = p ? "in" : "out";
      // المظهر المحفوظ في الحساب قد يصل مع المزامنة بعد أول رسم
      applyTheme(S.settings().theme);
      voiceOn = !(S.settings() && S.settings().voiceReply === false);
      if (window.AeonGuest) window.AeonGuest.afterAuth(p);
      if (!p) { accMode.mode = "in"; accMode.error = ""; accMode.notice = ""; }
      route();
      if (p) {
        autoResume();
        if (window.AeonConn) window.AeonConn.load();
      }
    });
    C.onStatus(() => {
      applyTheme(S.settings().theme);
      if (authState === "in" && (location.hash || "").startsWith("#/account")) route();
    });
    // شبكة أمان: لو الجلسة اتحلّت قبل تسجيل onAuth، نطابق الحالة هنا
    // بدل ما الشاشة تفضل على «جارٍ الفتح…».
    C.whenAuth().then((p) => {
      if (authState !== "pending") return;
      me = p || null;
      authState = p ? "in" : "out";
      route();
    }).catch(() => {});
    C.whenAuth().catch(() => {
      // SDK ماحمّلش (بلا إنترنت غالبًا): لو الجهاز عليه حساب مسجّل نكمل بالنسخة المحلية
      authState = S.account().current ? "in" : "offline";
      route();
    });
  } else {
    authState = "out";
    route();
  }

  // تسجيل الـ Service Worker (يخلي التطبيق يفتح بسرعة ومن غير إنترنت)
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
    });
  }
})();
