import { defineMessages } from "../define";

/** Final call-to-action + footer. */
const ru = {
  word: "ИСКРА",
  title: "Зажгите свой проект сегодня.",
  text: "Регистрация за минуту, ключ — сразу. Бесплатные модели для теста, пополнение от 100 ₽.",
  primary: "Получить API-ключ",
  secondary: "Написать в Telegram",
  tagline: "Все нейросети Востока по одному ключу. Оплата в рублях, документы для бизнеса.",
  columns: [
    { title: "Продукт", links: ["Модели", "Цены", "Видео-студия", "Telegram-бот", "Статус"] },
    { title: "Разработчикам", links: ["Документация", "API-справочник", "MCP-сервер", "llms.txt", "Примеры"] },
    { title: "Компания", links: ["Для бизнеса", "Партнёрская программа", "Оферта", "Политика данных", "Контакты"] },
  ],
  copyright: "© 2026 Искра API · iskraapi.com",
  madeWith: "Сделано с искрой ✦",
};

export default defineMessages(ru, {
  en: {
    word: "ISKRA",
    title: "Ignite your project today.",
    text: "Sign up in a minute and get your key instantly. Free models for testing, top-ups from 100 ₽.",
    primary: "Get an API key",
    secondary: "Message on Telegram",
    tagline: "Every AI model of the East with one key. Pay in rubles, documents for business.",
    columns: [
      { title: "Product", links: ["Models", "Pricing", "Video studio", "Telegram bot", "Status"] },
      { title: "Developers", links: ["Docs", "API reference", "MCP server", "llms.txt", "Examples"] },
      { title: "Company", links: ["For business", "Partner program", "Terms of service", "Data policy", "Contacts"] },
    ],
    copyright: "© 2026 Iskra API · iskraapi.com",
    madeWith: "Made with a spark ✦",
  },
  zh: {
    word: "ISKRA",
    title: "今天，就点燃你的项目。",
    text: "一分钟注册，立即获得密钥。提供免费模型用于测试，最低充值 100 ₽。",
    primary: "获取 API 密钥",
    secondary: "Telegram 联系我们",
    tagline: "一个密钥，接入所有中国大模型。卢布付款，企业单据齐全。",
    columns: [
      { title: "产品", links: ["模型", "价格", "视频工作室", "Telegram 机器人", "服务状态"] },
      { title: "开发者", links: ["文档", "API 参考", "MCP 服务器", "llms.txt", "示例"] },
      { title: "公司", links: ["企业服务", "合作伙伴计划", "服务条款", "数据政策", "联系我们"] },
    ],
    copyright: "© 2026 Iskra API · iskraapi.com",
    madeWith: "以火花铸成 ✦",
  },
});
