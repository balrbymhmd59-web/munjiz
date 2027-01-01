/* ============================================================
   Aeon — التخزين المحلي (نسخة 2: محادثات + ذاكرة)
   ------------------------------------------------------------
   كل حاجة بتتحفظ في متصفح المستخدم (localStorage):
     • الإعدادات
     • المحادثات: كل محادثة فيها رسائل/أدوار (turns)، وكل دور
       مربوط بتشغيل (run) فيه الهدف والخطوات والجواب.
     • الذاكرة: حقائق ثابتة عن المستخدم بتُستخدم في كل محادثة.
     • الملاحظات.
   مفيش سيرفر ومفيش حساب — الخصوصية هنا بالتصميم، ولذلك
   فيه تصدير/استيراد كامل للبيانات (نسخة احتياطية).
   ============================================================ */

(function () {
  const KEY_BASE = "munjiz.v2";       // بيانات «بدون حساب»
  const OLD_KEY = "munjiz.v1";
  const REG_KEY = "munjiz.accounts";  // سجل الحسابات على هذا الجهاز

  let currentUid = "";
  let applyingRemote = false;

  function keyFor(uid) { return uid ? KEY_BASE + "@" + uid : KEY_BASE; }

  function loadRegistry() {
    try {
      const raw = localStorage.getItem(REG_KEY);
      const r = raw ? JSON.parse(raw) : {};
      return { current: r.current || "", ever: !!r.ever, list: Array.isArray(r.list) ? r.list : [] };
    } catch (e) { return { current: "", ever: false, list: [] }; }
  }
  function saveRegistry(r) {
    try { localStorage.setItem(REG_KEY, JSON.stringify(r)); } catch (e) {}
  }

  function hasData(s) {
    if (!s) return false;
    return !!(s.chats.length || s.runs.length || s.memory.length || s.notes.length ||
      s.artifacts.length || s.code.snippets.length || s.code.projects.length);
  }

  function stampOf(x) {
    if (!x) return 0;
    return x.updatedAt || x.at || x.finishedAt || x.createdAt || 0;
  }

  function emit(kind, action, item) {
    if (applyingRemote) return;
    if (window.MunjizCloud && window.MunjizCloud.queue) {
      try { window.MunjizCloud.queue(kind, action, item); } catch (e) {}
    }
  }
  const MAX_RUNS = 120;      // أقصى عدد أدوار محفوظة
  const MAX_CHATS = 60;      // أقصى عدد محادثات
  const MAX_MEMORY = 60;     // أقصى عدد حقائق في الذاكرة
  const MAX_NOTES = 100;
  const MAX_ARTIFACTS = 40;  // أقصى عدد معاينات محفوظة

  // الحدود بتتغيّر حسب الدور: المؤسس من غير حدود عملية
  let role = "member";
  let caps = { chats: MAX_CHATS, runs: MAX_RUNS, memory: MAX_MEMORY, notes: MAX_NOTES, artifacts: MAX_ARTIFACTS, projs: 30, scheds: 20 };
  function applyRole(r) {
    role = r === "founder" ? "founder" : "member";
    caps = role === "founder"
      ? { chats: 5000, runs: 20000, memory: 5000, notes: 10000, artifacts: 5000, projs: 500, scheds: 200 }
      : { chats: MAX_CHATS, runs: MAX_RUNS, memory: MAX_MEMORY, notes: MAX_NOTES, artifacts: MAX_ARTIFACTS, projs: 30 };
  }

  const defaults = () => ({
    version: 2,
    settings: {
      quality: "fast",     // fast = أسرع | high = أدق (أبطأ قليلًا)
      theme: "light",      // light | dark
      maxSteps: 6,         // أقصى عدد خطوات في الدور
      apiBase: "",
      apiKey: "",
      apiModel: ""
    },
    chats: [],
    runs: [],
    memory: [],
    notes: [],
    code: { snippets: [], projects: [] },
    artifacts: [],
    projs: [],
    scheds: []
  });

  function uid(prefix) {
    return (prefix || "x") + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function normalize(obj) {
    const base = defaults();
    if (!obj || typeof obj !== "object") return base;
    const code = obj.code && typeof obj.code === "object" ? obj.code : {};
    return {
      version: 2,
      settings: Object.assign(base.settings, obj.settings || {}),
      chats: Array.isArray(obj.chats) ? obj.chats : [],
      runs: Array.isArray(obj.runs) ? obj.runs : [],
      memory: Array.isArray(obj.memory) ? obj.memory : [],
      notes: Array.isArray(obj.notes) ? obj.notes : [],
      code: {
        snippets: Array.isArray(code.snippets) ? code.snippets : [],
        projects: Array.isArray(code.projects) ? code.projects : []
      },
      artifacts: Array.isArray(obj.artifacts) ? obj.artifacts : [],
      projs: Array.isArray(obj.projs) ? obj.projs : [],
      scheds: Array.isArray(obj.scheds) ? obj.scheds : []
    };
  }

  // ترقية من النسخة القديمة: كل تشغيل قديم بيبقى محادثة لوحده
  function migrate(old) {
    const base = defaults();
    base.settings = Object.assign(base.settings, (old && old.settings) || {});
    base.notes = Array.isArray(old && old.notes) ? old.notes : [];
    const runs = Array.isArray(old && old.runs) ? old.runs : [];
    runs.forEach((r) => {
      const chatId = uid("c");
      base.chats.push({
        id: chatId,
        title: titleOf(r.goal),
        createdAt: r.createdAt || Date.now(),
        updatedAt: r.finishedAt || r.createdAt || Date.now(),
        turns: [r.id]
      });
      base.runs.push(Object.assign({}, r, { chatId: chatId }));
    });
    return base;
  }

  currentUid = loadRegistry().current || "";
  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(keyFor(currentUid));
      if (raw) return normalize(JSON.parse(raw));
      if (currentUid) return defaults();   // حساب جديد على هذا الجهاز
      const old = localStorage.getItem(OLD_KEY);
      if (old) {
        const migrated = migrate(JSON.parse(old));
        try { localStorage.setItem(keyFor(""), JSON.stringify(migrated)); } catch (e) {}
        return migrated;
      }
      return defaults();
    } catch (e) {
      return defaults();
    }
  }

  function save() {
    try {
      localStorage.setItem(keyFor(currentUid), JSON.stringify(state));
    } catch (e) {
      // التخزين ممكن يمتلئ — التطبيق بيكمل عادي
    }
  }

  function titleOf(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    return t.length > 44 ? t.slice(0, 44) + "…" : (t || "محادثة جديدة");
  }

  // الصور بتتخزن كـ data URL — بنحتفظ بآخر 12 صورة بس عشان المساحة
  function trimImages() {
    const withImg = state.runs.filter((r) => (r.attachments || []).some((a) => a.kind === "image" && a.dataUrl));
    if (withImg.length <= 12) return;
    withImg.slice(0, withImg.length - 12).forEach((r) => {
      (r.attachments || []).forEach((a) => { if (a.kind === "image") { a.dataUrl = ""; a.trimmed = true; } });
    });
  }

  function upsertAccount(list, p) {
    const out = (list || []).filter((a) => a.uid !== p.uid);
    out.unshift({ uid: p.uid, name: p.name, email: p.email, picture: p.picture, role: p.role || "member", lastAt: Date.now() });
    return out.slice(0, 8);
  }

  const Store = {
    settings: () => state.settings,
    setSettings(patch) {
      Object.assign(state.settings, patch || {});
      save();
      const s = Object.assign({}, state.settings);
      delete s.apiKey;                  // المفتاح لا يطلع من الجهاز
      emit("settings", "upsert", s);
    },

    /* ---------------- المحادثات ---------------- */

    chats: () => state.chats,
    getChat(id) {
      return state.chats.find((c) => c.id === id) || null;
    },
    newChat(title) {
      const chat = {
        id: uid("c"),
        title: String(title || "").trim() || "محادثة جديدة",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        turns: []
      };
      state.chats.unshift(chat);
      emit("chats", "upsert", chat);
      if (state.chats.length > caps.chats) {
        const dropped = state.chats.splice(caps.chats);
        const dropIds = {};
        dropped.forEach((c) => { dropIds[c.id] = true; });
        state.runs = state.runs.filter((r) => !dropIds[r.chatId]);
      }
      save();
      return chat;
    },
    updateChat(id, patch) {
      const chat = Store.getChat(id);
      if (!chat) return null;
      Object.assign(chat, patch || {});
      chat.updatedAt = Date.now();
      save();
      emit("chats", "upsert", chat);
      return chat;
    },
    renameChat(id, title) {
      const t = String(title || "").replace(/\s+/g, " ").trim();
      if (!t) return null;
      return Store.updateChat(id, { title: t.slice(0, 60) });
    },
    deleteChat(id) {
      const gone = state.runs.filter((r) => r.chatId === id).map((r) => r.id);
      state.chats = state.chats.filter((c) => c.id !== id);
      state.runs = state.runs.filter((r) => r.chatId !== id);
      save();
      emit("chats", "delete", { id: id });
      gone.forEach((rid) => emit("runs", "delete", { id: rid }));
    },
    clearChats() {
      state.chats = [];
      state.runs = [];
      save();
    },
    /** أدوار محادثة معيّنة بترتيب الزمن */
    chatRuns(chatId) {
      return state.runs.filter((r) => r.chatId === chatId).sort((a, b) => a.createdAt - b.createdAt);
    },
    /** آخر دور في المحادثة */
    lastRun(chatId) {
      const list = Store.chatRuns(chatId);
      return list.length ? list[list.length - 1] : null;
    },

    /* ---------------- الأدوار (التشغيلات) ---------------- */

    runs: () => state.runs,
    getRun(id) {
      return state.runs.find((r) => r.id === id) || null;
    },
    newRun(goal, chatId, extra) {
      const run = {
        id: uid("r"),
        chatId: chatId || null,
        mode: "",
        attachments: [],
        goal: String(goal || ""),
        status: "running",
        plan: [],
        steps: [],
        answer: "",
        error: "",
        model: "",
        createdAt: Date.now(),
        finishedAt: 0,
        totalMs: 0
      };
      if (extra && typeof extra === "object") Object.assign(run, extra);
      state.runs.push(run);
      trimImages();
      if (state.runs.length > caps.runs) {
        const excess = state.runs.length - caps.runs;
        const removed = state.runs.splice(0, excess).map((r) => r.id);
        state.chats.forEach((c) => { c.turns = (c.turns || []).filter((t) => removed.indexOf(t) < 0); });
      }
      const chat = chatId ? Store.getChat(chatId) : null;
      if (chat && chat.projectId && !run.projectId) run.projectId = chat.projectId;
      if (chat) {
        chat.turns = (chat.turns || []).concat([run.id]);
        chat.updatedAt = Date.now();
        if (!chat.title || chat.title === "محادثة جديدة") chat.title = titleOf(goal);
      }
      save();
      emit("runs", "upsert", run);
      if (chat) emit("chats", "upsert", chat);
      return run;
    },
    updateRun(id, patch) {
      const run = Store.getRun(id);
      if (!run) return null;
      Object.assign(run, patch);
      const chat = run.chatId ? Store.getChat(run.chatId) : null;
      if (chat) chat.updatedAt = Date.now();
      save();
      emit("runs", "upsert", run);
      if (chat) emit("chats", "upsert", chat);
      return run;
    },
    deleteRun(id) {
      const run = Store.getRun(id);
      state.runs = state.runs.filter((r) => r.id !== id);
      emit("runs", "delete", { id: id });
      if (run && run.chatId) {
        const chat = Store.getChat(run.chatId);
        if (chat) chat.turns = (chat.turns || []).filter((t) => t !== id);
      }
      save();
    },
    clearRuns() {
      state.runs = [];
      state.chats.forEach((c) => { c.turns = []; });
      save();
    },

    /* ---------------- الذاكرة ---------------- */

    memory: () => state.memory,
    addMemory(text) {
      const t = String(text || "").replace(/\s+/g, " ").trim();
      if (t.length < 3) return null;
      // منع التكرار القريب: تجاهل التشكيل والتطويل وعلامات الترقيم
      // واختلافات الهمزة والتاء المربوطة والألف المقصورة عند المقارنة.
      const normOf = (s) => String(s || "").toLowerCase()
        .replace(/[ً-ٰٟـ]/g, "")
        .replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
        .replace(/[^\u0621-\u064A\u0660-\u0669a-z0-9]+/g, " ")
        .replace(/\s+/g, " ").trim();
      const norm = normOf(t);
      const dup = state.memory.some((m) => normOf(m.text) === norm);
      if (dup) return null;
      const item = { id: uid("m"), text: t.slice(0, 220), at: Date.now() };
      state.memory.unshift(item);
      if (state.memory.length > caps.memory) state.memory.length = caps.memory;
      save();
      emit("memory", "upsert", item);
      return item;
    },
    removeMemory(id) {
      state.memory = state.memory.filter((m) => m.id !== id);
      save();
      emit("memory", "delete", { id: id });
    },
    clearMemory() {
      const ids = state.memory.map((m) => m.id);
      state.memory = [];
      save();
      ids.forEach((id) => emit("memory", "delete", { id: id }));
    },

    /* ---------------- البرمجة ---------------- */

    snippets: () => state.code.snippets,
    addSnippet(item) {
      const it = item || {};
      const code = String(it.code || "");
      if (!code.trim()) return null;
      const snip = {
        id: uid("s"),
        title: String(it.title || "").trim().slice(0, 80) || "مقتطف بلا عنوان",
        lang: String(it.lang || "").trim().slice(0, 20),
        code: code.slice(0, 20000),
        at: Date.now()
      };
      state.code.snippets.unshift(snip);
      if (state.code.snippets.length > 80) state.code.snippets.length = 80;
      save();
      emit("snippets", "upsert", snip);
      return snip;
    },
    deleteSnippet(id) {
      state.code.snippets = state.code.snippets.filter((s) => s.id !== id);
      save();
      emit("snippets", "delete", { id: id });
    },

    projects: () => state.code.projects,
    addProject(item) {
      const it = item || {};
      const name = String(it.name || "").trim();
      if (name.length < 2) return null;
      const pr = {
        id: uid("p"),
        name: name.slice(0, 60),
        desc: String(it.desc || "").trim().slice(0, 400),
        link: String(it.link || "").trim().slice(0, 300),
        at: Date.now()
      };
      state.code.projects.unshift(pr);
      if (state.code.projects.length > 40) state.code.projects.length = 40;
      save();
      emit("projects", "upsert", pr);
      return pr;
    },
    deleteProject(id) {
      state.code.projects = state.code.projects.filter((p) => p.id !== id);
      save();
      emit("projects", "delete", { id: id });
    },

    /* ---------------- المشاريع ----------------
       المشروع بيجمع: محادثات + ملفات (معاينات) + تعليمات دائمة.
       أي محادثة جوّاه بتاخد تعليمات المشروع وسياقه في كل رد. */

    projs: () => state.projs,
    getProj(id) {
      return state.projs.find((p) => p.id === id) || null;
    },
    projOfChat(chatId) {
      const chat = Store.getChat(chatId);
      if (!chat || !chat.projectId) return null;
      return Store.getProj(chat.projectId);
    },
    addProj(item) {
      const it = item || {};
      const name = String(it.name || "").replace(/\s+/g, " ").trim();
      if (name.length < 2) return null;
      const proj = {
        id: uid("pj"),
        name: name.slice(0, 60),
        desc: String(it.desc || "").trim().slice(0, 300),
        instructions: String(it.instructions || "").trim().slice(0, 2000),
        chats: [],
        files: [],
        at: Date.now(),
        updatedAt: Date.now()
      };
      state.projs.unshift(proj);
      if (state.projs.length > caps.projs) state.projs.length = caps.projs;
      save();
      emit("projs", "upsert", proj);
      return proj;
    },
    updateProj(id, patch) {
      const proj = Store.getProj(id);
      if (!proj) return null;
      Object.assign(proj, patch || {});
      proj.updatedAt = Date.now();
      save();
      emit("projs", "upsert", proj);
      return proj;
    },
    deleteProj(id) {
      state.projs = state.projs.filter((p) => p.id !== id);
      state.chats.forEach((c) => { if (c.projectId === id) delete c.projectId; });
      save();
      emit("projs", "delete", { id: id });
    },
    /** يضم محادثة للمشروع (والمحادثة تعرف مشروعها) */
    linkChat(projId, chatId) {
      const proj = Store.getProj(projId);
      const chat = Store.getChat(chatId);
      if (!proj || !chat) return null;
      proj.chats = (proj.chats || []).filter((x) => x !== chatId).concat([chatId]);
      proj.updatedAt = Date.now();
      chat.projectId = projId;
      save();
      emit("projs", "upsert", proj);
      emit("chats", "upsert", chat);
      return proj;
    },
    unlinkChat(chatId) {
      const chat = Store.getChat(chatId);
      const proj = chat && chat.projectId ? Store.getProj(chat.projectId) : null;
      if (chat) { delete chat.projectId; emit("chats", "upsert", chat); }
      if (!proj) return null;
      proj.chats = (proj.chats || []).filter((x) => x !== chatId);
      proj.updatedAt = Date.now();
      save();
      emit("projs", "upsert", proj);
      return proj;
    },
    linkFile(projId, artId) {
      const proj = Store.getProj(projId);
      if (!proj) return null;
      proj.files = (proj.files || []).filter((x) => x !== artId).concat([artId]);
      proj.updatedAt = Date.now();
      save();
      emit("projs", "upsert", proj);
      return proj;
    },
    unlinkFile(projId, artId) {
      const proj = Store.getProj(projId);
      if (!proj) return null;
      proj.files = (proj.files || []).filter((x) => x !== artId);
      proj.updatedAt = Date.now();
      save();
      emit("projs", "upsert", proj);
      return proj;
    },
    /** سياق المشروع اللي بيتحط في كل رد جوه محادثة تابعة له */
    contextFor(chatId) {
      const chat = Store.getChat(chatId);
      if (!chat || !chat.projectId) return [];
      const proj = Store.getProj(chat.projectId);
      if (!proj) return [];
      const out = [];
      let line = "المستخدم يعمل داخل مشروع اسمه «" + proj.name + "».";
      if (proj.desc) line += " وصف المشروع: " + proj.desc + ".";
      if (proj.instructions) line += " تعليمات المشروع الدائمة (التزم بها في كل رد): " + proj.instructions;
      out.push(line);
      const others = (proj.chats || [])
        .filter((id) => id !== chatId)
        .map((id) => Store.getChat(id))
        .filter(Boolean)
        .slice(-4);
      if (others.length) {
        out.push("محادثات سابقة في نفس المشروع (سياق): " +
          others.map((c) => {
            const last = Store.lastRun(c.id);
            const gist = last ? String(last.goal || "").slice(0, 80) : "";
            return "«" + c.title + "»" + (gist ? " — " + gist : "");
          }).join(" | "));
      }
      const files = (proj.files || []).map((id) => Store.getArtifact(id)).filter(Boolean).slice(0, 5);
      if (files.length) out.push("ملفات المشروع: " + files.map((f) => "«" + f.title + "»").join("، "));
      return out;
    },

    /* ---------------- المهام المجدولة ----------------
       المهمة: طلب + وقت + أيام تكرار. النسخة المحلية للعرض،
       والسيرفر (عامل Cloudflare) هو اللي ينفّذها في وقتها. */

    scheds: () => state.scheds,
    getSched(id) {
      return state.scheds.find((x) => x.id === id) || null;
    },
    addSched(item) {
      const it = item || {};
      const text = String(it.text || "").replace(/\s+/g, " ").trim();
      if (text.length < 3) return null;
      const sc = {
        id: uid("sc"),
        title: String(it.title || text).replace(/\s+/g, " ").trim().slice(0, 60),
        text: text.slice(0, 600),
        hh: Math.max(0, Math.min(23, Number(it.hh) || 0)),
        mm: Math.max(0, Math.min(59, Number(it.mm) || 0)),
        days: Array.isArray(it.days) ? it.days.filter((d) => d >= 0 && d <= 6) : [],
        tz: String(it.tz || "Africa/Cairo"),
        enabled: it.enabled !== false,
        lastAt: 0,
        lastResult: "",
        at: Date.now(),
        updatedAt: Date.now()
      };
      state.scheds.unshift(sc);
      if (state.scheds.length > caps.scheds) state.scheds.length = caps.scheds;
      save();
      emit("scheds", "upsert", sc);
      return sc;
    },
    updateSched(id, patch) {
      const sc = Store.getSched(id);
      if (!sc) return null;
      Object.assign(sc, patch || {});
      sc.updatedAt = Date.now();
      save();
      emit("scheds", "upsert", sc);
      return sc;
    },
    deleteSched(id) {
      state.scheds = state.scheds.filter((x) => x.id !== id);
      save();
      emit("scheds", "delete", { id: id });
    },

    /* ---------------- المعاينات (Artifacts) ---------------- */

    artifacts: () => state.artifacts,
    getArtifact(id) {
      return state.artifacts.find((a) => a.id === id) || null;
    },
    addArtifact(item) {
      const it = item || {};
      const code = String(it.code || "");
      if (!code.trim()) return null;
      const art = {
        id: uid("g"),
        title: String(it.title || "").replace(/\s+/g, " ").trim().slice(0, 80) || "معاينة",
        kind: it.kind === "svg" ? "svg" : "html",
        code: code.slice(0, 120000),
        chatId: String(it.chatId || ""),
        runId: String(it.runId || ""),
        truncated: !!it.truncated,
        saved: false,
        at: Date.now(),
        updatedAt: Date.now()
      };
      state.artifacts.unshift(art);
      emit("artifacts", "upsert", art);
      if (state.artifacts.length > caps.artifacts) {
        // نمسح الأقدم غير المحفوظ أولًا، ولو كله محفوظ نمسح الأقدم
        const idx = state.artifacts.map((a, i) => ({ a, i })).filter((x) => !x.a.saved).map((x) => x.i).pop();
        state.artifacts.splice(idx == null ? state.artifacts.length - 1 : idx, 1);
      }
      save();
      return art;
    },
    updateArtifact(id, patch) {
      const art = Store.getArtifact(id);
      if (!art) return null;
      Object.assign(art, patch || {});
      art.updatedAt = Date.now();
      save();
      emit("artifacts", "upsert", art);
      return art;
    },
    deleteArtifact(id) {
      state.artifacts = state.artifacts.filter((a) => a.id !== id);
      state.runs.forEach((r) => { if (r.artifact === id) r.artifact = ""; });
      save();
      emit("artifacts", "delete", { id: id });
    },
    clearArtifacts() {
      state.artifacts = [];
      state.runs.forEach((r) => { r.artifact = ""; });
      save();
    },

    /* ---------------- الملاحظات ---------------- */

    notes: () => state.notes,
    addNote(text) {
      const t = String(text || "").trim();
      if (!t) return;
      state.notes.unshift({ text: t, at: Date.now() });
      if (state.notes.length > caps.notes) state.notes.length = caps.notes;
      save();
    },
    clearNotes() {
      state.notes = [];
      save();
    },

    /* ---------------- نسخة احتياطية ---------------- */

    // مفتاح النموذج بيطلع بره النسخة عن قصد
    exportAll() {
      const settings = Object.assign({}, state.settings);
      delete settings.apiKey;
      return {
        app: "aeon",
        version: 2,
        account: (function () {
          const reg = loadRegistry();
          const me = reg.list.filter((a) => a.uid === currentUid)[0];
          return me ? { uid: me.uid, email: me.email, name: me.name } : null;
        })(),
        exportedAt: new Date().toISOString(),
        settings: settings,
        chats: state.chats,
        runs: state.runs,
        memory: state.memory,
        notes: state.notes,
        code: state.code,
        artifacts: state.artifacts
      };
    },
    importAll(obj, mode) {
      const data = normalize(obj || {});
      if (!Array.isArray(data.chats) || !data.runs) throw new Error("bad_file");
      if (mode === "replace") {
        const keepKey = state.settings.apiKey;
        state = data;
        state.settings.apiKey = keepKey || state.settings.apiKey || "";
      } else {
        // دمج: بنضيف المحادثات والذاكرة اللي مش موجودة
        const haveChat = {};
        state.chats.forEach((c) => { haveChat[c.id] = true; });
        data.chats.forEach((c) => { if (!haveChat[c.id]) state.chats.push(c); });
        const haveRun = {};
        state.runs.forEach((r) => { haveRun[r.id] = true; });
        data.runs.forEach((r) => { if (!haveRun[r.id]) state.runs.push(r); });
        const haveMem = {};
        state.memory.forEach((m) => { haveMem[String(m.text).toLowerCase()] = true; });
        data.memory.forEach((m) => {
          if (!haveMem[String(m.text).toLowerCase()]) state.memory.push(m);
        });
        const haveArt = {};
        state.artifacts.forEach((x) => { haveArt[x.id] = true; });
        (data.artifacts || []).forEach((x) => { if (!haveArt[x.id]) state.artifacts.push(x); });
        state.chats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        if (data.code) {
          const haveSnip = {};
          state.code.snippets.forEach((x) => { haveSnip[x.id] = true; });
          (data.code.snippets || []).forEach((x) => { if (!haveSnip[x.id]) state.code.snippets.push(x); });
          const havePr = {};
          state.code.projects.forEach((x) => { havePr[x.id] = true; });
          (data.code.projects || []).forEach((x) => { if (!havePr[x.id]) state.code.projects.push(x); });
        }
      }
      save();
      return {
        chats: state.chats.length,
        runs: state.runs.length,
        memory: state.memory.length,
        artifacts: state.artifacts.length
      };
    },
    /* ---------------- الحساب ---------------- */

    account() {
      const reg = loadRegistry();
      return { current: currentUid, list: reg.list };
    },

    /** الدخول لحساب: ينقل بيانات «بدون حساب» لأول حساب يدخل على الجهاز */
    signIn(profile) {
      if (!profile || !profile.uid) return null;
      applyRole(profile.role);
      if (currentUid === profile.uid) {
        const reg = loadRegistry();
        reg.list = upsertAccount(reg.list, profile);
        reg.current = profile.uid;
        reg.ever = true;
        saveRegistry(reg);
        return { migrated: false };
      }
      save();
      const reg = loadRegistry();
      const target = keyFor(profile.uid);
      let migrated = false;
      // ضيف داخل بحساب جديد: بيانات الجلسة تنتقل إلى الحساب نفسه
      let guestUid = "";
      try { guestUid = localStorage.getItem("munjiz.guest.uid") || ""; } catch (e) {}
      const fromGuest = !!guestUid && currentUid === guestUid;
      if (!localStorage.getItem(target) && (!currentUid || fromGuest) && hasData(state)) {
        try { localStorage.setItem(target, JSON.stringify(state)); migrated = true; } catch (e) {}
      }
      if (migrated) {
        try { localStorage.removeItem(keyFor(fromGuest ? currentUid : "")); } catch (e) {}
        if (fromGuest) { try { localStorage.removeItem("munjiz.guest.uid"); } catch (e) {} }
      }
      currentUid = profile.uid;
      reg.current = profile.uid;
      reg.ever = true;
      reg.list = upsertAccount(reg.list, profile);
      saveRegistry(reg);
      state = load();
      return { migrated: migrated, chats: state.chats.length, runs: state.runs.length };
    },

    signOut() {
      save();
      applyRole("member");
      const reg = loadRegistry();
      reg.current = "";
      saveRegistry(reg);
      currentUid = "";
      state = load();
      return true;
    },

    /** يُستدعى من المزامنة فقط: تطبيق تغيير جاي من السحابة */
    applyRemote(kind, action, item) {
      if (!item) return;
      let pushLocal = null;
      applyingRemote = true;
      try {
        if (kind === "settings") {
          const patch = Object.assign({}, item);
          delete patch.apiKey;
          Object.assign(state.settings, patch);
        } else {
          const list = Store.listFor(kind);
          if (!list) return;
          const i = list.findIndex((x) => x.id === item.id);
          if (action === "delete") {
            if (i >= 0) list.splice(i, 1);
          } else if (i < 0) {
            list.unshift(item);
          } else if (stampOf(item) >= stampOf(list[i])) {
            list[i] = Object.assign({}, list[i], item);
          } else {
            pushLocal = list[i];
          }
        }
        save();
      } finally {
        applyingRemote = false;
      }
      if (pushLocal) emit(kind, "upsert", pushLocal);
    },

    listFor(kind) {
      if (kind === "chats") return state.chats;
      if (kind === "runs") return state.runs;
      if (kind === "memory") return state.memory;
      if (kind === "snippets") return state.code.snippets;
      if (kind === "projects") return state.code.projects;
      if (kind === "artifacts") return state.artifacts;
      if (kind === "projs") return state.projs;
      if (kind === "scheds") return state.scheds;
      return null;
    },

    /** يرفع كل بيانات الحساب الحالي للسحابة (بعد استيراد نسخة مثلًا) */
    syncAll() {
      ["chats", "runs", "memory", "snippets", "projects", "artifacts", "projs", "scheds"].forEach((kind) => {
        (Store.listFor(kind) || []).forEach((item) => emit(kind, "upsert", item));
      });
      const s = Object.assign({}, state.settings);
      delete s.apiKey;
      emit("settings", "upsert", s);
    },

    /** الدور الحالي: founder أو member — بيحدّد الحدود والواجهة */
    role() { return role; },
    setRole(r) { applyRole(r); },
    caps() { return Object.assign({}, caps); },

    stats() {
      return {
        chats: state.chats.length,
        runs: state.runs.length,
        memory: state.memory.length,
        notes: state.notes.length,
        snippets: state.code.snippets.length,
        projects: state.code.projects.length,
        artifacts: state.artifacts.length,
        projs: state.projs.length,
        scheds: state.scheds.length
      };
    }
  };

  window.MunjizStore = Store;
  if (typeof module !== "undefined") module.exports = Store;
})();
