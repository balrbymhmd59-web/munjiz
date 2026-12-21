/* ============================================================
   منجز — حلقة التنفيذ (الوكيل)
   ------------------------------------------------------------
   الوكيل بيشتغل كده:
     1) ياخد الهدف → يطلب خطة قصيرة من الموديل.
     2) لكل خطوة: يسأل الموديل «الخطوة الجاية إيه؟» → الموديل
        بيختار أداة ومدخلات → بننفّذها → النتيجة ترجع للسياق.
     3) لما الموديل ينده finish → بنعرض الجواب النهائي.
   كل خطوة بتتبعت للواجهة لحظة ما تحصل (hooks)، والمستخدم يقدر
   يوقف التشغيل في أي لحظة.
   ============================================================ */

(function () {
  const S = () => window.MunjizStore;

  function persist(run) {
    S().updateRun(run.id, {}); // نفس المرجع محفوظ، والنداء بيحفظ الحالة
  }

  /**
   * يبدأ تشغيل جديد.
   * @param {string} goal هدف المستخدم
   * @param {object} hooks { onRun, onPlan, onStep, onStepDone, onAnswer, onEnd }
   * @returns {{run:object, stop:function}}
   */
  function start(goal, hooks) {
    const store = S();
    const run = store.newRun(String(goal || "").trim());
    const ac = new AbortController();
    const ctrl = {
      stopped: false,
      signal: ac.signal,
      abort() { ctrl.stopped = true; try { ac.abort(); } catch (e) {} }
    };
    const H = hooks || {};
    const emit = (name, a, b) => { try { if (H[name]) H[name](a, b); } catch (e) {} };

    (async function loop() {
      emit("onRun", run);
      const maxSteps = Math.max(1, Math.min(12, Number(store.settings().maxSteps) || 8));

      try {
        /* ---------- 1) الخطة ---------- */
        const plan = await window.MunjizLLM.plan(run.goal, ctrl);
        if (ctrl.stopped) throw new Error("stopped");
        run.plan = plan.steps;
        run.planThought = plan.thought || "";
        run.model = plan.model || "";
        persist(run);
        emit("onPlan", run);

        /* ---------- 2) تنفيذ الخطوات ---------- */
        let consecutiveFails = 0;
        const seen = new Map();

        for (let i = 0; i < maxSteps; i++) {
          if (ctrl.stopped) throw new Error("stopped");

          const decision = await window.MunjizLLM.decide(
            { goal: run.goal, plan: run.plan, steps: run.steps },
            ctrl
          );
          if (ctrl.stopped) throw new Error("stopped");

          // خلص؟ سلّم الجواب
          if (decision.tool === "finish") {
            run.answer = String(decision.args.answer || "").trim();
            persist(run);
            emit("onAnswer", run);
            break;
          }

          // حماية من التكرار: نفس الأداة بنفس المدخلات 3 مرات → نخلّص
          const key = decision.tool + "|" + JSON.stringify(decision.args || {});
          const seenCount = (seen.get(key) || 0) + 1;
          seen.set(key, seenCount);
          if (seenCount > 2) {
            run.answer = await window.MunjizLLM.forceFinish(
              { goal: run.goal, plan: run.plan, steps: run.steps }, ctrl
            );
            persist(run);
            emit("onAnswer", run);
            break;
          }

          // نضيف الخطوة وهي شغالة
          const step = {
            n: run.steps.length + 1,
            thought: decision.thought,
            tool: decision.tool,
            args: decision.args || {},
            status: "running",
            result: "",
            ok: false,
            ms: 0,
            at: Date.now(),
            model: decision.model || ""
          };
          run.steps.push(step);
          persist(run);
          emit("onStep", run, step);

          // تنفيذ الأداة
          const t0 = Date.now();
          const res = await window.MunjizTools.run(decision.tool, decision.args || {});
          step.ms = Date.now() - t0;
          step.ok = !!res.ok;
          step.result = String(res.text || "");
          step.status = res.ok ? "done" : "failed";
          consecutiveFails = res.ok ? 0 : consecutiveFails + 1;
          persist(run);
          emit("onStepDone", run, step);

          if (ctrl.stopped) throw new Error("stopped");

          // لو فشل 3 مرات ورا بعض، نوقف بلطف بجواب
          if (consecutiveFails >= 3) {
            run.answer = await window.MunjizLLM.forceFinish(
              { goal: run.goal, plan: run.plan, steps: run.steps }, ctrl
            );
            persist(run);
            emit("onAnswer", run);
            break;
          }
        }

        /* ---------- 3) لو خلصت الخطوات بدون جواب ---------- */
        if (!run.answer && !ctrl.stopped) {
          run.answer = await window.MunjizLLM.forceFinish(
            { goal: run.goal, plan: run.plan, steps: run.steps }, ctrl
          );
          emit("onAnswer", run);
        }

        run.status = ctrl.stopped ? "stopped" : "done";
        if (ctrl.stopped && !run.answer) run.answer = "وقفت التشغيل. اللي اتنفّذ لحد دلوقتي محفوظ فوق.";
        run.finishedAt = Date.now();
        persist(run);
        emit("onEnd", run);
      } catch (e) {
        if (String(e && e.message) === "stopped" || ctrl.stopped) {
          run.status = "stopped";
          if (!run.answer) run.answer = "وقفت التشغيل. اللي اتنفّذ لحد دلوقتي محفوظ فوق.";
        } else {
          run.status = "error";
          run.error = friendlyError(e);
          if (!run.answer) run.answer = run.error;
        }
        run.finishedAt = Date.now();
        persist(run);
        emit("onEnd", run);
      }
    })();

    return { run: run, stop: ctrl.abort };
  }

  function friendlyError(e) {
    const msg = String((e && e.message) || e || "");
    if (msg === "plan_failed" || msg === "all_models_failed" || msg === "decide_failed") {
      return "الموديل المجاني مش رادّ دلوقتي (يمكن وصلنا لحد الاستخدام في الساعة). استنى دقيقة وجرّب تاني — الشغل اللي اتعمل محفوظ.";
    }
    return "حصلت مشكلة في التشغيل: " + msg;
  }

  window.MunjizAgent = { start: start };
})();
