/* ============================================================
   Aeon — الكلام (سمع ونطق) عن طريق السيرفر
   ------------------------------------------------------------
   أندرويد WebView ما فيهوش Web Speech API، فـ speechSynthesis و
   webkitSpeechRecognition ميتين في التطبيق المثبّت. الملف ده
   بيسجّل الصوت في الصفحة ويبعته للسيرفر يفرّغه، وبياخد الرد نص
   ويبعته للسيرفر يرجّعه صوت.

   المتصفح العادي (كروم على كمبيوتر) بيفضل على Web Speech زي ما
   هو لو السيرفر مش متاح، فمافيش حاجة بتتكسر.
   ============================================================ */

(function () {
  const SRV = "https://aeon-server.netlify.app/.netlify/functions/speech";
  const hasRecorder = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const hasSR = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const hasSynth = () => !!window.speechSynthesis;

  let rec = null, stream = null, chunks = [], recording = false, active = null;
  let player = null, speaking = false;
  let serverOK = null;              // null = لسه ما اتجربش

  function b64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || "");
        resolve(s.slice(s.indexOf(",") + 1));
      };
      r.onerror = () => reject(new Error("read_failed"));
      r.readAsDataURL(blob);
    });
  }

  function post(op, body) {
    return fetch(SRV + "?op=" + op, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then((r) => r.json().then((j) => ({ ok: r.ok, status: r.status, data: j })));
  }

  /* ---------------- السمع ---------------- */

  // بترجّع { stop() } وبتنادي onText لما النص ييجي
  // بنسأل السيرفر مرة واحدة: لو مش منشور، منسيبش المستخدم على شاشة فاضية
  function probe() {
    if (serverOK !== null) return Promise.resolve(serverOK);
    return fetch(SRV + "?op=tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "اختبار" })
    }).then((r) => { serverOK = r.ok; return r.ok; }).catch(() => { serverOK = false; return false; });
  }

  function listen(opts) {
    opts = opts || {};
    const onText = opts.onText || function () {};
    const onError = opts.onError || function () {};
    const onState = opts.onState || function () {};

    // على متصفح فيه Web Speech (كروم على كمبيوتر) ومن غير سيرفر شغال،
    // نفضل على المسار القديم اللي كان شغال. في التطبيق مفيش Web Speech
    // أصلًا، فبنروح للسيرفر على طول.
    if (hasSR() && hasRecorder()) {
      const h = { stop: function () { if (active && active.stop) active.stop(); } };
      probe().then((ok) => { active = ok ? listenServer(opts) : listenBrowser(opts); if (h.stopped && active && active.stop) active.stop(); });
      h.stop = function () { h.stopped = true; if (active && active.stop) active.stop(); };
      return h;
    }
    return listenServer(opts);
  }

  function listenServer(opts) {
    opts = opts || {};
    const onText = opts.onText || function () {};
    const onError = opts.onError || function () {};
    const onState = opts.onState || function () {};

    if (!hasRecorder()) {
      if (hasSR()) return listenBrowser(opts);
      onError("unsupported");
      return { stop: function () {} };
    }

    let stopped = false;
    const api = {
      stop: function () {
        if (stopped) return;
        stopped = true;
        try { if (rec && rec.state !== "inactive") rec.stop(); } catch (e) {}
      }
    };

    navigator.mediaDevices.getUserMedia({ audio: true }).then((st) => {
      if (stopped) { st.getTracks().forEach((t) => t.stop()); return; }
      stream = st;
      chunks = [];
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recording = true;
      onState("recording");
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        recording = false;
        try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (!blob.size) { onError("no_audio"); return; }
        onState("thinking");
        b64(blob).then((data) => post("stt", { audio: data, mime: blob.type || "audio/webm" }))
          .then((res) => {
            if (!res.ok || !res.data || !res.data.text) {
              onError("stt_failed");
              return;
            }
            const text = String(res.data.text).trim();
            serverOK = true;
            if (!text || /لم أسمع/.test(text)) { onError("no_speech"); return; }
            onText(text);
          })
          .catch(() => onError("stt_failed"));
      };
      rec.start();
    }).catch((e) => {
      const n = String((e && e.name) || "");
      onError(/NotAllowed|Security|Permission/i.test(n) ? "denied" : /NotFound/i.test(n) ? "missing" : "error");
    });

    return api;
  }

  // كروم على كمبيوتر: نفس المسار القديم
  function listenBrowser(opts) {
    const onText = opts.onText || function () {};
    const onError = opts.onError || function () {};
    const onState = opts.onState || function () {};
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let r = null;
    try {
      r = new SR();
      r.lang = "ar-SA";
      r.interimResults = false;
      r.continuous = false;
      r.onstart = () => onState("recording");
      r.onresult = (e) => {
        let text = "";
        for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
        onText(text.trim());
      };
      r.onerror = (ev) => onError(ev && ev.error === "not-allowed" ? "denied" : "error");
      r.onend = () => onState("idle");
      r.start();
    } catch (e) { onError("error"); }
    return { stop: function () { try { r && r.stop(); } catch (e) {} } };
  }

  /* ---------------- النطق ---------------- */

  function speak(text, opts) {
    opts = opts || {};
    const onState = opts.onState || function () {};
    const t = String(text || "").trim();
    if (!t) return Promise.resolve(false);
    stopSpeaking();
    onState("thinking");
    return post("tts", { text: t.slice(0, 3500) }).then((res) => {
      if (!res.ok || !res.data || !res.data.audio) {
        onState("idle");
        return speakBrowser(t, opts);
      }
      serverOK = true;
      const url = "data:" + (res.data.mime || "audio/wav") + ";base64," + res.data.audio;
      player = new Audio(url);
      speaking = true;
      onState("speaking");
      player.onended = () => { speaking = false; onState("idle"); };
      player.onerror = () => { speaking = false; onState("idle"); };
      player.play().catch(() => { speaking = false; onState("idle"); });
      return true;
    }).catch(() => speakBrowser(t, opts));
  }

  function speakBrowser(text, opts) {
    opts = opts || {};
    const onState = opts.onState || function () {};
    if (!hasSynth()) { onState("idle"); return Promise.resolve(false); }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ar-SA";
      u.rate = 0.95;
      u.onend = () => onState("idle");
      u.onerror = () => onState("idle");
      onState("speaking");
      window.speechSynthesis.speak(u);
      return Promise.resolve(true);
    } catch (e) {
      onState("idle");
      return Promise.resolve(false);
    }
  }

  function stopSpeaking() {
    speaking = false;
    if (player) { try { player.pause(); } catch (e) {} player = null; }
    if (hasSynth()) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  }

  function stop() {
    if (active && active.stop) { try { active.stop(); } catch (e) {} }
    if (rec && rec.state !== "inactive") { try { rec.stop(); } catch (e) {} }
    if (stream) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} }
    recording = false;
    stopSpeaking();
  }

  // هل نقدر نسمع على الجهاز ده بأي طريقة؟
  function canListen() { return hasRecorder() || hasSR(); }
  // هل في صوت نطق بأي طريقة؟
  function canSpeak() { return hasRecorder() || hasSynth(); }

  window.AeonVoice = {
    listen: listen,
    speak: speak,
    stop: stop,
    stopSpeaking: stopSpeaking,
    recording: () => recording,
    speaking: () => speaking,
    supported: canListen,
    canSpeak: canSpeak,
    serverOK: () => serverOK
  };
})();
