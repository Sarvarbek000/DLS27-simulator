// DLS27 simulator bot (Cloudflare Worker)
// /start -> salom + simulator tugmasi. Boshqa savollarga AI javob beradi:
// 1) bepul Cloudflare Workers AI (binding nomi: AI)
// 2) u tugasa, GEMINI_API_KEY bo'lsa, Google Gemini
// 3) ikkalasi ham bo'lmasa, /api yo'riqnomasini ko'rsatadi
const APP_URL = "https://sarvarbek000.github.io/DLS27-simulator/";
const CF_MODELS = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fp8"];
const GEMINI_MODELS = ["gemini-flash-latest", "gemini-4-argon"];

const SYSTEM = `Sen "DLS27 simulator" Telegram botining yordamchisisan. Dream League Soccer 2027 bo'yicha, ayniqsa o'yinchi kartalarini kuchaytirish (upgrade) haqida savollarga javob berasan.
Har doim o'zbek tilida (lotin yozuvida), qisqa va aniq javob ber. Markdown belgilarisiz (* # _ ishlatma) oddiy matn yoz.
Bilganlaring:
- Murabbiylar (coach): Fitness, Technical, Goalkeeping, Special. Darajalari Common, Rare, Legendary.
- Oddiy murabbiylar tasodifiy statlarni oshiradi: Common 1 stat +1, Rare 2 stat +2 dan, Legendary 3 stat +3 dan. Bonus rivojlanish chiqsa x1.5.
- Special murabbiy: bitta o'yinchi, 2/3/4 raund, har raundda 2 statdan birini tanlaysan, keyin har tanlangan stat +1/+2/+3 oladi.
- Gem narxlari (30% chegirma bilan): Fitness/Technical 17/52/157, Goalkeeping 10/28/105, Special 63/168/280.
- Rivojlanish chizig'i 100% bo'lganda OVR +10 bo'ladi, har 10% = +1 OVR. Har stat chiziqni turlicha to'ldiradi (masalan CON ko'p, STA kam).
- Aniq hisob-kitob uchun foydalanuvchini simulatorga yubor: ${APP_URL}
Bilmagan narsangni o'ylab topma, "aniq bilmayman" de.`;

const API_GUIDE = `🔑 Google Gemini API'ni ulash (bepul limit bilan):

1. https://aistudio.google.com/apikey saytiga Google akkaunt bilan kiring.
2. "Create API key" tugmasini bosing va kalitni nusxalang.
3. Cloudflare'da worker'ingizni oching: Settings → Variables and Secrets → Add.
4. Type: Secret, Name: GEMINI_API_KEY, Value: kalit. "Deploy" ni bosing.

Shundan keyin bepul AI limiti tugasa, bot avtomatik Gemini orqali javob beradi.`;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const token = env.BOT_TOKEN;
    const txt = (t) => new Response(t, { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (!token) return txt("BOT_TOKEN qo'shilmagan");
    const secret = await sha(token);
    const api = (method, body) =>
      fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }).then((r) => r.json());

    if (req.method === "GET" && url.pathname === "/setup") {
      const r = await api("setWebhook", { url: url.origin + "/", secret_token: secret, allowed_updates: ["message"] });
      await api("setMyCommands", { commands: [
        { command: "start", description: "Boshlash" },
        { command: "simulator", description: "Simulatorni ochish" },
        { command: "api", description: "AI API ulash yo'riqnomasi" },
      ] });
      return txt(r.ok ? "Tayyor! Bot ishlayapti ✅" : "Xato: " + r.description);
    }
    if (req.method !== "POST" || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== secret) return txt("ok");

    const msg = (await req.json()).message;
    if (msg && msg.chat && msg.text) ctx.waitUntil(handle(msg, env, api));
    return txt("ok");
  },
};

async function handle(msg, env, api) {
  const chat_id = msg.chat.id;
  const text = msg.text.trim();
  const button = { inline_keyboard: [[{ text: "⚽ Simulatorni ochish", web_app: { url: APP_URL } }]] };
  const send = (t, withButton) =>
    api("sendMessage", { chat_id, text: t.slice(0, 4000), ...(withButton ? { reply_markup: button } : {}) });

  if (text.startsWith("/start")) {
    const name = (msg.from && msg.from.first_name) || "do'stim";
    return send(`Salom, ${name}! ⚽\n\nBu DLS27 o'yinchi kuchaytirish simulatori.\n\n• 418 ta o'yinchi bazasi\n• Common, Rare, Legendary va Special murabbiylar\n• OVR o'sishi va gem xarajati\n\nSimulatorni ochish uchun pastdagi tugmani bosing 👇\nDLS bo'yicha savolingiz bo'lsa, shunchaki yozing, AI javob beradi 🤖`, true);
  }
  if (text.startsWith("/simulator")) return send("Simulatorni ochish uchun tugmani bosing 👇", true);
  if (text.startsWith("/api")) return send(API_GUIDE);

  await api("sendChatAction", { chat_id, action: "typing" });
  const answer = (await askCloudflare(env, text)) || (await askGemini(env, text));
  if (answer) return send(answer);
  return send(`😔 Bugungi bepul AI limiti tugadi. Ertaga yana urinib ko'ring yoki simulatordan foydalaning.\n\nBot egasi uchun: limit tugamasligi uchun Google Gemini API ulang. Yo'riqnoma: /api`, true);
}

async function askCloudflare(env, q) {
  if (!env.AI) return null;
  for (const model of CF_MODELS) {
    try {
      const r = await env.AI.run(model, {
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: q }],
        max_tokens: 700,
      });
      const out = r && (r.response || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content));
      if (out && out.trim()) return out.trim();
    } catch (e) { /* limit tugagan yoki model yo'q: keyingisiga o'tamiz */ }
  }
  return null;
}

async function askGemini(env, q) {
  const key = env.GEMINI_API_KEY;
  if (!key) return null;
  const models = env.GEMINI_MODEL ? [env.GEMINI_MODEL, ...GEMINI_MODELS] : GEMINI_MODELS;
  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: q }] }],
          generationConfig: { maxOutputTokens: 1000 },
        }),
      }).then((x) => x.json());
      const parts = r.candidates && r.candidates[0] && r.candidates[0].content && r.candidates[0].content.parts;
      const out = parts && parts.map((p) => p.text || "").join("").trim();
      if (out) return out;
    } catch (e) { /* keyingi modelga o'tamiz */ }
  }
  return null;
}

async function sha(s) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}
