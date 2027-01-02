import { payment } from "../content/payment.ts";
import { formatRub, type PriceGroup, type PriceRow } from "./price-list.ts";

/**
 * The console's `/pricing` page with its prices already in the HTML.
 *
 * The console answers with a JavaScript shell. This puts a title, a description and a plain price
 * list into that same shell, next to the element the console renders into, and removes the list
 * once the console has drawn its own board. A reader without JavaScript, or a crawler, keeps it.
 */

export type StaticPrices = { groups: PriceGroup[]; rubPerUsd: number; readAt: string };

export const PRICING_TITLE = "API нейросетей: цены на DeepSeek, GPT, Claude и видео — Искра API";
export const PRICING_DESCRIPTION =
  "Сколько стоит API нейросетей: DeepSeek, GLM, MiniMax, GPT, Claude, Gemini, Grok, Seedance, Kling, Wan и Veo. " +
  `Цены за 1 млн токенов, изображение и секунду видео. ${payment.short}`;

const STATIC_ID = "prices-static";
const ROOT = '<div id="root"';

/** The console's Russian names for groups stored under a Chinese one. */
const GROUP_NAMES: Record<string, string> = {
  "Claude 满血自建号池（仅限 CC）": "Claude Full, собственный пул (только Claude Code)",
  "渠道满血Claude （仅限CC）": "Claude Full, канал (только Claude Code)",
  "渠道满血Claude(可外接)": "Claude Full, канал (любой клиент)",
  "Claude(AWS Quick)": "Claude (AWS Quick)",
  "GPT（UltraFast）": "GPT (UltraFast)",
  "GPT生图1-4K": "GPT Изображения 1–4K",
  "Seedance视频": "Seedance Видео",
  "综合生图": "Изображения, разные модели",
  "综合视频": "Видео, разные модели",
};

/** Text models first, then pictures and video. A group missing here comes last. */
const GROUP_ORDER = [
  "DeepSeek", "GLM", "MiniMax", "GPT", "GPT（UltraFast）", "Gemini-Ultra", "Grok", "渠道满血Claude(可外接)",
  "渠道满血Claude （仅限CC）", "Claude 满血自建号池（仅限 CC）", "Claude(AWS Quick)", "GPT生图1-4K", "综合生图", "Seedance视频", "Kling", "WAN",
  "综合视频",
];
const rank = (g: PriceGroup) => (GROUP_ORDER.indexOf(g.name) + GROUP_ORDER.length + 1) % (GROUP_ORDER.length + 1);

const VARIANT_WORDS: Record<string, string> = { silent: "без звука", audio: "со звуком", video: "с видео на входе" };
/** Grok's image quality, which comes first in a label: "low 2K". */
const QUALITY_WORDS: Record<string, string> = { low: "низкое качество,", medium: "среднее качество," };

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const thousands = (n: number) => `${new Intl.NumberFormat("ru-RU").format(n / 1000)} тыс.`;

function note(row: PriceRow): string {
  if (row.unit === "tokens") {
    if (row.upTo) return `контекст до ${thousands(row.upTo)} токенов`;
    return row.above ? `контекст больше ${thousands(row.above)} токенов` : "";
  }
  if (row.unit === "request") return "";
  return row.variant
    .replace(/[a-z]+$/, (word) => VARIANT_WORDS[word] ?? word)
    .replace(/^[a-z]+/, (word) => QUALITY_WORDS[word] ?? word);
}

const UNITS = { second: "Цена за секунду", image: "Цена за изображение", video: "Цена за видео", request: "Цена за запрос" } as const;

type Column = { head: string; cell: (row: PriceRow) => string };

function columns(rows: PriceRow[]): Column[] {
  const token = (key: "input" | "output" | "cacheRead" | "cacheWrite", head: string): Column => ({
    head,
    cell: (r) => {
      const value = r.unit === "tokens" ? r.price[key] : undefined;
      return value === undefined ? "" : formatRub(value);
    },
  });
  const media = (unit: "second" | "image" | "video" | "request"): Column => ({
    head: UNITS[unit],
    cell: (r) => (r.unit === unit ? formatRub(r.rub) : ""),
  });
  return [
    token("input", "Ввод"),
    token("cacheRead", "Ввод из кэша"),
    token("cacheWrite", "Запись в кэш"),
    token("output", "Вывод"),
    media("second"),
    media("image"),
    media("video"),
    media("request"),
  ].filter((c) => rows.some((r) => c.cell(r) !== ""));
}

const groupTitle = (group: PriceGroup) => escapeHtml(GROUP_NAMES[group.name] ?? group.name);

function groupSection(group: PriceGroup, index: number): string {
  const cols = columns(group.rows);
  const tokens = group.rows.some((r) => r.unit === "tokens");
  const rows = group.rows.map((row) => {
    const extra = note(row);
    const name = `<code>${escapeHtml(row.model)}</code>${extra ? ` <span>${escapeHtml(extra)}</span>` : ""}`;
    const cells = cols.map((c) => {
      const value = c.cell(row);
      return `<td${value ? ` data-label="${c.head}"` : ""}>${value}</td>`;
    });
    return `<tr><th scope="row">${name}</th>${cells.join("")}</tr>`;
  });
  return `<section>
<h2 id="prices-${index + 1}">${groupTitle(group)}</h2>
<p>${escapeHtml(group.description)}${tokens ? ". Цены за 1 млн токенов" : ""}.</p>
<table><thead><tr><th scope="col">Модель</th>${cols.map((c) => `<th scope="col">${c.head}</th>`).join("")}</tr></thead>
<tbody>${rows.join("\n")}</tbody></table>
</section>`;
}

const STYLE = `<style>
html:has(#${STATIC_ID}){background:#07060a}
#${STATIC_ID}{max-width:1040px;margin:0 auto;padding:32px 16px 96px;color:#f6f1ea;font:16px/1.6 system-ui,sans-serif}
#${STATIC_ID} a{color:#ffc061}
#${STATIC_ID} h1{margin:32px 0 12px;font-size:clamp(28px,5vw,44px);line-height:1.15;font-weight:700}
#${STATIC_ID} h2{margin:48px 0 4px;font-size:22px;line-height:1.3;font-weight:600}
#${STATIC_ID} p{margin:0 0 12px;max-width:70ch;overflow-wrap:anywhere}
#${STATIC_ID} nav{margin-top:20px;line-height:2}
#${STATIC_ID} section p{color:#aaa4ae;font-size:14px}
#${STATIC_ID} table{width:100%;border-collapse:collapse;font-size:15px}
#${STATIC_ID} th,#${STATIC_ID} td{padding:8px 12px 8px 0;border-top:1px solid #29262e;text-align:left;vertical-align:top;font-weight:400}
#${STATIC_ID} thead th{color:#aaa4ae;font-size:13px}
#${STATIC_ID} td{white-space:nowrap}
#${STATIC_ID} code{overflow-wrap:anywhere}
#${STATIC_ID} th span{display:block;color:#aaa4ae;font-size:13px}
@media(max-width:700px){
#${STATIC_ID} thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#${STATIC_ID} tr{display:block;padding:10px 0;border-top:1px solid #29262e}
#${STATIC_ID} tbody th,#${STATIC_ID} td{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 16px;padding:2px 0;border:0}
#${STATIC_ID} td:empty{display:none}
#${STATIC_ID} td::before{content:attr(data-label);color:#aaa4ae}
}
</style>`;

// The console renders into #root from a deferred script, so the observer is always first.
const REMOVE = `<script>(function(){var s=document.getElementById("${STATIC_ID}"),r=document.getElementById("root");if(s&&r)new MutationObserver(function(m,o){if(r.firstChild){o.disconnect();s.remove()}}).observe(r,{childList:true})})()</script>`;

export function pricesHtml({ groups, rubPerUsd, readAt }: StaticPrices): string {
  const date = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "Europe/Moscow" }).format(new Date(readAt));
  const ordered = [...groups].sort((a, b) => rank(a) - rank(b));
  const contents = ordered.map((g, i) => `<a href="#prices-${i + 1}">${groupTitle(g)}</a>`).join(" · ");
  return `<main id="${STATIC_ID}">
<p><a href="/">Искра API</a> · <a href="/docs/video">Документация по видео</a> · <a href="/docs/deepseek-api">DeepSeek API: оплата и цены</a> · <a href="/sign-up">Получить ключ</a></p>
<h1>Цены на API нейросетей</h1>
<p>${escapeHtml(payment.rubles(rubPerUsd))} ${escapeHtml(payment.short)}</p>
<p>Платите за фактический расход: за токены, изображения, секунды видео или готовый ролик. Одна и та же модель может стоить по-разному в разных группах, группу вы выбираете при создании ключа. Дата цен: <time datetime="${readAt.slice(0, 10)}">${date}</time></p>
<nav>${contents}</nav>
${ordered.map(groupSection).join("\n")}
</main>`;
}

/** The shell with the prices in it, or the shell as it came when it is not the one expected. */
export function withStaticPrices(shell: string, prices: StaticPrices, url: string): string {
  if (!shell.includes(ROOT) || !shell.includes("</head>") || !shell.includes("</body>") || shell.includes(STATIC_ID)) return shell;
  const title = escapeHtml(PRICING_TITLE);
  const description = escapeHtml(PRICING_DESCRIPTION);
  const head = `<link rel="canonical" href="${url}" />
<meta property="og:type" content="website" /><meta property="og:url" content="${url}" />
<meta property="og:title" content="${title}" /><meta property="og:description" content="${description}" />
${STYLE}
</head>`;
  // Replacement text is passed as a function, so a "$" in it is never read as a pattern.
  return shell
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/<meta\s+name="title"[^>]*>/, () => `<meta name="title" content="${title}" />`)
    .replace(/<meta\s+name="description"[^>]*>/, () => `<meta name="description" content="${description}" />`)
    .replace("</head>", () => head)
    .replace(ROOT, () => `${pricesHtml(prices)}\n${ROOT}`)
    .replace("</body>", () => `${REMOVE}</body>`);
}
