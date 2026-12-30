/**
 * The figures behind `/docs/deepseek-api`, a page in Russian only. Iskra's own prices are not
 * here: the page reads them from the console (`lib/newapi.ts`).
 */

export const DEEPSEEK_PATH = "/docs/deepseek-api";

/** The day DeepSeek's pages were read and the test requests were sent. */
export const CHECKED = { iso: "2026-12-30", text: "30 декабря 2026 года" } as const;

export const sources = {
  topUp: "https://static.deepseek.com/faq/index.html?lang=en#/question/top-up",
  terms: "https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html",
  prices: "https://api-docs.deepseek.com/quick_start/pricing/",
  cards: "https://kod.ru/deepseek-api-oplata-sber",
} as const;

/** DeepSeek's own prices, dollars per million tokens: outside peak hours, then in them. */
export const officialPrices = [
  { model: "deepseek-flash", input: [0.15, 0.3], cached: [0.003, 0.006], output: [0.6, 1.2] },
  { model: "deepseek-v4-pro", input: [0.66, 1.32], cached: [0.022, 0.044], output: [1.98, 3.96] },
] as const;

/** Median, lowest and highest of five requests. */
type Spread = readonly [median: number, min: number, max: number];

export type Measured = { model: string; output: Spread; rub: Spread; seconds: Spread };

/** What requests through Iskra cost on `CHECKED`: `rub` is the charge in the usage log. */
export const measured: readonly { title: string; note: string; rows: readonly Measured[] }[] = [
  {
    title: "Определить тональность отзыва одним словом",
    note: "На входе 97 токенов у моделей flash и 150 у deepseek-v4-pro.",
    rows: [
      { model: "deepseek-flash", output: [47, 41, 56], rub: [0.0036, 0.0033, 0.0041], seconds: [2.5, 2.2, 3.5] },
      { model: "deepseek-v4.1-flash", output: [40, 31, 53], rub: [0.0033, 0.0028, 0.0039], seconds: [2.4, 2.0, 3.6] },
      { model: "deepseek-v4-pro", output: [152, 148, 170], rub: [0.05, 0.049, 0.054], seconds: [4.4, 3.6, 4.7] },
    ],
  },
  {
    title: "Написать функцию на Python, рассуждение включено",
    note: "На входе 93 токена у моделей flash и 146 у deepseek-v4-pro. Почти весь вывод здесь занимает рассуждение.",
    rows: [
      { model: "deepseek-flash", output: [1381, 1118, 1487], rub: [0.0702, 0.0571, 0.0756], seconds: [8.8, 8.1, 10.1] },
      { model: "deepseek-v4.1-flash", output: [1766, 892, 2144], rub: [0.0895, 0.0458, 0.1084], seconds: [11.3, 6.6, 12.8] },
      { model: "deepseek-v4-pro", output: [10931, 5466, 14072], rub: [2.4208, 1.2185, 3.1119], seconds: [129.1, 72.2, 171.8] },
    ],
  },
  {
    title: "Та же функция, рассуждение выключено",
    note: "На входе 67 токенов. Модель deepseek-v4.1-flash в этом режиме мы не проверяли.",
    rows: [
      { model: "deepseek-flash", output: [186, 81, 250], rub: [0.0102, 0.0049, 0.0134], seconds: [2.3, 1.9, 2.7] },
      { model: "deepseek-v4-pro", output: [150, 117, 161], rub: [0.0403, 0.0331, 0.0428], seconds: [3.6, 3.1, 4.3] },
    ],
  },
  {
    title: "Ответить на вопрос по документу",
    note:
      "На входе 3 311 токенов у моделей flash и 3 364 у deepseek-v4-pro. Со второго запроса 3 200 и 2 048 из них " +
      "шли по цене кэша, поэтому дороже всего был первый запрос.",
    rows: [
      { model: "deepseek-flash", output: [192, 125, 220], rub: [0.0131, 0.0098, 0.0533], seconds: [4.7, 3.2, 5.7] },
      { model: "deepseek-v4.1-flash", output: [149, 144, 199], rub: [0.011, 0.0107, 0.053], seconds: [4.0, 3.3, 4.3] },
      { model: "deepseek-v4-pro", output: [431, 235, 618], rub: [0.2934, 0.2224, 0.4218], seconds: [8.9, 4.8, 9.9] },
    ],
  },
];
