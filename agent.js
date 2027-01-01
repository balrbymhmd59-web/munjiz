/* ============================================================
   Aeon — حلقة التنفيذ (نسخة 5: مرفقات + وضع برمجة + خلفية)
   ------------------------------------------------------------
   ثلاثة مسارات:
     1) مرفقات (صورة/ملف): جواب مباشر عن المرفق، بلا خطة ولا أدوات.
     2) وضع البرمجة: جواب مباشر بكود، بلا أدوات.
     2ب) وضع المعاينة الحية: صفحة HTML كاملة تتعرض في إطار معزول.
     3) الهدف العادي: خطة (خطوة لـ5) → تنفيذ الخطوات، والمستقلة
        منها بالتوازي → جواب نهائي بالستريمنج.
   بعد كل جواب (غير البرمجة) بيتحدّث ملف الذاكرة في الخلفية.

   جديد في النسخة 5: «الاستكمال». كل تشغيل بيتحفظ أولًا بأول
   (answerDraft + الخطوات). لو الصفحة اتجمّدت أو قُتلت، resume()
   بيكمّل من آخر خطوة بدل ما يبدأ من الأول.
   ============================================================ */

(function () {
  const S = () => window.MunjizStore;

  /**
   * launch(run, opts, isResume)
   *   يشغّل الحلقة على تشغيل موجود (جديد أو متوقّف).
   */
  function launch(run, opts, isResume) {
    const o = opts || {};
    const H = o.hooks || {};
    const store = S();
    const ac = new AbortController();
    const ctrl = { stopped: false, signal: ac.signal, abort() { ctrl.stopped = true; try { ac.abort(); } catch (e) {} } };
    const emit = (name, a, b) => { try { if (H[name]) H[name](a, b); } catch (e) {} };
    const t0 = Date.now() - (Number(run.totalMs) || 0);

    const save = (patch) => {
      const p = Object.assign({}, patch || {}, { updatedAt: Date.now() });
      return store.updateRun(run.id, p);
    };

    // حفظ الجواب أولًا بأول — مش كل حرف، مرة كل ثانية وشوية
    let lastSave = 0;
    const saveDraft = (full, force) => {
      const now = Date.now();
      if (!force && now - lastSave < 1200) return;
      lastSave = now;
      save({ answerDraft: String(full || "") });
    };
    const delta = (chunk, full) => { saveDraft(full); emit("onAnswerDelta", run, full); };

    (async function loop() {
      run.status = "running";
      run.error = "";
      save({ status: "running", error: "" });
      emit("onRun", run);
      try {
        // سياق المشروع (لو المحادثة تابعة لمشروع) يجي قبل الذاكرة عشان يفضل في أول السياق
        const projCtx = store.contextFor ? store.contextFor(run.chatId) : [];
        const memory = projCtx.concat(store.memory().map((m) => m.text)).slice(0, 20);
        // تاريخ المحادثة حرفيًا: أدوار سابقة مكتملة في نفس المحادثة،
        // أو ما أرسله التطبيق صراحة (مسار الخادم).
        let history = Array.isArray(o.history) ? o.history : [];
        if (!history.length && store.chatRuns && run.chatId) {
          history = store.chatRuns(run.chatId)
            .filter((r) => r.id !== run.id && r.answer && r.status !== "running")
            .slice(-6)
            .map((r) => ({ goal: r.goal, answer: r.answer }));
        }
        const direct = run.mode === "code" || run.mode === "artifact" || (run.attachments || []).length;

        const smallTalk = !direct && window.MunjizLLM.isSimpleChat && window.MunjizLLM.isSimpleChat(run.goal);

        if (direct) {
          /* ---------- مسار مباشر: مرفقات أو برمجة ---------- */
          emit("onAnswerStart", run);
          const res = run.mode === "artifact"
            ? await window.MunjizLLM.artifactAnswer(
                { goal: run.goal, memory: memory }, ctrl,
                delta, () => emit("onAnswerReset", run))
            : run.mode === "code"
            ? await window.MunjizLLM.codeAnswer(
                { goal: run.goal, code: run.code, lang: run.lang, extra: run.note }, ctrl,
                delta)
            : await window.MunjizLLM.answerWithAttachments(
                { goal: run.goal, attachments: run.attachments }, ctrl,
                delta);
          run.answer = res.text;
          run.model = res.model;
          saveDraft(run.answer, true);
        } else if (smallTalk) {
          /* ---------- تحية أو شكر: رد مباشر بلا خطة ولا أدوات ---------- */
          emit("onAnswerStart", run);
          const res = await window.MunjizLLM.chatReply(
            { goal: run.goal, memory: memory, history: history }, ctrl, delta,
            () => emit("onAnswerReset", run));
          run.answer = res.text;
          run.model = res.model;
          saveDraft(run.answer, true);
        } else {
          /* ---------- 1) الخطة (تتخطّى لو بنكمّل) ---------- */
          if (!(isResume && run.plan && run.plan.length)) {
            const plan = await window.MunjizLLM.plan(run.goal, ctrl, memory, history);
            if (ctrl.stopped) throw new Error("stopped");
            run.model = plan.model || "";

            const cap = Math.max(1, Math.min(8, Number(store.settings().maxSteps) || 6));
            run.plan = plan.steps.slice(0, cap);
            run.steps = [];
            save({ plan: run.plan, steps: run.steps, model: run.model });
            emit("onPlan", run);
          } else {
            // نكمّل: أي خطوة كانت شغالة وقت التوقف تتشال عشان تتعاد
            const arr = (run.steps || []).slice();
            while (arr.length && arr[arr.length - 1].status === "running") arr.pop();
            run.steps = arr;
            save({ steps: run.steps });
          }

          /* ---------- 2) تنفيذ الخطوات ---------- */
          const runStep = async (stepDef) => {
            // حماية الأرقام: لو خطوة حساب بعد بحث، لازم أرقامها تكون من النتائج
            if (stepDef.tool === "calc" && run.steps.some((x) => x.ok && (x.tool === "search" || x.tool === "fetch"))) {
              const expr = String((stepDef.args || {}).expression || "");
              const nums = (expr.match(/\d+(?:\.\d+)?/g) || []).filter((n) => Number(n) > 1);
              const missing = nums.filter((n) => !run.goal.includes(n));
              if (missing.length) {
                const fixed = await window.MunjizLLM.fixCalc(
                  { goal: run.goal, plan: run.plan, steps: run.steps }, stepDef, ctrl
                );
                if (fixed) {
                  stepDef.args = Object.assign({}, stepDef.args, { expression: fixed });
                } else {
                  stepDef.args = Object.assign({}, stepDef.args, { expression: "" });
                  stepDef._ungrounded = true;
                }
              }
            }

            const step = {
              n: run.steps.length + 1,
              title: stepDef.title,
              thought: window.MunjizTools.describe(stepDef.tool, stepDef.args),
              tool: stepDef.tool,
              args: stepDef.args || {},
              status: "running",
              result: "",
              ok: false,
              ms: 0
            };
            run.steps.push(step);
            save({ steps: run.steps });
            emit("onStep", run, step);

            const st = Date.now();
            const res = stepDef._ungrounded
              ? { ok: false, text: "لم أجد في نتائج البحث رقمًا مؤكدًا للحساب، فلم أنفّذ الحساب على رقم مخترع." }
              : await window.MunjizTools.run(stepDef.tool, stepDef.args || {});
            step.ms = Date.now() - st;
            step.ok = !!res.ok;
            step.result = String(res.text || "");
            step.status = res.ok ? "done" : "failed";
            save({ steps: run.steps });
            emit("onStepDone", run, step);
            return step;
          };

          let adaptations = Number(run.adaptations) || 0;
          const steps = run.plan;
          let i = Math.min((run.steps || []).length, steps.length);
          while (i < steps.length) {
            if (ctrl.stopped) throw new Error("stopped");

            const group = [steps[i]];
            if (steps[i].parallel) {
              let j = i + 1;
              while (j < steps.length && steps[j].parallel) { group.push(steps[j]); j++; }
            }

            let done;
            if (group.length === 1) {
              done = await runStep(group[0]);
            } else {
              const results = await Promise.all(group.map((s) => runStep(s)));
              done = results.find((r) => !r.ok) || results[results.length - 1];
            }
            i += group.length;

            if (done && !done.ok && adaptations < 2) {
              adaptations++;
              run.adaptations = adaptations;
              save({ adaptations: adaptations });
              const fix = await window.MunjizLLM.adapt(
                { goal: run.goal, plan: run.plan, steps: run.steps, failed: { tool: done.tool, args: done.args, error: done.result } },
                ctrl
              );
              if (fix && fix.tool === "finish") {
                run.answer = String(fix.args.answer || "").trim();
                break;
              }
              if (fix) await runStep({ title: window.MunjizTools.TOOLS[fix.tool].label, tool: fix.tool, args: fix.args });
            }
          }

          /* ---------- 3) الجواب النهائي ---------- */
          if (!run.answer && !ctrl.stopped) {
            emit("onAnswerStart", run);
            const res = await window.MunjizLLM.answer(
              { goal: run.goal, plan: run.plan, steps: run.steps, memory: memory, history: history },
              ctrl,
              delta,
              () => emit("onAnswerReset", run)
            );
            run.answer = res.text;
          }
        }

        // معاينة حية: نحوّل أي صفحة كاملة في الجواب إلى معاينة قابلة للتشغيل
        try {
          const art = window.MunjizArt && window.MunjizArt.capture(run);
          if (art) run.artifact = art.id;
        } catch (e) {}

        run.status = ctrl.stopped ? "stopped" : "done";
        if (ctrl.stopped && !run.answer) run.answer = "تم إيقاف التشغيل.";
        run.totalMs = Date.now() - t0;
        run.finishedAt = Date.now();
        save({ status: run.status, answer: run.answer, artifact: run.artifact, totalMs: run.totalMs, finishedAt: run.finishedAt, answerDraft: "" });
        emit("onEnd", run);

        /* ---------- 4) الذاكرة (في الخلفية) ---------- */
        if (run.status === "done" && run.answer && run.mode !== "code" && !smallTalk && window.MunjizLLM.extractMemory) {
          setTimeout(() => {
            window.MunjizLLM.extractMemory(run.goal, run.answer, memory)
              .then((facts) => {
                (facts || []).forEach((f) => S().addMemory(f));
                if (facts && facts.length && H.onMemory) H.onMemory(facts);
              })
              .catch(() => {});
          }, 50);
        }
      } catch (e) {
        if (String(e && e.message) === "stopped" || ctrl.stopped) {
          run.status = "stopped";
          if (!run.answer) run.answer = "تم إيقاف التشغيل.";
        } else {
          run.status = "error";
          run.answer = friendlyError(e);
        }
        run.totalMs = Date.now() - t0;
        run.finishedAt = Date.now();
        save({ status: run.status, answer: run.answer, totalMs: run.totalMs, finishedAt: run.finishedAt, answerDraft: "" });
        emit("onEnd", run);
      }
    })();

    return { run: run, stop: ctrl.abort };
  }

  /**
   * start(goal, opts)
   *   opts.chatId        — المحادثة
   *   opts.attachments   — مرفقات [{id,name,kind,text,dataUrl,size}]
   *   opts.mode          — "code" لوضع البرمجة
   *   opts.code / lang / extra — بيانات وضع البرمجة
   *   opts.hooks         — onRun, onPlan, onStep, onStepDone, onAnswerStart,
   *                        onAnswerDelta, onAnswerReset, onEnd, onMemory
   */
  function start(goal, opts) {
    const o = opts || {};
    const store = S();
    const extra = {
      attachments: Array.isArray(o.attachments) ? o.attachments : [],
      mode: o.mode || "",
      code: o.code || "",
      lang: o.lang || "",
      note: o.extra || ""
    };
    const run = store.newRun(String(goal || "").trim(), o.chatId || null, extra);
    return launch(run, o, false);
  }

  /**
   * resume(run, opts) — يكمّل تشغيل اتقطع (خلفية/إغلاق/قتل النظام)
   * بيكمّل من آخر خطوة خلصت، ولو الخطة لسه موجودة ما يعيدهاش.
   */
  function resume(run, opts) {
    if (!run) return null;
    const store = S();
    const fresh = store.getRun(run.id) || run;
    if (fresh.status === "running") return { run: fresh, stop: function () {} };
    return launch(fresh, opts || {}, true);
  }

  function friendlyError(e) {
    if (e && e.userMessage) return e.userMessage;
    const msg = String((e && e.message) || e || "");
    if (/attach_failed/i.test(msg)) {
      return "تعذّر قراءة المرفق. حاول بصورة أوضح أو ملفًا أصغر، أو ألصق النص في الرسالة.";
    }
    if (/artifact_failed/i.test(msg)) {
      return "تعذّر بناء المعاينة الآن. أعد المحاولة بعد لحظات، أو اطلب صفحة أبسط.";
    }
    if (/code_failed/i.test(msg)) {
      return "تعذّر الحصول على جواب الآن. أعد المحاولة بعد لحظات.";
    }
    if (/plan_failed|answer_failed|HTTP 429|all_models/i.test(msg)) {
      return "النموذج المجاني لا يستجيب الآن، ربما بلغنا حد الاستخدام في الساعة. انتظر دقيقة ثم أعد المحاولة.";
    }
    if (/aborted|network|Failed to fetch|Load failed/i.test(msg)) {
      return "انقطع الاتصال أثناء الرد. اضغط «أكمل من حيث توقّف» وسأكمل.";
    }
    return "حدث خطأ أثناء التشغيل: " + msg.slice(0, 120);
  }

  window.MunjizAgent = { start: start, resume: resume };
})();
