import { defineMessages } from "../define";

const ru = {
  eyebrow: "Возможности",
  titleA: "Всё, что нужно продакшену. ",
  titleAccent: "Ничего лишнего.",
  sub: "Лучшие практики мировых платформ — в одном российском сервисе.",
  tiles: {
    tasks: { t: "Асинхронные задачи и webhooks", d: "Очередь, прогресс, отмена и идемпотентность. Webhook придёт сам — без бесконечного опроса." },
    keys: { t: "Ключи под контролем", d: "Бюджет, список моделей и IP для каждого ключа. Логи и стоимость каждого запроса." },
    speed: { t: "Эконом или Приоритет", d: "Фоновые задачи — дешевле, продакшен — с выделенными мощностями." },
    agents: { t: "Готово для агентов", d: "MCP-сервер, llms.txt и готовые конфиги для кодинг-агентов." },
    tg: { t: "Telegram-бот", d: "Генерация видео и чат с моделями прямо в Telegram — тот же баланс." },
  },
  /** Seconds unit used in task durations, e.g. "8 с". */
  sec: "с",
  hookHost: "https://вашсайт.рф/hook",
  budget: "Бюджет / мес",
  tierPrio: "Приоритет",
  tierEco: "Эконом",
  tgUser: "Сделай видео: кот-самурай под сакурой 🌸",
  tgBot: "Готово ✨ Seedance 2.5 · 8 с · списано 128 ₽",
  zeroTitle: "байт ваших данных мы не храним",
  zeroText:
    "Промпты и ответы не сохраняются и не используются для обучения. В логах — только метаданные: модель, токены, стоимость.",
};

export default defineMessages(ru, {
  en: {
    eyebrow: "Features",
    titleA: "Everything production needs. ",
    titleAccent: "Nothing it doesn't.",
    sub: "Best practices of the world's leading platforms — in one Russian service.",
    tiles: {
      tasks: { t: "Async tasks and webhooks", d: "Queue, progress, cancellation and idempotency. The webhook arrives on its own — no endless polling." },
      keys: { t: "Keys under control", d: "Budget, model allowlist and IPs for every key. Logs and cost for every request." },
      speed: { t: "Economy or Priority", d: "Background jobs run cheaper, production gets dedicated capacity." },
      agents: { t: "Agent-ready", d: "MCP server, llms.txt and ready-made configs for coding agents." },
      tg: { t: "Telegram bot", d: "Generate videos and chat with models right in Telegram — same balance." },
    },
    sec: "s",
    hookHost: "https://yoursite.com/hook",
    budget: "Budget / mo",
    tierPrio: "Priority",
    tierEco: "Economy",
    tgUser: "Make a video: a samurai cat under sakura 🌸",
    tgBot: "Done ✨ Seedance 2.5 · 8 s · charged 128 ₽",
    zeroTitle: "bytes of your data stored",
    zeroText:
      "Prompts and responses are never stored or used for training. Logs contain metadata only: model, tokens, cost.",
  },
  zh: {
    eyebrow: "功能",
    titleA: "生产环境所需，一应俱全。",
    titleAccent: "没有多余。",
    sub: "全球领先平台的最佳实践，集于一个俄罗斯服务。",
    tiles: {
      tasks: { t: "异步任务与 Webhook", d: "队列、进度、取消与幂等。Webhook 自动推送，无需无休止地轮询。" },
      keys: { t: "密钥尽在掌控", d: "每个密钥可单独设置预算、模型白名单和 IP。每次请求都有日志和费用明细。" },
      speed: { t: "经济或优先", d: "后台任务更便宜，生产环境享有专属算力。" },
      agents: { t: "为智能体而生", d: "MCP 服务器、llms.txt，以及编程智能体的现成配置。" },
      tg: { t: "Telegram 机器人", d: "直接在 Telegram 里生成视频、与模型对话，共用同一余额。" },
    },
    sec: "秒",
    hookHost: "https://yoursite.com/hook",
    budget: "预算 / 月",
    tierPrio: "优先",
    tierEco: "经济",
    tgUser: "生成视频：樱花树下的武士猫 🌸",
    tgBot: "完成 ✨ Seedance 2.5 · 8 秒 · 扣费 128 ₽",
    zeroTitle: "字节 —— 我们不存储你的任何数据",
    zeroText: "提示词和回复不会被保存，也不会用于训练。日志中只有元数据：模型、token 数和费用。",
  },
});
