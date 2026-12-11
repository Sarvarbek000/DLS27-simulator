// DLS27 simulator bot: /start ga javob beradi (Cloudflare Worker)
const APP_URL = "https://sarvarbek000.github.io/DLS27-simulator/";

export default {
  async fetch(req, env) {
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
      return txt(r.ok ? "Tayyor! Bot ishlayapti ✅" : "Xato: " + r.description);
    }
    if (req.method !== "POST" || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== secret) return txt("ok");

    const msg = (await req.json()).message;
    if (msg && msg.chat) {
      const name = (msg.from && msg.from.first_name) || "do'stim";
      const isStart = (msg.text || "").startsWith("/start");
      const text = isStart
        ? `Salom, ${name}! ⚽\n\nBu DLS27 o'yinchi kuchaytirish simulatori.\n\n• 418 ta o'yinchi bazasi\n• Common, Rare, Legendary va Special murabbiylar\n• OVR o'sishi va gem xarajati\n\nPastdagi tugmani bosing 👇`
        : "Simulatorni ochish uchun tugmani bosing 👇";
      await api("sendMessage", {
        chat_id: msg.chat.id,
        text,
        reply_markup: { inline_keyboard: [[{ text: "⚽ Simulatorni ochish", web_app: { url: APP_URL } }]] },
      });
    }
    return txt("ok");
  },
};

async function sha(s) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}
