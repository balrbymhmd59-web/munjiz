/* ============================================================
   منجز — التخزين المحلي
   كل حاجة بتتحفظ في متصفح المستخدم (localStorage):
   الإعدادات، التشغيلات (الهدف + الخطة + الخطوات + الجواب)، والملاحظات.
   مفيش سيرفر ومفيش حساب — الخصوصية هنا بالتصميم.
   ============================================================ */

(function () {
  const KEY = "munjiz.v1";
  const MAX_RUNS = 30; // أقصى عدد تشغيلات محفوظة (الأقدم بيتمسح)

  const defaults = () => ({
    settings: {
      quality: "fast",     // fast = أسرع | high = أدق (أبطأ قليلًا)
      theme: "light",      // light | dark
      maxSteps: 8,         // أقصى عدد خطوات في التشغيلة
      apiBase: "",         // اختياري: مفتاحك الخاص (OpenAI-compatible)
      apiKey: "",
      apiModel: ""
    },
    runs: [],
    notes: []              // ملاحظات الأداة notes
  });

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const saved = JSON.parse(raw);
      const base = defaults();
      return {
        settings: Object.assign(base.settings, saved.settings || {}),
        runs: Array.isArray(saved.runs) ? saved.runs : [],
        notes: Array.isArray(saved.notes) ? saved.notes : []
      };
    } catch (e) {
      return defaults();
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      // التخزين ممكن يمتلئ أو يكون مقفول — التطبيق بيكمل عادي
    }
  }

  function uid() {
    return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  const Store = {
    settings: () => state.settings,
    setSettings(patch) {
      Object.assign(state.settings, patch || {});
      save();
    },

    runs: () => state.runs,
    getRun(id) {
      return state.runs.find((r) => r.id === id) || null;
    },
    newRun(goal) {
      const run = {
        id: uid(),
        goal: goal,
        status: "running",
        plan: [],
        planThought: "",
        steps: [],
        answer: "",
        error: "",
        model: "",
        createdAt: Date.now(),
        finishedAt: 0
      };
      state.runs.unshift(run);
      if (state.runs.length > MAX_RUNS) state.runs.length = MAX_RUNS;
      save();
      return run;
    },
    updateRun(id, patch) {
      const run = Store.getRun(id);
      if (!run) return null;
      Object.assign(run, patch);
      save();
      return run;
    },
    deleteRun(id) {
      state.runs = state.runs.filter((r) => r.id !== id);
      save();
    },
    clearRuns() {
      state.runs = [];
      save();
    },

    notes: () => state.notes,
    addNote(text) {
      const t = String(text || "").trim();
      if (!t) return;
      state.notes.unshift({ text: t, at: Date.now() });
      if (state.notes.length > 100) state.notes.length = 100;
      save();
    },
    clearNotes() {
      state.notes = [];
      save();
    }
  };

  window.MunjizStore = Store;
  if (typeof module !== "undefined") module.exports = Store;
})();
