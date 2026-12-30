import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Code, H2, link, mono, P, Table } from "@/components/Doc";
import Nav from "@/components/Nav";
import { API_BASE_URL, consoleLinks } from "@/config/site";
import { CHECKED, DEEPSEEK_PATH, measured, officialPrices, sources } from "@/content/deepseek-docs";
import { payment } from "@/content/payment";
import { localeInfo, localeUrl } from "@/i18n/config";
import { getNavLinks } from "@/lib/nav";
import { getPriceList } from "@/lib/newapi";
import { formatRub } from "@/lib/price-list";

/** The console's group whose models this page is about. */
const GROUP = "DeepSeek";

const TITLE = "Как оплатить DeepSeek API из России и сколько он стоит — Искра API";
const DESCRIPTION =
  "Чем пополнить DeepSeek API по официальной справке, что известно о российских картах и сколько стоят токены. " +
  `Замеры на 55 запросах. Искра API: отдельный доступ к DeepSeek. ${payment.short}`;

export async function generateMetadata({ params }: PageProps<"/[lang]/docs/deepseek-api">): Promise<Metadata> {
  const { lang } = await params;
  if (lang !== "ru") return {};
  const url = localeUrl("ru", DEEPSEEK_PATH);
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title: TITLE,
      description: DESCRIPTION,
      locale: localeInfo.ru.ogLocale,
      images: [{ url: "/og/ru.png", width: 1200, height: 630 }],
    },
  };
}

const number = (digits: number, min = 0) =>
  new Intl.NumberFormat("ru-RU", { minimumFractionDigits: min, maximumFractionDigits: digits });
const usd = ([offPeak, peak]: readonly [number, number]) =>
  `$${number(3).format(offPeak)} / $${number(3).format(peak)}`;
/** `0,0036 (0,0033–0,0041)`: the median, then the lowest and the highest. */
const spread = ([median, min, max]: readonly [number, number, number], format: Intl.NumberFormat) =>
  `${format.format(median)} (${format.format(min)}–${format.format(max)})`;

export default async function DeepSeekDocs({ params }: PageProps<"/[lang]/docs/deepseek-api">) {
  const { lang } = await params;
  // Written in Russian only; the proxy never sends a reader to another language's address.
  if (lang !== "ru") notFound();
  const [navLinks, prices] = await Promise.all([getNavLinks(), getPriceList()]);
  const rows = prices?.groups.find((g) => g.name === GROUP)?.rows.filter((r) => r.unit === "tokens") ?? [];

  return (
    <>
      <Nav links={navLinks} />
      <main className="relative mx-auto max-w-[920px] px-6 pb-32 pt-36 md:pt-44">
        <h1 className="font-display text-[clamp(30px,4.6vw,54px)] font-medium leading-[1.1] tracking-[-0.03em]">
          Как оплатить DeepSeek API из России и сколько он стоит
        </h1>
        <p className="mt-6 text-[17px] leading-[1.7] text-ink/90">
          Официальный DeepSeek API оплачивают в личном кабинете DeepSeek. Справка называет четыре способа: PayPal,
          банковская карта, Alipay и WeChat Pay. Карты российских банков в справке и условиях не упомянуты, а издание
          «Код.ру» 23 ноября 2026 года писало, что официально они не поддерживаются.
        </p>
        <p className="mt-4 text-[17px] leading-[1.7] text-ink/90">
          Искра API не пополняет счета DeepSeek и не является партнёром DeepSeek. Это отдельный сервис, через который
          доступны модели DeepSeek: у него свой адрес API, свой ключ и свой баланс. {payment.short}
        </p>
        <p className="mt-3 text-[13px] text-dim">
          Страницы DeepSeek прочитаны, запросы отправлены <time dateTime={CHECKED.iso}>{CHECKED.text}</time>.
        </p>

        <H2 id="official">Как пополнить официальный счёт DeepSeek</H2>
        <P>
          Счёт пополняют на platform.deepseek.com. В {link(sources.topUp, "справке DeepSeek")} сказано: «You can top up
          online via PayPal, bank card, Alipay, or WeChat Pay». То есть DeepSeek принимает PayPal, банковскую карту, Alipay
          и WeChat Pay.
        </P>
        <P>По той же справке остаток на счёте DeepSeek не сгорает, а неиспользованные деньги можно вернуть.</P>

        <H2 id="russian-cards">Можно ли оплатить DeepSeek API российской картой</H2>
        <P>
          Официального ответа мы не нашли. В справке и в {link(sources.terms, "условиях платформы")} карты российских
          банков не названы ни среди принимаемых, ни среди запрещённых. В условиях есть раздел об экспортном контроле и
          санкциях, его стоит прочитать до оплаты.
        </P>
        <P>
          По данным {link(sources.cards, "«Код.ру»")} на 23 ноября 2026 года, российские карты DeepSeek официально не
          поддерживает. Сами мы оплату картой не проверяли.
        </P>

        <H2 id="official-prices">Сколько стоит DeepSeek API у самого DeepSeek</H2>
        <P>
          Цены в долларах за 1 млн токенов. Первое число действует вне пика, второе в часы пик. Источник:{" "}
          {link(sources.prices, "страница цен DeepSeek")}.
        </P>
        <Table
          head={["Модель", "Ввод", "Ввод из кэша", "Вывод"]}
          rows={officialPrices.map((m) => [mono(m.model), usd(m.input), usd(m.cached), usd(m.output)])}
        />
        <P>
          В часы пик DeepSeek берёт вдвое больше. Пик длится с 4:00 до 7:00 и с 9:00 до 13:00 по Москве с понедельника по
          пятницу, кроме государственных праздников Китая.
        </P>
        <P>
          «Код.ру» пишет, что при пополнении в долларах DeepSeek добавляет к сумме НДС 6%. Это мы не проверяли, в сравнении
          ниже налога нет.
        </P>

        <H2 id="iskra-prices">Сколько стоит DeepSeek в Искра API</H2>
        {prices && rows.length > 0 ? (
          <>
            <P>
              Цены в рублях за 1 млн токенов, от времени суток они не зависят. {payment.rubles(prices.rubPerUsd)}
            </P>
            <Table
              head={["Модель", "Ввод", "Ввод из кэша", "Вывод"]}
              rows={rows.map((r) => [
                mono(r.model),
                formatRub(r.price.input),
                r.price.cacheRead === undefined ? "" : formatRub(r.price.cacheRead),
                formatRub(r.price.output),
              ])}
            />
            <P>
              Цены взяты из консоли Искры{" "}
              <time dateTime={prices.readAt.slice(0, 10)}>
                {new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "Europe/Moscow" }).format(new Date(prices.readAt))}
              </time>
              , остальные модели есть на {link(consoleLinks.pricing, "странице цен")}.
            </P>
          </>
        ) : (
          <P>Текущие цены смотрите на {link(consoleLinks.pricing, "странице цен")}, в группе DeepSeek.</P>
        )}
        <P>
          Искра не всегда дешевле. Мы сравнили цены {CHECKED.text} по 82 ₽ за доллар, в расчёте на 1 млн токенов. Вне пика deepseek-flash у DeepSeek
          стоит 12,3 ₽ за ввод и 49,2 ₽ за вывод, в Искре 13 ₽ и 50 ₽. В часы пик официальная цена удваивается, и
          обычный ввод и вывод flash в Искре обходятся дешевле.
        </P>
        <P>
          Модель deepseek-v4-pro вне пика дешевле у DeepSeek: 54,12 ₽ за ввод и 162,36 ₽ за вывод против 110 ₽ и 220 ₽ в
          Искре. Ввод из кэша у DeepSeek дешевле в любое время и для обеих моделей.
        </P>

        <H2 id="tests">Сколько стоят настоящие запросы</H2>
        <P>
          {CHECKED.text[0].toUpperCase() + CHECKED.text.slice(1)} мы отправили через Искра API 55 запросов, по пять на
          каждую строку таблиц. Показана медиана, в скобках минимум и максимум. Суммы взяты из журнала расходов. Время
          измерено с компьютера за пределами России, у вас оно будет другим. Качество ответов мы не сравнивали.
        </P>
        {measured.map((task) => (
          <div key={task.title}>
            <h3 className="mt-8 text-[17px] font-semibold">{task.title}</h3>
            <p className="mt-2 text-[14px] leading-[1.7] text-muted">{task.note}</p>
            <Table
              head={["Модель", "Вывод, токенов", "Списано, ₽", "Время, с"]}
              rows={task.rows.map((r) => [
                mono(r.model),
                spread(r.output, number(0)),
                spread(r.rub, number(4, 4)),
                spread(r.seconds, number(1, 1)),
              ])}
            />
          </div>
        ))}
        <P>
          Больше всего на цену повлияло рассуждение. Оно включено по умолчанию, и его токены оплачиваются как вывод. На
          функции для Python один запрос к deepseek-v4-pro с рассуждением стоил 2,42 ₽, без него 0,04 ₽. Выключается оно
          полем {mono('"thinking": {"type": "disabled"}')} в теле запроса.
        </P>

        <H2 id="formula">Как посчитать стоимость запроса</H2>
        <P>
          Умножьте токены ввода, ввода из кэша и вывода на их цены, сложите и разделите на 1 000 000. Число токенов
          приходит в ответе в поле {mono("usage")}.
        </P>
        <P>
          Пример из замера с документом: 111 токенов обычного ввода по 13 ₽, 3 200 из кэша по 0,65 ₽ и 220 токенов вывода
          по 50 ₽. Получается 14 523 / 1 000 000 = 0,0145 ₽, в журнале списано 0,0146 ₽.
        </P>

        <H2 id="connect">Как подключить DeepSeek через Искра API</H2>
        <ol className="mt-4 list-decimal space-y-2 pl-6 leading-[1.7] text-ink/85">
          <li>{link(consoleLinks.signUp, "Зарегистрируйтесь")} и пополните баланс в {link(consoleLinks.wallet, "кошельке")}.</li>
          <li>Создайте {link(consoleLinks.keys, "ключ")} и выберите для него группу DeepSeek.</li>
          <li>
            Укажите в своей программе базовый адрес {mono(API_BASE_URL)} и этот ключ. Запросы к моделям идут на{" "}
            {mono("/chat/completions")} в формате OpenAI.
          </li>
        </ol>
        <P>Проверить ключ можно бесплатно. Этот запрос возвращает модели, доступные ключу:</P>
        <Code>{`curl ${API_BASE_URL}/models \\
  -H "Authorization: Bearer $ISKRA_API_KEY"`}</Code>
        <P>
          {CHECKED.text[0].toUpperCase() + CHECKED.text.slice(1)} ключ группы DeepSeek получил в ответ{" "}
          {mono("deepseek-flash")}, {mono("deepseek-v4.1-flash")} и {mono("deepseek-v4-pro")}.
        </P>

        <H2 id="iskra-top-up">Как пополнить баланс Искры</H2>
        <P>{payment.short}</P>
        <ul className="mt-4 list-disc space-y-2 pl-6 leading-[1.7] text-ink/85">
          {payment.details.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>

        <H2 id="faq">Частые вопросы</H2>
        {[
          [
            "Может ли Искра пополнить мой счёт на platform.deepseek.com?",
            "Нет. Искра не проводит платежи в DeepSeek. Баланс Искры расходуется только в самой Искре.",
          ],
          [
            "Подойдёт ли к Искре ключ, выданный DeepSeek?",
            "Нет. Для Искры нужен ключ из консоли Искры, а для официального API ключ из кабинета DeepSeek.",
          ],
          [
            "Чем deepseek-flash отличается от deepseek-v4.1-flash?",
            "В документации DeepSeek имя deepseek-flash сейчас ведёт на версию V4.1-Flash. В Искре это два имени с одинаковой ценой.",
          ],
        ].map(([q, a]) => (
          <div key={q}>
            <h3 className="mt-8 text-[17px] font-semibold">{q}</h3>
            <P>{a}</P>
          </div>
        ))}
      </main>
    </>
  );
}
