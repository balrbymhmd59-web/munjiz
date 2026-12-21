/* ============================================================
   منجز — الواجهة
   ------------------------------------------------------------
   شاشات: جديد (كتابة الهدف) / التشغيل (الخطة + الخطوات live)
   / تشغيلاتي / أنا (إعدادات + ملاحظات).
   التوجيه بسيط بـ hash: #/new  #/runs  #/me  #/run/<id>
   ============================================================ */

(function () {
  const S = window.MunjizStore;
  const T = window.MunjizTools;
  const view = document.getElementById("view");
  const topbar = document.getElementById("topbar");
  const tabbar = document.getElementById("tabbar");
  const toastEl = document.getElementById("toast");
  const sheet = document.getElementById("sheet");
  const sheetTitle = document.getElementById("sheet-title");
  const sheetBody = document.getElementById("sheet-body");

  let active = null; // { runId, stop } — التشغيل الشغال دلوقتي
  let stickBottom = true;

  /* ---------------- أدوات صغيرة ---------------- */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { toastEl.hidden = true; }, 2400);
  }

  function fmtTime(ts) {
    if (!ts) return "";
    try {
      return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
        .format(new Date(ts));
    } catch (e) { return ""; }
  }

  function fmtSecs(ms) {
    if (!ms) return "";
    return ms < 1000 ? ms + "ms" : (ms / 1000).toFixed(1) + "ث";
  }

  const ICONS = {
    calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h2M14 12h2M8 16h2M14 16h2"/></svg>',
    js: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 4c-2 0-3 1-3 3v2c0 1-1 2-2 2 1 0 2 1 2 2v3c0 2 1 3 3 3M15 4c2 0 3 1 3 3v2c0 1 1 2 2 2-1 0-2 1-2 2v3c0 2-1 3-3 3"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    fetch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 3 2.6 14 0 17M12 3.5c-2.6 3-2.6 14 0 17"/></svg>',
    notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    finish: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4.5 12.5l5 5 10-11"/></svg>',
    run: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M7 4.5l12 7.5-12 7.5z"/></svg>'
  };

  function toolIcon(name) { return ICONS[name] || ICONS.run; }

  function statusPill(run) {
    if (run.status === "running") return '<span class="pill live"><span class="dot"></span>شغال</span>';
    if (run.status === "done") return '<span class="pill done"><span class="dot"></span>خلص</span>';
    if (run.status === "stopped") return '<span class="pill stopped"><span class="dot"></span>اتوقف</span>';
    return '<span class="pill err"><span class="dot"></span>مشكلة</span>';
  }

  /* ---------------- الشيت ---------------- */

  function openSheet(title, html) {
    sheetTitle.textContent = title;
    sheetBody.innerHTML = html;
    sheet.hidden = false;
  }
  function closeSheet() { sheet.hidden = true; }
  sheet.addEventListener("click", (e) => {
    if (e.target.closest("[data-close-sheet]")) closeSheet();
  });

  /* ---------------- الهيدر والتاب بار ---------------- */

  function setTopbar(html) { topbar.innerHTML = html; }

  function setTab(name) {
    tabbar.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === name);
    });
  }

  const BRAND_MARK =
    '<div class="brand-mark"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round">' +
    '<circle cx="12" cy="12" r="3.2" fill="#fff" stroke="none"/>' +
    '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>' +
    "</svg></div>";

  /* ---------------- شاشة: جديد ---------------- */

  const EXAMPLES = [
    "احسب 17% من 2450 وقولي الناتج",
    "ابحث عن أسعار الذهب النهاردة في مصر ولخّصها",
    "اعرف عدد سكان اليابان وأكبر 3 مدن فيها",
    "احسب الفرق بين 12 مارس و 4 يوليو",
    "خزّن في الملاحظات: مقابلة يوم الأحد 5 العصر"
  ];

  function renderNew() {
    setTab("new");
    setTopbar(
      '<div class="brand">' + BRAND_MARK +
      '<div><h1>منجز</h1><small>وكيلك الذكي — بيخطط وينفّذ</small></div></div>'
    );
    const toolsRow = T.names
      .map((n) => '<div class="tool-pill">' + toolIcon(n) + "<span>" + esc(T.TOOLS[n].label) + "</span></div>")
      .join("");

    view.innerHTML =
      '<section class="hero">' +
      "<h2>قول الهدف، و<span>منجز</span> يخلّصه خطوة خطوة</h2>" +
      "<p>بيكتب خطة، وينفّذها بأدوات حقيقية، وتشوف كل خطوة وهي بتحصل — بحث، حساب، كود، وملاحظات.</p>" +
      "</section>" +
      '<div class="goal-box">' +
      '<textarea id="goal" placeholder="اكتب هدفك هنا… مثال: اعرف سعر الدولار النهاردة واحسب 200 دولار بكام جنيه" maxlength="400"></textarea>' +
      '<div class="goal-foot"><span class="goal-count" id="goal-count">0 / 400</span>' +
      '<button class="btn-primary" id="start-btn">ابدأ التنفيذ</button></div>' +
      "</div>" +
      '<div class="section-title"><span>جرّب واحدة من دي</span></div>' +
      '<div class="chips">' + EXAMPLES.map((e) => '<button class="chip" data-example="' + esc(e) + '">' + esc(e) + "</button>").join("") + "</div>" +
      '<div class="section-title"><span>الأدوات اللي بيشتغل بيها</span></div>' +
      '<div class="tools-row">' + toolsRow + "</div>" +
      '<p class="foot-note">كل حاجة بتشتغل في المتصفح — مفيش حساب ولا سيرفر، وتشغيلاتك محفوظة على جهازك.<br>الموديل مجاني، فالرد ممكن ياخد من ثواني لحد نص دقيقة.</p>';

    const ta = document.getElementById("goal");
    const count = document.getElementById("goal-count");
    ta.addEventListener("input", () => {
      count.textContent = ta.value.length + " / 400";
    });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) startRun(ta.value);
    });
    document.getElementById("start-btn").addEventListener("click", () => startRun(ta.value));
    view.querySelectorAll("[data-example]").forEach((b) => {
      b.addEventListener("click", () => {
        ta.value = b.dataset.example;
        count.textContent = ta.value.length + " / 400";
        ta.focus();
      });
    });
  }

  /* ---------------- بدء تشغيل ---------------- */

  function startRun(goalText) {
    const goal = String(goalText || "").trim();
    if (goal.length < 4) { toast("اكتب هدف واضح الأول"); return; }
    if (active) { toast("فيه تشغيل شغال بالفعل"); return; }

    const started = window.MunjizAgent.start(goal, {
      onRun: (run) => { location.hash = "#/run/" + run.id; },
      onPlan: refreshRun,
      onStep: refreshRun,
      onStepDone: refreshRun,
      onAnswer: refreshRun,
      onEnd: () => { active = null; refreshRun(); }
    });
    active = { runId: started.run.id, stop: started.stop };
  }

  /* ---------------- شاشة: التشغيل ---------------- */

  function runStepHTML(step) {
    const tool = T.TOOLS[step.tool];
    const label = tool ? tool.label : step.tool;
    const argsText = step.tool === "clock" ? "" : JSON.stringify(step.args || {});
    const args = argsText && argsText !== "{}" ? '<div class="args">' + esc(argsText.slice(0, 220)) + "</div>" : "";
    const result = step.result
      ? '<div class="result" data-result>' + esc(step.result.slice(0, 1400)) + "</div>" +
        '<div class="result-actions"><button class="mini-btn" data-full="' + step.n + '">النتيجة كاملة</button></div>'
      : "";
    const statusClass = step.status === "running" ? "running" : step.status === "failed" ? "failed" : "done";
    const ms = step.status === "running" ? "" : fmtSecs(step.ms);

    return (
      '<article class="step ' + statusClass + '">' +
      '<div class="step-head">' +
      '<div class="step-num">' + (step.status === "done" ? "✓" : step.status === "failed" ? "!" : step.n) + "</div>" +
      '<span class="tool-badge">' + toolIcon(step.tool) + esc(label) + "</span>" +
      '<span class="spacer"></span>' +
      (step.status === "running"
        ? '<span class="dots"><i></i><i></i><i></i></span>'
        : '<span class="step-ms">' + esc(ms) + "</span>") +
      "</div>" +
      '<p class="thought">' + esc(step.thought || (tool ? tool.label : "")) + "</p>" +
      args +
      result +
      "</article>"
    );
  }

  function runBodyHTML(run) {
    const planBox = (run.plan && run.plan.length)
      ? '<div class="card" id="plan-box">' +
        '<div class="card-head"><h3>الخطة</h3><span class="spacer"></span>' +
        '<span class="pill">' + run.plan.length + " خطوات</span></div>" +
        (run.planThought ? '<p class="thought" style="margin-bottom:10px">' + esc(run.planThought) + "</p>" : "") +
        '<ol class="plan-steps">' +
        run.plan.map((s, i) =>
          '<li class="plan-step"><div class="plan-num">' + (i + 1) + "</div>" +
          '<div><div class="plan-text">' + esc(s.title) + '</div><div class="plan-tool">' + esc(s.tool) + "</div></div></li>"
        ).join("") +
        "</ol></div>"
      : "";

    const stepsBox = run.steps && run.steps.length
      ? '<div class="section-title"><span>الخطوات</span><span>' + run.steps.length + "</span></div>" +
        '<div class="timeline" id="steps">' + run.steps.map(runStepHTML).join("") + "</div>"
      : '<div id="steps"></div>';

    const running = run.status === "running";
    const lastStep = run.steps && run.steps[run.steps.length - 1];
    const thinking = running
      ? '<div class="thinking" id="thinking"><span class="dots"><i></i><i></i><i></i></span>' +
        "<span>" + (lastStep && lastStep.status === "running"
          ? "بينفّذ «" + esc((T.TOOLS[lastStep.tool] || {}).label || lastStep.tool) + "»…"
          : run.plan && run.plan.length ? "بيفكر في الخطوة الجاية…" : "بيخطّط للهدف…") + "</span></div>"
      : "";

    const answer = run.answer
      ? '<div class="answer"><h3>الجواب النهائي</h3><div class="answer-text">' +
        esc(run.answer).replace(/\n/g, "<br>") + "</div></div>"
      : "";

    const stopBar = running
      ? '<div style="margin-top:6px"><button class="btn-danger" id="stop-btn">إيقاف التشغيل</button></div>'
      : '<div style="display:flex;gap:8px;margin-top:6px">' +
        '<button class="btn-ghost" id="again-btn" style="flex:1">تشغيل تاني</button>' +
        '<button class="btn-ghost" id="new-btn" style="flex:1">هدف جديد</button></div>';
    return planBox + stepsBox + thinking + answer + stopBar +
      '<p class="foot-note">' + (run.model ? "الموديل: " + esc(run.model) + " · " : "") +
      "بدأ " + esc(fmtTime(run.createdAt)) + "</p>";
  }

  function renderRun(runId) {
    const run = S.getRun(runId);
    setTab("runs");
    if (!run) {
      setTopbar('<div class="brand">' + BRAND_MARK + "<div><h1>منجز</h1></div></div>");
      view.innerHTML = '<div class="empty">التشغيل ده مش موجود.<br><br><a class="btn-ghost" href="#/runs">رجوع لتشغيلاتي</a></div>';
      return;
    }
    setTopbar(
      '<a class="icon-btn" href="#/runs" aria-label="رجوع">→</a>' +
      '<div class="brand" style="flex:1;min-width:0"><div style="min-width:0">' +
      '<div class="goal-mini">' + esc(run.goal) + "</div>" +
      '<small>' + esc(fmtTime(run.createdAt)) + "</small></div></div>" +
      statusPill(run)
    );

    view.innerHTML = '<div id="run-body">' + runBodyHTML(run) + "</div>";
    wireRun(run);
    if (stickBottom) window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }

  function wireRun(run) {
    const body = document.getElementById("run-body");
    if (!body) return;

    const stop = document.getElementById("stop-btn");
    if (stop) {
      stop.addEventListener("click", () => {
        if (active && active.runId === run.id && active.stop) {
          active.stop();
          toast("بنوقف…");
        } else {
          toast("التشغيل ده مش شغال دلوقتي — جرّب «تشغيل تاني»");
        }
      });
    }
    const again = document.getElementById("again-btn");
    if (again) again.addEventListener("click", () => startRun(run.goal));
    const nb = document.getElementById("new-btn");
    if (nb) nb.addEventListener("click", () => { location.hash = "#/new"; });

    body.querySelectorAll("[data-full]").forEach((b) => {
      b.addEventListener("click", () => {
        const n = Number(b.dataset.full);
        const step = run.steps.find((s) => s.n === n);
        if (!step) return;
        openSheet(
          "نتيجة الخطوة " + n + " — " + ((T.TOOLS[step.tool] || {}).label || step.tool),
          '<div class="args">' + esc(JSON.stringify(step.args || {}, null, 1)) + "</div>" +
          '<div class="result tall" style="max-height:none">' + esc(step.result || "(مفيش نتيجة)") + "</div>"
        );
      });
    });
  }

  function refreshRun() {
    if (!location.hash.startsWith("#/run/")) return;
    renderRun(location.hash.slice(6));
  }

  // نثبّت على آخر الشاشة طول ما إحنا تحت
  window.addEventListener("scroll", () => {
    const nearBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
    stickBottom = nearBottom;
  }, { passive: true });

  /* ---------------- شاشة: تشغيلاتي ---------------- */

  function renderRuns() {
    setTab("runs");
    setTopbar(
      '<div class="brand">' + BRAND_MARK + '<div><h1>تشغيلاتي</h1><small>كل اللي منجز عمله</small></div></div>'
    );
    const runs = S.runs();
    if (!runs.length) {
      view.innerHTML = '<div class="empty">لسه مفيش تشغيلات.<br>ابدأ هدف من تبويب «جديد» وهتلاقيه هنا.</div>';
      return;
    }
    view.innerHTML =
      '<div class="section-title"><span>' + runs.length + " تشغيل</span>" +
      '<button class="mini-btn muted" id="clear-runs">مسح الكل</button></div>' +
      runs.map((r) =>
        '<a class="run-item" href="#/run/' + r.id + '">' +
        '<div class="run-icon">' + ICONS.run + "</div>" +
        '<div class="run-body"><div class="run-goal">' + esc(r.goal) + "</div>" +
        '<div class="run-meta">' + statusPill(r) + "<span>" + esc(fmtTime(r.createdAt)) + "</span>" +
        "<span>" + (r.steps ? r.steps.length : 0) + " خطوة</span></div></div>" +
        '<div class="run-chevron">‹</div></a>'
      ).join("");

    const clr = document.getElementById("clear-runs");
    if (clr) {
      clr.addEventListener("click", () => {
        openSheet("مسح كل التشغيلات؟",
          '<p class="thought">ده هيمسح كل التشغيلات المحفوظة على الجهاز، ومش هينفع نرجّعها.</p>' +
          '<button class="btn-danger" id="confirm-clear">امسح الكل</button>');
        document.getElementById("confirm-clear").addEventListener("click", () => {
          S.clearRuns();
          closeSheet();
          renderRuns();
          toast("اتمسحت");
        });
      });
    }
  }

  /* ---------------- شاشة: أنا ---------------- */

  function renderMe() {
    setTab("me");
    setTopbar('<div class="brand">' + BRAND_MARK + '<div><h1>أنا</h1><small>الإعدادات والملاحظات</small></div></div>');
    const s = S.settings();
    const notes = S.notes();

    view.innerHTML =
      '<div class="card">' +
      '<div class="card-head"><h3>جودة الردود</h3></div>' +
      '<div class="seg" id="quality-seg">' +
      '<button data-q="fast" class="' + (s.quality !== "high" ? "on" : "") + '">أسرع رد</button>' +
      '<button data-q="high" class="' + (s.quality === "high" ? "on" : "") + '">جودة أعلى</button>' +
      "</div>" +
      '<p class="hint" style="color:var(--dim);font-size:11.5px;margin-top:8px;line-height:1.7">«أسرع رد» بيستخدم موديل سريع، و«جودة أعلى» بيجرّب موديل أقوى شوية (أبطأ).</p>' +
      "</div>" +

      '<div class="card">' +
      '<div class="field"><label>أقصى عدد خطوات في التشغيل</label>' +
      '<select id="max-steps">' +
      [4, 6, 8, 10, 12].map((n) => '<option value="' + n + '"' + (Number(s.maxSteps) === n ? " selected" : "") + ">" + n + " خطوات</option>").join("") +
      "</select>" +
      '<p class="hint">كل خطوة نداء للموديل + تنفيذ أداة.</p></div>' +
      "</div>" +

      '<div class="card">' +
      '<div class="card-head"><h3>ملاحظاتي</h3><span class="spacer"></span>' +
      (notes.length ? '<button class="mini-btn muted" id="clear-notes">مسح</button>' : "") + "</div>" +
      (notes.length
        ? notes.slice(0, 12).map((n) =>
            '<div class="note-item">' + esc(n.text) + "<time>" + esc(fmtTime(n.at)) + "</time></div>"
          ).join("")
        : '<p class="hint">لسه فاضية. أداة «ملاحظات» بتسجّل هنا لما تطلب منها في هدف.</p>') +
      "</div>" +

      '<div class="card">' +
      '<div class="card-head"><h3>مفتاحك الخاص (اختياري)</h3></div>' +
      '<div class="field"><label>عنوان الـ API</label>' +
      '<input id="api-base" placeholder="https://api.openai.com/v1" value="' + esc(s.apiBase) + '" dir="ltr"></div>' +
      '<div class="field"><label>المفتاح</label>' +
      '<input id="api-key" type="password" placeholder="sk-..." value="' + esc(s.apiKey) + '" dir="ltr"></div>' +
      '<div class="field"><label>اسم الموديل</label>' +
      '<input id="api-model" placeholder="gpt-4o-mini" value="' + esc(s.apiModel) + '" dir="ltr"></div>' +
      '<p class="hint">لو حطيت مفتاحك، منجز هيستخدمه الأول بدل الموديل المجاني. المفتاح بيتحفظ على جهازك بس.</p>' +
      '<button class="btn-ghost" id="save-api" style="margin-top:6px">حفظ</button>' +
      "</div>" +

      '<p class="foot-note">منجز — نسخة 1.0<br>واجهة عربية، تشغيل في المتصفح، مفيش حسابات ولا تتبّع.</p>';

    view.querySelectorAll("#quality-seg button").forEach((b) => {
      b.addEventListener("click", () => {
        S.setSettings({ quality: b.dataset.q });
        renderMe();
      });
    });
    document.getElementById("max-steps").addEventListener("change", (e) => {
      S.setSettings({ maxSteps: Number(e.target.value) });
      toast("اتحفظ");
    });
    const cn = document.getElementById("clear-notes");
    if (cn) cn.addEventListener("click", () => { S.clearNotes(); renderMe(); toast("الملاحظات اتمسحت"); });
    document.getElementById("save-api").addEventListener("click", () => {
      S.setSettings({
        apiBase: document.getElementById("api-base").value.trim(),
        apiKey: document.getElementById("api-key").value.trim(),
        apiModel: document.getElementById("api-model").value.trim()
      });
      toast("اتحفظ");
    });
  }

  /* ---------------- التوجيه ---------------- */

  function route() {
    const hash = location.hash || "#/new";
    if (hash.startsWith("#/run/")) {
      renderRun(hash.slice(6));
      return;
    }
    if (hash.startsWith("#/runs")) { renderRuns(); return; }
    if (hash.startsWith("#/me")) { renderMe(); return; }
    renderNew();
  }

  window.addEventListener("hashchange", () => { stickBottom = true; route(); });

  // لو الصفحة اتقفلت وسط تشغيل، بنعلّم التشغيل القديم إنه اتقطع
  (function markStaleRuns() {
    S.runs().forEach((r) => {
      if (r.status === "running") {
        S.updateRun(r.id, {
          status: "stopped",
          answer: r.answer || "التشغيل ده اتقطع (اتقفل الصفحة في النص). جرّب تشغيل تاني.",
          finishedAt: r.finishedAt || Date.now()
        });
      }
    });
  })();

  route();
})();
