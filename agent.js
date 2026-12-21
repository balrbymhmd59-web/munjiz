/* ============================================================
   منجز — حلقة التنفيذ (نسخة سريعة)
   ------------------------------------------------------------
   الفكرة: أقل عدد نداءات للموديل.
     1) نداء واحد يجيب الخطة (خطوة لـ3) — أو جواب مباشر لو
        الهدف مش محتاج أدوات.
     2) الخطوات بتتنفّذ على طول من غير نداء موديل لكل خطوة.
     3) نداء واحد بس للجواب النهائي، وبيتكتب بالستريمنج.
   لو خطوة فشلت، ساعتها بس بنداء الموديل عشان يعدّل.
   ============================================================ */

(function () {
  const S = () => window.MunjizStore;

  function persist(run) { S().updateRun(run.id, {}); }

  function start(goal, hooks) {
    const store = S();
    const run = store.newRun(String(goal || "").trim());
    const ac = new AbortController();
    const ctrl = { stopped: false, signal: ac.signal, abort() { ctrl.stopped = true; try { ac.abort(); } catch (e) {} } };
    const H = hooks || {};
    const emit = (name, a, b) => { try { if (H[name]) H[name](a, b); } catch (e) {} };
    const t0 = Date.now();

    (async function loop() {
      emit("onRun", run);
      try {
        /* ---------- 1) الخطة ---------- */
        const plan = await window.MunjizLLM.plan(run.goal, ctrl);
        if (ctrl.stopped) throw new Error("stopped");
        run.model = plan.model || "";

        // نحترم إعداد «أقصى عدد خطوات» من الإعدادات
        const cap = Math.max(1, Math.min(8, Number(store.settings().maxSteps) || 4));
        run.plan = plan.steps.slice(0, cap);
        persist(run);
        emit("onPlan", run);

        /* ---------- 2) تنفيذ الخطوات ---------- */
        const runStep = async (stepDef) => {
          // حماية الأرقام: لو خطوة حساب بعد بحث، لازم أرقامها تكون من النتائج
          if (stepDef.tool === "calc" && run.steps.some((x) => x.ok && (x.tool === "search" || x.tool === "fetch"))) {
            const expr = String((stepDef.args || {}).expression || "");
            const nums = (expr.match(/\d+(?:\.\d+)?/g) || []).filter((n) => Number(n) > 1);
            // أي رقم في التعبير مش موجود في الهدف نفسه = رقم محتاج تأكيد من النتائج
            const missing = nums.filter((n) => !run.goal.includes(n));
            if (missing.length) {
              const fixed = await window.MunjizLLM.fixCalc(
                { goal: run.goal, plan: run.plan, steps: run.steps }, stepDef, ctrl
              );
              if (fixed) {
                stepDef.args = Object.assign({}, stepDef.args, { expression: fixed });
              } else {
                // مفيش رقم مؤكد في النتائج → مننفّذش حساب على رقم مخترع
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
          persist(run);
          emit("onStep", run, step);

          const st = Date.now();
          const res = stepDef._ungrounded
            ? { ok: false, text: "لم أجد في نتائج البحث رقمًا مؤكدًا للحساب، فلم أنفّذ الحساب على رقم مخترع." }
            : await window.MunjizTools.run(stepDef.tool, stepDef.args || {});
          step.ms = Date.now() - st;
          step.ok = !!res.ok;
          step.result = String(res.text || "");
          step.status = res.ok ? "done" : "failed";
          persist(run);
          emit("onStepDone", run, step);
          return step;
        };

        let adaptations = 0;
        for (const stepDef of run.plan) {
          if (ctrl.stopped) throw new Error("stopped");
          const done = await runStep(stepDef);

          // تعديل واحد بس لكل خطوة فاشلة، وبحد أقصى تعديلين في التشغيلة
          if (!done.ok && adaptations < 2) {
            adaptations++;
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
            { goal: run.goal, plan: run.plan, steps: run.steps },
            ctrl,
            (chunk, full) => emit("onAnswerDelta", run, full),
            () => emit("onAnswerReset", run)
          );
          run.answer = res.text;
        }

        run.status = ctrl.stopped ? "stopped" : "done";
        if (ctrl.stopped && !run.answer) run.answer = "تم إيقاف التشغيل.";
        run.totalMs = Date.now() - t0;
        run.finishedAt = Date.now();
        persist(run);
        emit("onEnd", run);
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
        persist(run);
        emit("onEnd", run);
      }
    })();

    return { run: run, stop: ctrl.abort };
  }

  function friendlyError(e) {
    if (e && e.userMessage) return e.userMessage;
    const msg = String((e && e.message) || e || "");
    if (/plan_failed|answer_failed|HTTP 429|all_models/i.test(msg)) {
      return "النموذج المجاني لا يستجيب الآن، ربما بلغنا حد الاستخدام في الساعة. انتظر دقيقة ثم أعد المحاولة.";
    }
    return "حدث خطأ أثناء التشغيل: " + msg.slice(0, 120);
  }

  window.MunjizAgent = { start: start };
})();
