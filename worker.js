
const MODEL = "@cf/meta/llama-3.1-8b-instruct";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return new Response("DOT AI is online!");
    }

    if (url.pathname !== "/telegram" || request.method !== "POST") {
      return new Response("Not found", { status: 404 });
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.AI || !env.CHAT_MEMORY) {
      return new Response("Missing configuration", { status: 500 });
    }

    if (
      env.TELEGRAM_WEBHOOK_SECRET &&
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
        env.TELEGRAM_WEBHOOK_SECRET
    ) {
      return new Response("Unauthorized", { status: 401 });
    }

    try {
      const update = await request.json();
      const message = update.message;
      if (!message?.text || !message.chat?.id) {
        return new Response("OK");
      }

      const chatId = message.chat.id;
      const text = message.text.trim();
      const key = `chat:${chatId}`;

      if (text === "/start") {
        await sendMessage(
          env,
          chatId,
          "Привет! Я Дот, твой личный ИИ-агент. Напиши мне что-нибудь!"
        );
        return new Response("OK");
      }

      if (text === "/reset") {
        await env.CHAT_MEMORY.delete(key);
        await sendMessage(env, chatId, "Память диалога очищена.");
        return new Response("OK");
      }

      let history = [];
      const saved = await env.CHAT_MEMORY.get(key);
      if (saved) {
        try {
          history = JSON.parse(saved);
        } catch {
          history = [];
        }
      }

      history.push({ role: "user", content: text });
      history = history.slice(-12);

      const result = await env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content:
              "Ты Дот, личный ИИ-агент пользователя. " +
              "Общайся на русском языке, помогай с задачами, " +
              "отвечай честно, ясно и дружелюбно. " +
              "Не выдумывай факты и признавай ограничения."
          },
          ...history
        ]
      });

      const answer =
        result.response ||
        result.output_text ||
        "Не удалось сформировать ответ.";

      history.push({ role: "assistant", content: answer });
      history = history.slice(-12);

      await env.CHAT_MEMORY.put(key, JSON.stringify(history));

      await sendMessage(env, chatId, String(answer).slice(0, 4000));

      return new Response("OK");
    } catch (error) {
      console.error("DOT ERROR:", error);
      return new Response("Internal error", { status: 500 });
    }
  }
};

async function sendMessage(env, chatId, text) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text
      })
    }
  );

  if (!response.ok) {
    console.error("Telegram error:", await response.text());
  }
}
