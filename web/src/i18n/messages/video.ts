import { defineMessages } from "../define";

const ru = {
  eyebrow: "Видео",
  titleA: "Seedance 2.5.",
  titleAccent: "Кино из одной фразы.",
  sub: "До 30 секунд со звуком, вплоть до 4K. Текст, изображение или референс-видео на входе.",
  prompt: "Северное сияние над заснеженными горами, медленный пролёт камеры, кинематографичный свет, 35 мм",
  promptLabel: "prompt",
  params: "seedance-2.5 · 1080p · 8 с · звук",
  steps: [
    { t: "Промпт", d: "Пишите по-русски — мы сами оптимизируем запрос под модель." },
    { t: "Генерация", d: "Асинхронная задача: очередь, статус и прогресс в реальном времени." },
    { t: "Готово", d: "Webhook на ваш сервер и ссылка на MP4. Сбой — автоматический возврат." },
  ],
  docsLink: "Документация по видео-API",
};

export default defineMessages(ru, {
  en: {
    eyebrow: "Video",
    titleA: "Seedance 2.5.",
    titleAccent: "Cinema from one sentence.",
    sub: "Up to 30 seconds with sound, up to 4K. Text, an image or a reference video as input.",
    prompt: "Northern lights over snow-capped mountains, slow camera fly-through, cinematic lighting, 35 mm",
    promptLabel: "prompt",
    params: "seedance-2.5 · 1080p · 8 s · audio",
    steps: [
      { t: "Prompt", d: "Write in your own language — we optimize the request for the model." },
      { t: "Generation", d: "An async task: queue, status and progress in real time." },
      { t: "Done", d: "A webhook to your server and an MP4 link. If it fails, you're refunded automatically." },
    ],
    docsLink: "Video API docs",
  },
  zh: {
    eyebrow: "视频",
    titleA: "Seedance 2.5。",
    titleAccent: "一句话，一部电影。",
    sub: "最长 30 秒、带音频，最高 4K。支持文本、图片或参考视频输入。",
    prompt: "雪山之上的北极光，镜头缓缓飞越，电影级光影，35 毫米",
    promptLabel: "prompt",
    params: "seedance-2.5 · 1080p · 8 秒 · 音频",
    steps: [
      { t: "提示词", d: "用母语书写即可 —— 我们会针对模型自动优化请求。" },
      { t: "生成", d: "异步任务：队列、状态和进度实时可见。" },
      { t: "完成", d: "Webhook 回调到你的服务器，并附 MP4 链接。生成失败自动退款。" },
    ],
    docsLink: "视频 API 文档",
  },
});
