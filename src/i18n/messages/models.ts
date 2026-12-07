import { defineMessages } from "../define";

const ru = {
  eyebrow: "Модели",
  titleA: "Сильнейшие нейросети Китая.",
  titleAccent: "Один ключ.",
  sub: "Берём модели напрямую у официальных провайдеров — без серых аккаунтов и внезапных блокировок. Один формат запросов, единый баланс в рублях.",
  /** Per-vendor card copy, keyed by vendor id used in the component. */
  vendors: {
    bytedance: {
      tag: "видео + изображения",
      desc: "Кинематографичное видео до 30 секунд со звуком, вплоть до 4K. Текст, фото и референсы на входе.",
    },
    deepseek: { tag: "рассуждения · код", desc: "Лучшее соотношение цены и качества для чатов, агентов и RAG." },
    zhipu: { tag: "агенты · tool calls", desc: "Сильный в агентных сценариях и программировании." },
    moonshot: { tag: "1M контекст", desc: "Длинный контекст для больших кодовых баз и документов." },
    minimax: { tag: "текст + видео", desc: "Быстрые LLM и видеомодели Hailuo в одной линейке." },
    alibaba: { tag: "текст + видео", desc: "Флагманские Qwen и открытые видеомодели Wan." },
  },
};

export default defineMessages(ru, {
  en: {
    eyebrow: "Models",
    titleA: "China's strongest models.",
    titleAccent: "One key.",
    sub: "We source models directly from the official providers — no grey-market accounts, no sudden bans. One request format, one balance in rubles.",
    vendors: {
      bytedance: {
        tag: "video + images",
        desc: "Cinematic video up to 30 seconds with sound, up to 4K. Text, photos and references as input.",
      },
      deepseek: { tag: "reasoning · code", desc: "The best price-to-quality ratio for chat, agents and RAG." },
      zhipu: { tag: "agents · tool calls", desc: "Strong at agentic workflows and coding." },
      moonshot: { tag: "1M context", desc: "Long context for large codebases and documents." },
      minimax: { tag: "text + video", desc: "Fast LLMs and Hailuo video models in one lineup." },
      alibaba: { tag: "text + video", desc: "Flagship Qwen models and open Wan video models." },
    },
  },
  zh: {
    eyebrow: "模型",
    titleA: "中国最强的大模型。",
    titleAccent: "一个密钥。",
    sub: "模型直接来自官方渠道 —— 没有灰色账号，不怕突然封禁。统一的请求格式，统一的卢布余额。",
    vendors: {
      bytedance: {
        tag: "视频 + 图像",
        desc: "电影级视频，最长 30 秒、带音频，最高 4K。支持文本、图片和参考素材输入。",
      },
      deepseek: { tag: "推理 · 编程", desc: "对话、智能体和 RAG 场景下性价比最高的选择。" },
      zhipu: { tag: "智能体 · 工具调用", desc: "擅长智能体任务与编程。" },
      moonshot: { tag: "1M 上下文", desc: "超长上下文，适合大型代码库和长文档。" },
      minimax: { tag: "文本 + 视频", desc: "快速的大语言模型与 Hailuo 视频模型，同一产品线。" },
      alibaba: { tag: "文本 + 视频", desc: "旗舰 Qwen 模型与开源 Wan 视频模型。" },
    },
  },
});
