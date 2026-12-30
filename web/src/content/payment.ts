/**
 * What the documentation and the price list say about paying Iskra, in one place, so a change of
 * payment methods is a change of this file.
 *
 * Checked against the console's wallet and its /api/user/topup/info on 2026-12-30.
 */
export const payment = {
  /** One sentence for a description or a summary. */
  short: "Баланс пополняется в USDT или USDC.",
  /** What the ruble figures mean. */
  rubles: (rubPerUsd: number) =>
    `Цены и остаток на балансе указаны в рублях: 1 USDT или 1 USDC зачисляется как ${rubPerUsd} ₽.`,
  /** How a top-up works, one fact per sentence. */
  details: [
    "Сети для USDT и USDC: BNB Smart Chain и Arbitrum. В сети TRON принимается только USDT.",
    "Зачисляется любая сумма от 1 монеты. Перевод меньше 1 монеты ждёт, пока вместе со следующими не наберётся 1 монета.",
    "По данным кошелька, зачисление занимает около минуты, в сети TRON обычно до двух минут.",
    "30 декабря 2026 года мы проверили кошелёк: 1 USDT или 1 USDC зачислялся как 82 ₽.",
    "Банковской картой, через СБП и рублями баланс сейчас пополнить нельзя.",
  ],
} as const;
