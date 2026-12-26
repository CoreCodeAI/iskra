import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import Nav from "@/components/Nav";
import { API_BASE_URL, CONSOLE_URL, consoleLinks } from "@/config/site";
import videoDocs, { pythonExample, videoGroups } from "@/content/video-docs";
import { hasLocale, hreflangAlternates, localeInfo, localeUrl } from "@/i18n/config";
import { getNavLinks } from "@/lib/nav";

const PATH = "/docs/video";
const TASK_LOG_URL = `${CONSOLE_URL}/usage-logs/task`;

export async function generateMetadata({ params }: PageProps<"/[lang]/docs/video">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = videoDocs[lang];
  return {
    title: t.title,
    description: t.description,
    alternates: { canonical: localeUrl(lang, PATH), languages: hreflangAlternates(PATH) },
    openGraph: {
      type: "article",
      url: localeUrl(lang, PATH),
      title: t.title,
      description: t.description,
      locale: localeInfo[lang].ogLocale,
      images: [{ url: `/og/${lang}.png`, width: 1200, height: 630 }],
    },
  };
}

function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mt-16 scroll-mt-28 font-display text-[clamp(22px,2.4vw,30px)] font-medium tracking-[-0.02em]">
      {children}
    </h2>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="mt-4 leading-[1.75] text-ink/85">{children}</p>;
}

function Code({ children }: { children: string }) {
  return (
    <pre className="mt-4 overflow-x-auto rounded-2xl border border-line bg-bg-2 p-5 font-mono text-[13px] leading-[1.65] text-ink/90">
      <code>{children}</code>
    </pre>
  );
}

function Table({ head, rows }: { head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full border-collapse text-left text-[14px] leading-[1.6]">
        <thead>
          <tr className="bg-white/[0.03] text-muted">
            {head.map((h) => (
              <th key={h} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-line align-top">
              {row.map((cell, j) => (
                <td key={j} className="px-4 py-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const mono = (s: string) => <code className="font-mono text-[13px] text-spark-2">{s}</code>;

export default async function VideoDocs({ params }: PageProps<"/[lang]/docs/video">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = videoDocs[lang];
  const navLinks = await getNavLinks();
  const rub = new Intl.NumberFormat(localeInfo[lang].intl, { maximumFractionDigits: 2 });
  const link = (href: string, text: string) => (
    <a href={href} className="text-spark-2 underline decoration-spark-2/40 underline-offset-4 hover:decoration-spark-2">
      {text}
    </a>
  );

  const submit = `curl ${API_BASE_URL}/videos \\
  -H "Authorization: Bearer sk-..." \\
  -H "Content-Type: application/json" \\
  -d '{"model": "seedance-2.5-480p", "prompt": "${t.flow.prompt}", "duration": 5, "ratio": "16:9"}'
# {"id":"task_…","task_id":"task_…","status":"queued","model":"seedance-2.5-480p","created_at":1766200000}`;
  const poll = `curl ${API_BASE_URL}/videos/task_xxx \\
  -H "Authorization: Bearer sk-..."`;
  const download = `curl ${API_BASE_URL}/videos/task_xxx/content \\
  -H "Authorization: Bearer sk-..." -o aurora.mp4`;
  const failed = `{"id": "task_xxx", "object": "video", "model": "seedance-2.5-480p", "status": "failed", "error": {"code": "video_generation_failed", "message": "…"}}`;

  return (
    <>
      <Nav links={navLinks} />
      <main className="relative mx-auto max-w-[920px] px-6 pb-32 pt-36 md:pt-44">
        <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-spark">{t.eyebrow}</p>
        <h1 className="mt-4 font-display text-[clamp(36px,5vw,60px)] font-medium leading-[1.05] tracking-[-0.03em]">{t.h1}</h1>
        <p className="mt-3 text-[13px] text-dim">{t.updated}</p>
        <p className="mt-6 text-[17px] leading-[1.7] text-ink/90">{t.lead}</p>

        <dl className="mt-8 grid gap-x-6 gap-y-3 rounded-2xl border border-line p-5 text-[14px] leading-[1.6] md:grid-cols-[140px_1fr]">
          <dt className="text-muted">{t.facts.base}</dt>
          <dd>{mono(API_BASE_URL)}</dd>
          <dt className="text-muted">{t.facts.endpoints}</dt>
          <dd>{t.facts.endpointsValue}</dd>
          <dt className="text-muted">{t.facts.key}</dt>
          <dd>
            {t.facts.keyValue} · {link(consoleLinks.keys, t.models.keysLink)}
          </dd>
          <dt className="text-muted">{t.facts.price}</dt>
          <dd>
            {t.facts.priceValue} {link(consoleLinks.pricing, t.facts.priceLink)}
          </dd>
          <dt className="text-muted">{t.facts.ai}</dt>
          <dd>
            {t.facts.aiValue} {mono(localeUrl(lang, PATH))}
          </dd>
        </dl>

        <H2 id="for-ai">{t.forAi.title}</H2>
        <P>{t.forAi.intro}</P>
        <Code>{t.forAi.prompt}</Code>

        <H2 id="models">{t.models.title}</H2>
        <P>{t.models.note}</P>
        {videoGroups.map((g) => (
          <div key={g.group}>
            <h3 className="mt-8 font-mono text-[14px] text-muted">
              {g.group} {t.models.groupSuffix}
            </h3>
            <Table
              head={t.models.head}
              rows={g.models.map((m) => [
                mono(m.name),
                `${rub.format(m.rub)}${m.rubMax ? `–${rub.format(m.rubMax)}` : ""} ${m.perRequest ? t.models.perRequest : t.models.perSecond}`,
                t.models.seconds(m.min, m.max),
                t.models.refs[m.refs],
              ])}
            />
          </div>
        ))}
        {t.models.after.map((s) => (
          <P key={s}>{s}</P>
        ))}

        <H2 id="flow">{t.flow.title}</H2>
        <P>{t.flow.step1}</P>
        <Code>{submit}</Code>
        <P>{t.flow.step1After}</P>
        <P>{t.flow.step2}</P>
        <Code>{poll}</Code>
        <P>{t.flow.step3}</P>
        <Code>{download}</Code>
        <P>{t.flow.timing}</P>

        <H2 id="submit-result">{t.submit.title}</H2>
        <P>{t.submit.intro}</P>
        <Table head={t.submit.head} rows={t.submit.rows} />
        <P>{link(TASK_LOG_URL, t.submit.logLink)}</P>

        <H2 id="status">{t.status.title}</H2>
        <Table head={t.status.head} rows={t.status.rows.map(([s, a, b]) => [mono(s), a, b])} />
        <P>{t.status.failedNote}</P>
        <Code>{failed}</Code>
        <P>{t.status.owner}</P>

        <H2 id="download">{t.download.title}</H2>
        <P>{t.download.text}</P>
        <ul className="mt-4 list-disc space-y-2 pl-6 leading-[1.7] text-ink/85">
          {t.download.points.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>

        <H2 id="params">{t.params.title}</H2>
        <P>{t.params.intro}</P>
        <Table head={t.params.head} rows={t.params.rows.map(([k, v]) => [mono(k), v])} />
        <P>{t.params.after}</P>

        <H2 id="media">{t.media.title}</H2>
        <P>{t.media.text}</P>

        <H2 id="errors">{t.errors.title}</H2>
        <P>{t.errors.intro}</P>
        <Table head={t.errors.head} rows={t.errors.rows} />

        <H2 id="python">{t.python.title}</H2>
        <P>{t.python.intro}</P>
        <Code>{pythonExample(API_BASE_URL)}</Code>

        <H2 id="resell">{t.resell.title}</H2>
        <ul className="mt-4 space-y-3 leading-[1.7] text-ink/85">
          {t.resell.items.map(([head, body]) => (
            <li key={head}>
              <strong className="font-semibold text-ink">{head}</strong> {body}
            </li>
          ))}
        </ul>

        <H2 id="faq">{t.faq.title}</H2>
        <div className="mt-4 divide-y divide-line rounded-2xl border border-line">
          {t.faq.items.map(([q, a]) => (
            <details key={q} className="group px-5 py-4">
              <summary className="cursor-pointer font-medium">{q}</summary>
              <p className="mt-3 leading-[1.7] text-ink/80">{a}</p>
            </details>
          ))}
        </div>
      </main>
    </>
  );
}
