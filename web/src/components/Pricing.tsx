"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SectionHeading from "./SectionHeading";
import Magnetic from "./Magnetic";
import { useI18n } from "@/i18n/I18nProvider";
import { formatNumber } from "@/i18n/text";
import type { Locale } from "@/i18n/config";
import type { PriceTable } from "@/lib/newapi";
import { consoleLinks } from "@/config/site";
import { marketCheckedAt } from "@/config/catalog";

gsap.registerPlugin(ScrollTrigger);


function fmt(locale: Locale, n: number) {
  if (n < 10) return formatNumber(locale, n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // 12.5 ₽ stays 12.5 instead of rounding up to 13; whole prices (16.000004 from ratios) show as 16.
  if (n < 100) return formatNumber(locale, Math.round(n * 10) / 10, { maximumFractionDigits: 1 });
  return formatNumber(locale, Math.round(n), { maximumFractionDigits: 0 });
}

function Num({ value, locale }: { value: number; locale: Locale }) {
  const ref = useRef<HTMLSpanElement>(null);
  const cur = useRef({ v: value });
  useEffect(() => {
    gsap.to(cur.current, {
      v: value,
      duration: 0.9,
      ease: "expo.out",
      onUpdate: () => {
        if (ref.current) ref.current.textContent = fmt(locale, cur.current.v);
      },
    });
  }, [value, locale]);
  return <span ref={ref}>{fmt(locale, value)}</span>;
}

function Seg<T extends string>({
    value,
    options,
    onChange,
  }: {
    value: T;
    options: { v: T; l: string }[];
    onChange: (v: T) => void;
  }) {
  return (
    <div className="relative inline-flex rounded-full border border-line bg-white/[0.03] p-1">
      {options.map((o) => (
        <button
          key={o.v}
          onClick={() => onChange(o.v)}
          className={`relative z-10 rounded-full px-4 py-2 text-[14px] transition-colors duration-300 ${
            value === o.v ? "text-[#170900]" : "text-muted hover:text-ink"
          }`}
        >
          {value === o.v && <span className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-spark-2 to-spark" />}
          {o.l}
        </button>
      ))}
    </div>
  );
}

/** Prices come from New API via the server (`getPriceTable`), with catalog fallbacks. */
export default function Pricing({ table }: { table: PriceTable }) {
  const ref = useRef<HTMLElement>(null);
  const { dict, locale } = useI18n();
  const t = dict.pricing;
  const [kind, setKind] = useState<"llm" | "video">("llm");
  const [tier, setTier] = useState<"eco" | "prio">("eco");
  const rows = kind === "llm" ? table.llm : table.video;
  const hasPriority = table.priorityMultiplier !== null;
  const mult = tier === "prio" && hasPriority ? (table.priorityMultiplier ?? 1) : 1;

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".price-panel", {
        y: 80,
        opacity: 0,
        duration: 1.4,
        ease: "expo.out",
        scrollTrigger: { trigger: ".price-panel", start: "top 85%" },
      });
      gsap.from(".topup-card", {
        y: 60,
        opacity: 0,
        duration: 1.2,
        stagger: 0.1,
        ease: "expo.out",
        scrollTrigger: { trigger: ".topup-grid", start: "top 90%" },
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(".price-row", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.05, ease: "power3.out" });
    }, ref);
    return () => ctx.revert();
  }, [kind]);


  return (
    <section ref={ref} id="pricing" className="relative py-28 md:py-40">
      <div className="mx-auto max-w-[1280px] px-5 md:px-8">
        <SectionHeading
          index="04"
          eyebrow={t.eyebrow}
          title={
            <>
              {t.titleA}
              <span className="text-spark">{t.titleAccent}</span>
            </>
          }
        >
          {t.sub}
        </SectionHeading>

        <div className="price-panel glow-card p-4 md:p-8">
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Seg
              value={kind}
              onChange={setKind}
              options={[
                { v: "llm", l: t.kindLlm },
                { v: "video", l: t.kindVideo },
              ]}
            />
            {hasPriority && (
              <Seg
                value={tier}
                onChange={setTier}
                options={[
                  { v: "eco", l: t.tierEco },
                  { v: "prio", l: t.tierPrio },
                ]}
              />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="border-b border-line font-mono text-[11px] uppercase tracking-[0.14em] text-dim">
                  <th className="py-3 pr-4 font-normal">{t.colModel}</th>
                  {kind === "llm" ? (
                    <>
                      <th className="py-3 pr-4 font-normal">{t.colIn}</th>
                      <th className="py-3 pr-4 font-normal">{t.colOut}</th>
                    </>
                  ) : (
                    <th className="py-3 pr-4 font-normal">{t.colSec}</th>
                  )}
                  <th className="py-3 pr-4 font-normal">{t.colMarket}</th>
                  <th className="py-3 text-right font-normal">{t.colSaving}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const market = r.market?.prices;
                  const saving = market
                    ? Math.round((1 - (r.ours[r.ours.length - 1] * mult) / market[market.length - 1]) * 100)
                    : null;
                  return (
                    <tr key={r.id} className="price-row group border-b border-line/60 transition-colors hover:bg-white/[0.02]">
                      <td className="py-5 pr-4">
                        <div className="font-display text-[16px] md:text-[18px]">{r.label}</div>
                        <div className="font-mono text-[11px] text-dim">{r.vendor}</div>
                      </td>
                      {r.ours.map((v, i) => (
                        <td key={i} className="py-5 pr-4 font-display text-[22px] tabular-nums md:text-[28px]">
                          <Num value={v * mult} locale={locale} />
                          <span className="ml-1 text-[14px] text-muted">₽</span>
                        </td>
                      ))}
                      <td className="py-5 pr-4 font-mono text-[13px] text-dim">
                        {r.market && market ? (
                          <>
                            <div className="line-through decoration-ember/60">
                              {market.map((m) => fmt(locale, m)).join(" / ")} ₽
                            </div>
                            <div className="text-[11px]">{r.market.source}</div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-5 text-right">
                        {saving !== null && (
                          <span
                            className={`inline-block rounded-full px-3 py-1 font-mono text-[12px] ${
                              saving > 0 ? "bg-spark/15 text-spark-2" : "bg-white/5 text-muted"
                            }`}
                          >
                            {saving > 0 ? `−${saving}%` : t.atMarket}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-5 font-mono text-[11px] text-dim">
            {t.footnote.replace("{date}", marketCheckedAt)}
          </p>
        </div>

        <div className="topup-grid mt-4 grid gap-4 md:grid-cols-3">
          {t.topups.map((x) => (
            <div key={x.t} className="topup-card glow-card p-7">
              <div className="font-display text-[20px]">{x.t}</div>
              <p className="mt-2 text-[15px] text-muted">{x.d}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex justify-center">
          <Magnetic>
            <a href={consoleLinks.pricing} className="btn-spark inline-flex rounded-full px-8 py-4 font-semibold">
              {t.cta}
            </a>
          </Magnetic>
        </div>
      </div>
    </section>
  );
}
