import { defineMessages } from "../define";

const ru = {
  eyebrow: "Интеграция за минуту",
  titleA: "Поменяйте",
  titleAccent: "одну строку.",
  sub: "OpenAI-совместимый API, нативные форматы Anthropic и Gemini. Официальные SDK работают как есть — меняете только адрес и ключ.",
  /** [highlight, rest] pairs. */
  points: [
    ["Стриминг, function calling, structured output", "всё, к чему вы привыкли"],
    ["Асинхронные видео-задачи", "очередь, статусы, webhooks, отмена"],
    ["Claude Code, Cursor, Cline, n8n, Dify", "подключение одной переменной"],
  ],
  tabVideo: "Видео",
  /** Localized pieces of the code samples (code itself stays identical). */
  code: {
    chatHello: "Привет!",
    chatSql: "Напиши SQL",
    videoComment: "# Асинхронная задача: создать → проверить статус",
    videoPrompt: "Северное сияние над горами",
    pollComment: "# Статус и ссылка на готовое видео",
    agentsComment: "# Кодинг-агенты на китайских моделях",
    openaiComment: "# Codex, Cline, n8n — OpenAI-совместимый адрес",
  },
  scrambleChars: "01ИСКРА/:.",
};

export default defineMessages(ru, {
  en: {
    eyebrow: "One-minute integration",
    titleA: "Change",
    titleAccent: "one line.",
    sub: "An OpenAI-compatible API plus native Anthropic and Gemini formats. Official SDKs work as they are — you only change the URL and the key.",
    points: [
      ["Streaming, function calling, structured output", "everything you're used to"],
      ["Async video tasks", "queue, statuses, webhooks, cancellation"],
      ["Claude Code, Cursor, Cline, n8n, Dify", "connect with a single variable"],
    ],
    tabVideo: "Video",
    code: {
      chatHello: "Hello!",
      chatSql: "Write SQL",
      videoComment: "# Async task: create → poll the status",
      videoPrompt: "Northern lights over the mountains",
      pollComment: "# Status and the finished video URL",
      agentsComment: "# Coding agents on Chinese models",
      openaiComment: "# Codex, Cline, n8n — OpenAI-compatible endpoint",
    },
    scrambleChars: "01ISKRA/:.",
  },
  zh: {
    eyebrow: "一分钟接入",
    titleA: "只改",
    titleAccent: "一行代码。",
    sub: "兼容 OpenAI 的 API，同时支持 Anthropic 和 Gemini 原生格式。官方 SDK 直接可用 —— 只需更换地址和密钥。",
    points: [
      ["流式输出、function calling、structured output", "熟悉的功能一应俱全"],
      ["异步视频任务", "队列、状态、webhook、取消"],
      ["Claude Code、Cursor、Cline、n8n、Dify", "一个环境变量即可接入"],
    ],
    tabVideo: "视频",
    code: {
      chatHello: "你好！",
      chatSql: "写一条 SQL",
      videoComment: "# 异步任务：创建 → 查询状态",
      videoPrompt: "雪山上空的北极光",
      pollComment: "# 查询状态，获取成片链接",
      agentsComment: "# 基于中国模型的编程智能体",
      openaiComment: "# Codex、Cline、n8n：使用 OpenAI 兼容地址",
    },
    scrambleChars: "01ISKRA火花/:.",
  },
});
