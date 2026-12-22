/* ============================================================
   منجز — المعاينات الحية (Artifacts)
   ------------------------------------------------------------
   بيحوّل أي كود HTML أو SVG يجي في جواب منجز إلى معاينة حية
   جنب المحادثة: تبويب «معاينة» وتبويب «الكود»، ملء الشاشة،
   تعديل وإعادة تشغيل، تنزيل، وحفظ في «المعاينات».

   الأمان: كل معاينة بتشتغل داخل iframe بـ sandbox="allow-scripts"
   من غير allow-same-origin — يعني أصل معزول (opaque origin) لا
   يصل إلى localStorage ولا إلى DOM التطبيق ولا إلى مفتاح النموذج.
   ============================================================ */

(function () {
  const MAX_CODE = 120000; // 120 ك.ب للكود الواحد — أقصى ما يعقله تخزين الجهاز

  /* ---------------- استخراج الكود من الجواب ---------------- */

  function looksHtml(code) {
    return /<!doctype\s+html/i.test(code) || /<html[\s>]/i.test(code) || (/<body[\s>]/i.test(code) && /<\/body>/i.test(code));
  }

  function looksSvg(code) {
    const t = String(code || "").trim();
    return /^<svg[\s>]/i.test(t) && /<\/svg>\s*$/i.test(t);
  }

  function titleFrom(code) {
    const m = String(code || "").match(/<title[^>]*>([\s\S]{1,80}?)<\/title>/i);
    if (m) return m[1].replace(/\s+/g, " ").trim();
    const h = String(code || "").match(/<h1[^>]*>([\s\S]{1,60}?)<\/h1>/i);
    if (h) return h[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    return "";
  }

  /** يستخرج أول بلوك كود صالح للمعاينة من نص الجواب */
  function extract(text) {
    const src = String(text || "");
    const re = /```([a-zA-Z0-9+#._-]*)[ \t]*\r?\n?([\s\S]*?)```/g;
    let m, html = null, svg = null;
    while ((m = re.exec(src))) {
      const lang = (m[1] || "").toLowerCase();
      const code = m[2].replace(/\s+$/, "");
      if (!code.trim()) continue;
      if (!svg && (lang === "svg" || looksSvg(code))) { svg = code; continue; }
      if (!html && (lang === "html" || lang === "htm" || looksHtml(code))) html = code;
    }
    if (html) return { kind: "html", code: html.slice(0, MAX_CODE) };
    if (svg) return { kind: "svg", code: svg.slice(0, MAX_CODE) };
    // لو الجواب كله صفحة كاملة بلا بلوك كود
    const whole = src.trim();
    if (whole.length > 80 && looksHtml(whole)) return { kind: "html", code: whole.slice(0, MAX_CODE) };
    return null;
  }

  /* ---------------- تجهيز المستند للمعاينة ---------------- */

  const FRAGMENT_CSS =
    "html,body{margin:0;padding:0}body{font-family:'Cairo',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;" +
    "background:#fff;color:#111214;padding:16px;line-height:1.7;-webkit-text-size-adjust:100%}" +
    "img{max-width:100%;height:auto}button,input,select,textarea{font-family:inherit}";

  function ensureCharset(html) {
    if (/<meta[^>]+charset/i.test(html)) return html;
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head([^>]*)>/i, '<head$1><meta charset="utf-8">');
    if (/<html[^>]*>/i.test(html)) return html.replace(/<html([^>]*)>/i, '<html$1><head><meta charset="utf-8"></head>');
    return '<meta charset="utf-8">' + html;
  }

  /** المستند النهائي اللي بيتحمّل في الـ iframe */
  function docFor(code, kind) {
    const body = String(code || "");
    if (kind === "svg") {
      return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<style>' + FRAGMENT_CSS + "body{display:grid;place-items:center;min-height:100vh;background:#fff}" +
        "svg{max-width:100%;height:auto}</style></head><body>" + body + "</body></html>";
    }
    if (looksHtml(body)) return ensureCharset(body);
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      "<style>" + FRAGMENT_CSS + "</style></head><body>" + body + "</body></html>";
  }

  /** هل الكود ناقص؟ (اتقطع في النص) */
  function isTruncated(code, kind) {
    const t = String(code || "").trim();
    if (!t) return true;
    if (kind === "svg") return !/<\/svg>\s*$/i.test(t);
    if (looksHtml(t)) return !/<\/html>\s*$/i.test(t);
    return false;
  }

  /* ---------------- ربط المعاينة بالتشغيل ---------------- */

  /** ينشئ معاينة من جواب التشغيل ويرجّعها (أو null) */
  function capture(run) {
    const S = window.MunjizStore;
    if (!S || !run || !run.answer) return null;
    if (run.artifact && S.getArtifact(run.artifact)) return S.getArtifact(run.artifact);

    const found = extract(run.answer);
    if (!found) return null;
    // في الوضع العادي: نحتاج صفحة كاملة حتى لا نحوّل كل مقتطف إلى معاينة
    if (run.mode !== "artifact" && found.kind === "html" && !looksHtml(found.code)) return null;

    const title = titleFrom(found.code) || String(run.goal || "").slice(0, 48) || "معاينة";
    return S.addArtifact({
      title: title,
      kind: found.kind,
      code: found.code,
      chatId: run.chatId || "",
      runId: run.id,
      truncated: isTruncated(found.code, found.kind)
    });
  }

  function download(artifact) {
    if (!artifact) return;
    const name = (String(artifact.title || "munjiz-preview").replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 50) || "munjiz-preview") +
      (artifact.kind === "svg" ? ".svg" : ".html");
    const blob = new Blob([docFor(artifact.code, artifact.kind)], { type: artifact.kind === "svg" ? "image/svg+xml" : "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  window.MunjizArt = {
    extract: extract,
    docFor: docFor,
    capture: capture,
    download: download,
    isTruncated: isTruncated,
    looksHtml: looksHtml,
    titleFrom: titleFrom
  };
})();
