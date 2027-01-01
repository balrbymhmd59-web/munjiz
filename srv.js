/* ============================================================
   Aeon — التنفيذ على السيرفر (srv.js)
   ------------------------------------------------------------
   الهدف: الرد يخلص حتى لو المستخدم قفل التطبيق خالص.
   التطبيق بيبعت التشغيل للسيرفر، والسيرفر بيكتب الخطوات والجواب
   على حساب المستخدم في Firestore، فالتطبيق يلاقيه جاهز لما يرجع.

   • مفيش سر هنا: التوكن بتاع المستخدم هو اللي بيتبعت.
   • لو السيرفر مش متاح، التطبيق بينفّذ هنا زي الأول (fallback).
   ============================================================ */

(function () {
  const URL = "https://aeon-server.netlify.app/.netlify/functions/run-background";
  const S = () => window.MunjizStore;
  let timer = null;

  function enabled() {
    const s = (S() && S().settings()) || {};
    return s.server !== false;
  }

  // السيرفر بيحتاج حساب متزامن: عشان الجواب يرجع على الحساب
  function usable() {
    if (!URL || !enabled()) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    const cloud = window.MunjizCloud;
    if (!cloud || !cloud.uid || !cloud.uid()) return false;
    const st = cloud.status ? cloud.status() : null;
    const s = st && st.status;
    // «syncing» يعني فيه كتابة في الطريق — Firestore متصل، فده كافي
    return s === "synced" || s === "syncing";
  }

  async function start(run) {
    const s = S().settings() || {};
    let token = "";
    try { token = await window.MunjizCloud.idToken(); } catch (e) {}
    if (!token) return false;
    const payload = {
      runId: run.id,
      chatId: run.chatId,
      goal: run.goal,
      createdAt: run.createdAt,
      uid: window.MunjizCloud.uid(),
      idToken: token,
      memory: (S().contextFor ? S().contextFor(run.chatId) : []).concat((S().memory() || []).map((m) => m.text)).slice(0, 20),
      history: (S().chatRuns && run.chatId ? S().chatRuns(run.chatId) : [])
        .filter((r) => r.id !== run.id && r.answer && r.status !== "running")
        .slice(-6)
        .map((r) => ({ goal: String(r.goal || "").slice(0, 600), answer: String(r.answer || "").slice(0, 800) })),
      // مفتاح المستخدم ما بيتبعتش للسيرفر أبدًا — السيرفر بيستخدم مفتاحه الخاص
      settings: { maxSteps: s.maxSteps, quality: s.quality },
      // التطبيقات المربوطة: عشان أدواتها تشتغل في التشغيل على السيرفر
      connections: (window.AeonConn && window.AeonConn.connectedIds) ? window.AeonConn.connectedIds() : []
    };
    try {
      // no-cors: الطلب بيتبعت ومش محتاجين نقرا الرد (السيرفر بيرجّع 202)
      await fetch(URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(payload)
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  // متابعة حيّة: كل ما السيرفر يكتب، الواجهة تتحدّث
  function watch(runId, tick) {
    stop();
    let last = "";
    let quiet = 0;
    timer = setInterval(() => {
      const r = S().getRun(runId);
      if (!r) { stop(); return; }
      const stamp = [r.updatedAt || 0, r.status, (r.steps || []).length,
        String(r.answerDraft || r.answer || "").length].join(":");
      if (stamp !== last) { last = stamp; quiet = 0; if (tick) tick(r); }
      else quiet++;
      if (r.status !== "running") { stop(); if (tick) tick(r); }
    }, 1500);
  }

  // تسخين السيرفر: نداء خفيف وقت فتح التطبيق عشان أول رد يبقى سريع
  let warmedAt = 0;
  function warm() {
    if (!URL || Date.now() - warmedAt < 5 * 60 * 1000) return;
    warmedAt = Date.now();
    try { fetch(URL, { method: "GET", mode: "no-cors", cache: "no-store" }).catch(() => {}); } catch (e) {}
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  window.AeonSrv = { usable: usable, start: start, watch: watch, stop: stop, warm: warm, url: URL };
})();
