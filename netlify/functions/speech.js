/* ============================================================
   Aeon — الكلام على السيرفر (سمع ونطق)
   ------------------------------------------------------------
   أندرويد WebView ما فيهوش Web Speech API خالص، فالميكروفون
   والسمع في التطبيق المثبّت ميتين. الدالة دي بتعمل الشغل بدل
   المتصفح:

   POST ?op=stt  { audio: base64, mime }  ->  { text }
   POST ?op=tts  { text }                 ->  { audio: base64, mime }

   المفتاح من متغيّرات البيئة بس (GEMINI_KEY) وما بيتبعتش للصفحة
   أبدًا. الصفحة ما تعرفش أي مفتاح.
   ============================================================ */

const KEY = process.env.GEMINI_KEY || "";
const BASE = (process.env.GEMINI_BASE_RAW || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
const STT_MODEL = process.env.GEMINI_STT_MODEL || process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const TTS_MODELS = [
  process.env.GEMINI_TTS_MODEL,
  "gemini-2.5-flash-preview-tts",
  "gemini-3.5-flash-tts",
  "gemini-2.5-pro-preview-tts"
].filter(Boolean);
const VOICE = process.env.GEMINI_TTS_VOICE || "Kore";
const MAX_BYTES = 8 * 1024 * 1024;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function json(code, obj) {
  return { statusCode: code, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS), body: JSON.stringify(obj) };
}

/* PCM 16-bit أحادي من Gemini -> WAV يقدر المتصفح يشغّله على طول */
function wavFromPcm(pcm, rate, channels, bits) {
  rate = rate || 24000; channels = channels || 1; bits = bits || 16;
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * bits / 8, 28);
  h.writeUInt16LE(channels * bits / 8, 32); h.writeUInt16LE(bits, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function pcmRate(mime) {
  const m = /rate=(\d+)/.exec(String(mime || ""));
  return m ? Number(m[1]) : 24000;
}

async function callModel(model, payload) {
  const r = await fetch(BASE + "/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(KEY), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  return { ok: r.ok, status: r.status, data: data, raw: text.slice(0, 400) };
}

function partsOf(data) {
  try { return data.candidates[0].content.parts || []; } catch (e) { return []; }
}

exports.handler = async function (event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  if (!KEY) return json(503, { error: "no_server_key" });

  let body = {};
  try { body = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "bad_json" }); }
  const op = String((event.queryStringParameters && event.queryStringParameters.op) || body.op || "").toLowerCase();

  try {
    if (op === "stt") {
      const b64 = String(body.audio || "");
      if (!b64) return json(400, { error: "no_audio" });
      const bytes = Buffer.from(b64, "base64");
      if (!bytes.length || bytes.length > MAX_BYTES) return json(400, { error: "bad_audio_size" });
      const mime = String(body.mime || "audio/webm");
      const payload = {
        contents: [{
          role: "user",
          parts: [
            { text: "فرّغ هذا التسجيل إلى نص عربي حرفي كما قيل تمامًا، بالعامية كما نُطقت. اكتب النص فقط بلا أي شرح أو ترقيم أو تعليق. لو ما فيهوش كلام مفهوم اكتب سطرًا واحدًا: لم أسمع كلامًا." },
            { inline_data: { mime_type: mime, data: bytes.toString("base64") } }
          ]
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 2048 }
      };
      const r = await callModel(STT_MODEL, payload);
      if (!r.ok) return json(502, { error: "stt_failed", status: r.status, detail: r.raw });
      const text = partsOf(r.data).map((p) => p.text || "").join(" ").trim();
      return json(200, { text: text, model: STT_MODEL });
    }

    if (op === "tts") {
      const text = String(body.text || "").trim().slice(0, 4000);
      if (!text) return json(400, { error: "no_text" });
      const payload = {
        contents: [{ role: "user", parts: [{ text: "اقرأ النص التالي بالعربية الفصحى بصوت هادئ وواضح، بلا أي إضافات:\n\n" + text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } }
        }
      };
      const tried = [];
      for (const model of TTS_MODELS) {
        const r = await callModel(model, payload);
        tried.push({ model: model, status: r.status });
        if (!r.ok) continue;
        const part = partsOf(r.data).find((p) => p.inlineData || p.inline_data);
        const inline = part && (part.inlineData || part.inline_data);
        if (!inline || !inline.data) continue;
        const mime = String(inline.mimeType || inline.mime_type || "audio/L16");
        let audio, outMime = mime;
        const raw = Buffer.from(inline.data, "base64");
        if (/L16|pcm/i.test(mime)) {
          audio = wavFromPcm(raw, pcmRate(mime), 1, 16);
          outMime = "audio/wav";
        } else {
          audio = raw;
        }
        return json(200, { audio: audio.toString("base64"), mime: outMime, model: model, bytes: audio.length });
      }
      return json(502, { error: "tts_failed", tried: tried });
    }

    return json(400, { error: "bad_op" });
  } catch (e) {
    return json(500, { error: "exception", detail: String(e && e.message || e).slice(0, 200) });
  }
};
