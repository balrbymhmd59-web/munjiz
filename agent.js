/* ============================================================
   منجز — حلقة التنفيذ (نسخة 3: مهام متعددة + ذاكرة)
   ------------------------------------------------------------
   الفكرة: أقل عدد نداءات للموديل.
     1) نداء واحد يجيب الخطة (خطوة لـ5) — أو جواب مباشر لو
        الهدف مش محتاج أدوات.
     2) الخطوات المستقلة (اللي المخطِّط علّمها parallel) بتتنفّذ
        مع بعض في نفس الوقت؛ وغيرها بالترتيب.
     3) نداء واحد بس للجواب النهائي، وبيتكتب بالستريمنج.
     4) بعد الجواب: نداء صغير يحدّث الذاكرة (حقائق ثابتة عن المستخدم).
   لو خطوة فشلت، ساعتها بس بنداء الموديل عشان يعدّل.
   ============================================================ */

(function () {
  const S = () => window.MunjizStore;

  function persist(run) { S().updateRun(run.id, {}); }

  /**
   * start(goal, opts)
   *   opts.chatId  — المحادثة اللي الدور بيروح لها
   *   opts.hooks   — onRun, onPlan, onStep, onStepDone, onAnswerStart,
   *                  onAnswerDelta, onAnswerReset, onEnd
   */
  function start(goal, opts) {
    const o = opts || {};
    const H = o.hooks || {};
    const store = S();
    const run = store.newRun(String(goal || "").trim(), o.chatId || null);
    const ac = new AbortController();
    const ctrl = { stopped: false, signal: ac.signal, abort() { ctrl.stopped = true; try { ac.abort(); } catch (e) {} } };
    const emit = (name, a, b) => { try { if (H[name]) H[name](a, b); } catch (e) {} };
    const t0 = Date.now();

    (async function loop() {
      emit("onRun", run);
      try {
        /* ---------- 1) الخطة (بذاكرة المستخدم) ---------- */
        const memory = store.memory().map((m) => m.text).slice(0, 20);
        const plan = await window.MunjizLLM.plan(run.goal, ctrl, memory);
        if (ctrl.stopped) throw new Error("stopped");
        run.model = plan.model || "";

        const cap = Math.max(1, Math.min(8, Number(store.settings().maxSteps) || 6));
        run.plan = plan.steps.slice(0, cap);
        persist(run);
        emit("onPlan", run);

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
        const steps = run.plan;
        let i = 0;
        while (i < steps.length) {
          if (ctrl.stopped) throw new Error("stopped");

          // نجمع مع بعض الخطوات المتتالية اللي المخطِّط قال إنها مستقلة
          const group = [steps[i]];
          if (steps[i].parallel) {
            let j = i + 1;
            while (j < steps.length && steps[j].parallel) { group.push(steps[j]); j++; }
          }

          let done;
          if (group.length === 1) {
            done = await runStep(group[0]);
          } else {
            // بالتوازي: كل الخطوات المستقلة في نفس اللحظة
            const results = await Promise.all(group.map((s) => runStep(s)));
            done = results.find((r) => !r.ok) || results[results.length - 1];
          }
          i += group.length;

          // تعديل واحد بس لكل خطوة فاشلة، وبحد أقصى تعديلين في الدور
          if (done && !done.ok && adaptations < 2) {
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
            { goal: run.goal, plan: run.plan, steps: run.steps, memory: memory },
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

        /* ---------- 4) الذاكرة (في الخلفية، مش بتأخّر الرد) ---------- */
        if (run.status === "done" && run.answer && window.MunjizLLM.extractMemory) {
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
