import { defineMessages } from "../define";

const ru = {
  eyebrow: "Seedance 2.5 уже в API",
  scrambleChars: "ИСКРА01▲◆",
  /** Three title lines: plain (char split) / gradient / plain (char split). */
  title: ["Одна искра —", "все нейросети", "Востока."],
  subLead: "Seedance, DeepSeek, GLM, Qwen, Kimi и MiniMax",
  subRest:
    " через один OpenAI-совместимый API. Оплата картой РФ и по СБП, договор и УПД для компаний. Без VPN и валютных карт.",
  ctaPrimary: "Получить API-ключ",
  ctaSecondary: "Смотреть Seedance",
  meta: ["01 — один ключ", "02 — цены в рублях", "03 — возврат за сбои"],
  /** Request kinds shown in the live ticker, same order as the models in Hero.tsx. */
  ticker: ["видео · 1080p · 8 с", "чат · stream", "агент · tool calls", "код · 1M контекст", "чат · stream", "reasoning"],
  scroll: "scroll",
};

export default defineMessages(ru, {
  en: {
    eyebrow: "Seedance 2.5 is live in the API",
    scrambleChars: "ISKRA01▲◆",
    title: ["One spark —", "every model", "of the East."],
    subLead: "Seedance, DeepSeek, GLM, Qwen, Kimi and MiniMax",
    subRest:
      " through one OpenAI-compatible API. Pay with Russian cards or SBP, with contracts and closing documents for companies. No VPN, no foreign cards.",
    ctaPrimary: "Get an API key",
    ctaSecondary: "Watch Seedance",
    meta: ["01 — one key", "02 — ruble pricing", "03 — refunds on failures"],
    ticker: ["video · 1080p · 8 s", "chat · stream", "agent · tool calls", "code · 1M context", "chat · stream", "reasoning"],
    scroll: "scroll",
  },
  zh: {
    eyebrow: "Seedance 2.5 已上线 API",
    scrambleChars: "火花01▲◆",
    title: ["一点星火，", "连通东方", "所有大模型。"],
    subLead: "Seedance、DeepSeek、GLM、Qwen、Kimi 和 MiniMax",
    subRest:
      "，一个兼容 OpenAI 的 API 全部搞定。支持俄罗斯银行卡和 SBP 快速支付，企业可签合同、开具 UPD 结算单据。无需 VPN，无需外币卡。",
    ctaPrimary: "获取 API 密钥",
    ctaSecondary: "观看 Seedance",
    meta: ["01 — 一个密钥", "02 — 卢布计价", "03 — 失败自动退款"],
    ticker: ["视频 · 1080p · 8 秒", "对话 · 流式", "智能体 · 工具调用", "编程 · 1M 上下文", "对话 · 流式", "推理"],
    scroll: "向下滚动",
  },
});
