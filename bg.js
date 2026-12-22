/* ============================================================
   Aeon — العمل في الخلفية (bg.js)
   ------------------------------------------------------------
   الهدف: لو خرج من التطبيق أثناء التشغيل، الشغل يكمّل، وإشعار
   يوصله لما يخلص، والجواب يكون مستني لما يرجع.

   بيعمل أربع حاجات:
   1) «نبضة» بتخلّي المتصفح ما يجمّدش الصفحة وهي في الخلفية:
      صوت غير مسموع في لوب + عامل (Worker) بيبعت نبضة كل ثانيتين.
   2) إشعار نظام (Notification) لما التشغيل يخلص وهو مش في التطبيق.
   3) الجواب بيتحفظ أولًا بأول، فلو النظام قتل الصفحة ما يضيعش.
   4) بيسجّل وقت آخر نبضة، فلو الصفحة اتجمّدت بنعرف ونكمّل (app.js).

   الحد الحقيقي: لو النظام قفل التطبيق خالص من الذاكرة، مفيش جافاسكريبت
   بيشتغل — ده محتاج خادم. عشان كده بنحفظ ونكمّل عند الرجوع.
   ============================================================ */

(function () {
  const S = () => window.MunjizStore;

  const hasSW = () => "serviceWorker" in navigator;
  const hasNotif = () => "Notification" in window;
  const isWebView = () => /wv\)|MunjizApp\//i.test(navigator.userAgent);

  let audio = null;
  let audioUrl = "";
  let worker = null;
  let beatTimer = 0;
  let lastBeat = Date.now();
  let lastVisible = Date.now();
  let frozenGap = 0;                 // أطول فجوة نبض اتشافتها (م.ث)
  const running = new Set();         // تشغيلات شغالة دلوقتي

  /* ---------------- الإعدادات ---------------- */

  function enabled() {
    const s = (S() && S().settings()) || {};
    return s.background !== false;   // مفعّل افتراضيًا
  }

  function setEnabled(v) {
    if (S()) S().setSettings({ background: !!v });
    if (!v) stop(); else if (running.size) start();
    return enabled();
  }

  /* ---------------- الصوت غير المسموع ---------------- */

  // موجة 40 هرتز بمستوى منخفض جدًا: المتصفح بيحسبها «صوت شغال» وما يجمّدش
  // الصفحة، والأذن البشرية (وسماعة الموبايل) مش بتسمعها.
  function silentUrl() {
    if (audioUrl) return audioUrl;
    try {
      const sr = 8000, n = sr; // ثانية واحدة
      const buf = new ArrayBuffer(44 + n * 2);
      const dv = new DataView(buf);
      const put = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
      put(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); put(8, "WAVEfmt ");
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
      dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
      put(36, "data"); dv.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) {
        const fade = Math.min(1, i / 200, (n - i) / 200);
        dv.setInt16(44 + i * 2, Math.sin(2 * Math.PI * 40 * i / sr) * 600 * fade, true);
      }
      audioUrl = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
    } catch (e) { audioUrl = ""; }
    return audioUrl;
  }

  function startAudio() {
    try {
      if (!audio) {
        audio = new Audio();
        audio.loop = true;
        audio.preload = "auto";
        audio.setAttribute("playsinline", "");
        audio.src = silentUrl();
      }
      const p = audio.play();
      if (p && p.catch) p.catch(() => { retryOnGesture(); });
    } catch (e) { retryOnGesture(); }
  }

  // لو المتصفح رفض التشغيل التلقائي، بنجرّب تاني عند أول لمسة
  let retryBound = false;
  function retryOnGesture() {
    if (retryBound) return;
    retryBound = true;
    const retry = () => {
      document.removeEventListener("pointerdown", retry, true);
      retryBound = false;
      if (running.size && enabled()) startAudio();
    };
    document.addEventListener("pointerdown", retry, true);
  }

  function stopAudio() {
    try {
      if (audio) { audio.pause(); audio.currentTime = 0; }
    } catch (e) {}
  }

  /* ---------------- عامل النبض ---------------- */

  function startBeat() {
    if (beatTimer) return;
    lastBeat = Date.now();
    try {
      const src = "let t=0;setInterval(()=>{t++;postMessage(t)},2000)";
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      worker.onmessage = () => { checkGap(); lastBeat = Date.now(); };
    } catch (e) { worker = null; }
    // شبكة أمان: نفس النبضة على الخيط الرئيسي (بتتأخر في الخلفية، وده المطلوب نعرفه)
    beatTimer = setInterval(() => { checkGap(); lastBeat = Date.now(); }, 2000);
  }

  function stopBeat() {
    if (beatTimer) { clearInterval(beatTimer); beatTimer = 0; }
    if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
  }

  // فجوة كبيرة = الصفحة كانت متجمّدة (أو الجهاز نام)
  function checkGap() {
    const gap = Date.now() - lastBeat;
    if (gap > 6000 && gap < 6 * 60 * 60 * 1000) frozenGap = Math.max(frozenGap, gap);
  }

  /* ---------------- التشغيل ---------------- */

  function begin(runId) {
    if (runId) running.add(runId);
    if (!enabled()) return;
    startAudio();
    startBeat();
  }

  function end(runId) {
    if (runId) running.delete(runId);
    if (!running.size) { stopAudio(); stopBeat(); }
  }

  function stop() { running.clear(); stopAudio(); stopBeat(); }

  /* ---------------- الإشعارات ---------------- */

  function perm() {
    if (!hasNotif()) return "unsupported";
    try { return Notification.permission; } catch (e) { return "unsupported"; }
  }

  async function ask() {
    if (!hasNotif()) return "unsupported";
    let p = perm();
    if (p === "granted" || p === "denied") return p;
    try { p = await Notification.requestPermission(); } catch (e) { p = "denied"; }
    if (S()) S().setSettings({ notify: p === "granted" });
    return p;
  }

  function plain(text, max) {
    const s = String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*_`#>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  }

  async function registration() {
    if (!hasSW()) return null;
    try {
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((r) => setTimeout(() => r(null), 2500))
      ]);
    } catch (e) { return null; }
  }

  async function notify(title, body, data) {
    if (perm() !== "granted") return false;
    const opts = {
      body: body || "",
      icon: "icon-192.png",
      badge: "icon-192.png",
      dir: "rtl",
      lang: "ar",
      tag: (data && data.tag) || "aeon",
      renotify: true,
      data: data || {}
    };
    const reg = await registration();
    if (reg && reg.showNotification) {
      try { await reg.showNotification(title, opts); return true; } catch (e) {}
    }
    try { new Notification(title, opts); return true; } catch (e) { return false; }
  }

  // إشعار «خلص الرد» — بس لو هو مش جوّه التطبيق
  async function notifyDone(run) {
    if (!run) return false;
    if (document.visibilityState === "visible" && Date.now() - lastVisible < 12000) return false;
    if (perm() !== "granted") return false;
    const first = plain(run.answer || run.answerDraft || "", 140) || "الرد جاهز.";
    const title = run.status === "error" ? "Aeon: حصلت مشكلة" : "Aeon خلص الرد";
    return notify(title, first, { url: run.chatId ? "#/c/" + run.chatId : "#/chats", runId: run.id, chatId: run.chatId || "", tag: "aeon-run-" + run.id });
  }

  async function test() {
    const p = await ask();
    if (p !== "granted") return p;
    const ok = await notify("Aeon", "الإشعارات شغالة — ده اختبار.", { tag: "aeon-test" });
    return ok ? "sent" : "failed";
  }

  /* ---------------- حالة للواجهة ---------------- */

  function state() {
    return {
      enabled: enabled(),
      perm: perm(),
      notifyOn: perm() === "granted",
      webview: isWebView(),
      hasSW: hasSW(),
      active: running.size,
      audioPlaying: !!(audio && !audio.paused),
      frozenGap: frozenGap
    };
  }

  /* ---------------- الرجوع للتطبيق ---------------- */

  function onVisible(cb) {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        const away = Date.now() - lastVisible;
        const gap = frozenGap;
        frozenGap = 0;
        lastVisible = Date.now();
        lastBeat = Date.now();
        try { if (cb) cb({ away: away, frozen: gap }); } catch (e) {}
      } else {
        lastVisible = Date.now();
      }
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") lastVisible = Date.now();
  });

  window.AeonBG = {
    begin, end, stop, notify, notifyDone, test, ask, perm, state, onVisible,
    enabled, setEnabled,
    supported: hasNotif() && hasSW(),
    firstLine: (t) => plain(t, 90)
  };
})();
