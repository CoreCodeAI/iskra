import { defineMessages } from "../define";

/** SEO / GEO: page metadata, share card text and structured-data descriptions. */
const ru = {
  siteName: "Искра API",
  title: "Искра API — все нейросети Востока по одному ключу",
  description:
    "Seedance, DeepSeek, GLM, Qwen, Kimi и MiniMax через один OpenAI-совместимый API. Оплата в рублях, договор и УПД для бизнеса.",
  keywords: [
    "Seedance API",
    "DeepSeek API",
    "GLM API",
    "Qwen API",
    "Kimi API",
    "MiniMax API",
    "API нейросетей",
    "китайские нейросети API",
    "API для видео нейросети",
    "оплата в рублях",
  ],
  ogAlt: "Искра API — все нейросети Востока по одному ключу",
  /** One-paragraph factual summary used in JSON-LD and llms.txt (answer engines quote this). */
  summary:
    "Искра API — российский API-шлюз к китайским нейросетям: видеомодели Seedance (ByteDance), Kling, Hailuo и Wan, языковые модели DeepSeek, GLM (Zhipu), Qwen (Alibaba), Kimi (Moonshot) и MiniMax. Один OpenAI-совместимый ключ, оплата в рублях картой МИР, по СБП или по счёту, договор и УПД для юрлиц, работа без VPN.",
  serviceType: "API-шлюз к нейросетям",
};

export default defineMessages(ru, {
  en: {
    siteName: "Iskra API",
    title: "Iskra API — every AI model of the East, one key",
    description:
      "Seedance, DeepSeek, GLM, Qwen, Kimi and MiniMax through one OpenAI-compatible API. Pay in rubles, with contracts and closing documents for businesses in Russia.",
    keywords: [
      "Seedance API",
      "DeepSeek API",
      "GLM API",
      "Qwen API",
      "Kimi API",
      "MiniMax API",
      "Chinese LLM API",
      "AI API Russia",
      "video generation API",
      "pay in rubles",
    ],
    ogAlt: "Iskra API — every AI model of the East, one key",
    summary:
      "Iskra API is a Russia-based API gateway to Chinese AI models: Seedance (ByteDance), Kling, Hailuo and Wan for video, and DeepSeek, GLM (Zhipu), Qwen (Alibaba), Kimi (Moonshot) and MiniMax for text. One OpenAI-compatible key, payment in rubles by Mir card, SBP or invoice, contracts and UPD closing documents for companies, no VPN required.",
    serviceType: "AI model API gateway",
  },
  zh: {
    siteName: "Iskra API",
    title: "Iskra API — 一个密钥，接入所有中国大模型",
    description:
      "通过一个兼容 OpenAI 的 API 调用 Seedance、DeepSeek、GLM、Qwen、Kimi 和 MiniMax。卢布付款，为在俄企业提供合同与结算单据。",
    keywords: [
      "Seedance API",
      "DeepSeek API",
      "GLM API",
      "通义千问 API",
      "Kimi API",
      "MiniMax API",
      "俄罗斯 大模型 API",
      "中国大模型 俄罗斯",
      "视频生成 API",
      "卢布支付",
    ],
    ogAlt: "Iskra API — 一个密钥，接入所有中国大模型",
    summary:
      "Iskra API 是一家位于俄罗斯的中国大模型 API 网关：视频模型 Seedance（字节跳动）、可灵 Kling、海螺 Hailuo、通义万相 Wan，语言模型 DeepSeek、GLM（智谱）、Qwen（阿里巴巴）、Kimi（月之暗面）和 MiniMax。一个兼容 OpenAI 的密钥，支持 МИР 卡、SBP 快速支付或对公转账以卢布付款，可为企业签订合同并提供 UPD 结算单据，无需 VPN。",
    serviceType: "大模型 API 网关",
  },
});
