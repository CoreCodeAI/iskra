import { defineMessages } from "../define";

/* NOTE: answers describe the intended service terms — confirm each promise before launch.
   The same items feed the FAQPage JSON-LD and llms.txt, so keep them factual. */
const ru = {
  eyebrow: "Вопросы",
  titleA: "Коротко ",
  titleAccent: "о главном.",
  askTitle: "Не нашли ответ?",
  askText: "Напишите нам в Telegram — поможем подключиться, подберём модель под задачу и посчитаем бюджет.",
  askCta: "Написать в Telegram",
  items: [
    {
      q: "Нужен ли VPN или зарубежная карта?",
      a: "Нет. API и личный кабинет работают из России без VPN. Пополнение — картой МИР, по СБП или через SberPay, для компаний — по счёту.",
    },
    {
      q: "Подойдёт ли мой код для OpenAI?",
      a: "Да. API совместим с OpenAI: достаточно заменить base_url и ключ. Работают официальные SDK для Python и Node.js, LangChain, LlamaIndex, Cursor, Cline и другие инструменты.",
    },
    {
      q: "Как списываются деньги?",
      a: "Только за фактическое использование: токены для текстовых моделей и секунды для видео. Абонплаты нет, баланс не сгорает. Если видео не сгенерировалось, деньги возвращаются на баланс автоматически.",
    },
    {
      q: "Вы храните мои запросы и ответы?",
      a: "Нет. Мы не сохраняем содержимое запросов, промптов и результатов. Для биллинга хранятся только метаданные: модель, число токенов или секунд и время запроса.",
    },
    {
      q: "Можно работать как юрлицо?",
      a: "Да. Заключаем договор, выставляем счёт, закрывающие документы — УПД через ЭДО. Цены указаны с НДС. Для команд — несколько ключей с отдельными лимитами.",
    },
    {
      q: "Какие лимиты на запросы?",
      a: "Стартовых лимитов хватает для разработки и небольших продуктов. Если нужно больше — напишите нам, поднимем лимиты под вашу нагрузку. Для компаний доступен SLA.",
    },
    {
      q: "Как быстро появляются новые модели?",
      a: "Мы следим за релизами китайских лабораторий и стараемся добавлять новые модели в первые дни после выхода. Новинки сразу появляются в каталоге и в Telegram-канале.",
    },
    {
      q: "Можно генерировать видео без кода?",
      a: "Да. В нашем Telegram-боте можно создавать видео Seedance и общаться с моделями прямо в чате — с тем же балансом, что и в API.",
    },
  ],
};

export default defineMessages(ru, {
  en: {
    eyebrow: "FAQ",
    titleA: "The short ",
    titleAccent: "answers.",
    askTitle: "Didn't find an answer?",
    askText: "Message us on Telegram — we'll help you connect, pick the right model for the job and estimate the budget.",
    askCta: "Message on Telegram",
    items: [
      {
        q: "Do I need a VPN or a foreign card?",
        a: "No. The API and dashboard work from Russia without a VPN. Top up with a Mir card, SBP (Faster Payments) or SberPay; companies can pay by invoice.",
      },
      {
        q: "Will my OpenAI code work?",
        a: "Yes. The API is OpenAI-compatible: just change base_url and the key. Official Python and Node.js SDKs, LangChain, LlamaIndex, Cursor, Cline and other tools work as is.",
      },
      {
        q: "How am I billed?",
        a: "Only for actual usage: tokens for text models and seconds for video. No subscription, and your balance never expires. If a video fails to generate, the money returns to your balance automatically.",
      },
      {
        q: "Do you store my requests and responses?",
        a: "No. We don't keep the content of requests, prompts or outputs. For billing we store metadata only: the model, the number of tokens or seconds, and the request time.",
      },
      {
        q: "Can we work with you as a company?",
        a: "Yes. We sign a contract, issue invoices and provide UPD closing documents via EDO e-document exchange. Prices include VAT. Teams get multiple keys with separate limits.",
      },
      {
        q: "What are the rate limits?",
        a: "The starting limits are enough for development and small products. Need more? Message us and we'll raise them for your load. An SLA is available for companies.",
      },
      {
        q: "How fast do new models arrive?",
        a: "We follow releases from Chinese AI labs and aim to add new models within the first days after launch. New models appear in the catalog and our Telegram channel right away.",
      },
      {
        q: "Can I generate video without code?",
        a: "Yes. Our Telegram bot lets you create Seedance videos and chat with models right in the messenger — using the same balance as the API.",
      },
    ],
  },
  zh: {
    eyebrow: "常见问题",
    titleA: "重点问题，",
    titleAccent: "一次说清。",
    askTitle: "没找到答案？",
    askText: "在 Telegram 上联系我们：帮你完成接入，按需求推荐合适的模型，并估算预算。",
    askCta: "Telegram 联系我们",
    items: [
      {
        q: "需要 VPN 或外币卡吗？",
        a: "不需要。API 和控制台在俄罗斯境内可直接访问，无需 VPN。可用 МИР 卡、SBP 快速支付或 SberPay 充值，企业可凭发票对公转账。",
      },
      {
        q: "原来调用 OpenAI 的代码能直接用吗？",
        a: "可以。API 兼容 OpenAI，只需替换 base_url 和密钥。官方 Python / Node.js SDK、LangChain、LlamaIndex、Cursor、Cline 等工具都能直接使用。",
      },
      {
        q: "如何计费？",
        a: "按实际用量付费：文本模型按 token，视频按秒。没有月费，余额永不过期。视频生成失败时，费用会自动退回余额。",
      },
      {
        q: "你们会保存我的请求和返回内容吗？",
        a: "不会。我们不保存请求、提示词和生成结果的内容。计费只记录元数据：模型、token 数或秒数，以及请求时间。",
      },
      {
        q: "可以以公司身份合作吗？",
        a: "可以。我们签订合同、开具发票，并通过 EDO 电子文档交换提供 UPD 结算单据，价格含增值税。团队可创建多个密钥并分别设置限额。",
      },
      {
        q: "请求有频率限制吗？",
        a: "初始限额足够开发和小型产品使用。需要更高额度请联系我们，我们会按你的负载上调。企业客户可签订 SLA。",
      },
      {
        q: "新模型多久上线？",
        a: "我们持续关注中国各大模型实验室的发布，争取在新模型发布后的头几天内上线，并第一时间同步到模型目录和 Telegram 频道。",
      },
      {
        q: "不写代码能生成视频吗？",
        a: "可以。在我们的 Telegram 机器人里就能直接生成 Seedance 视频、与模型对话，与 API 共用同一个余额。",
      },
    ],
  },
});
