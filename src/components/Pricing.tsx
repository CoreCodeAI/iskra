"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SectionHeading from "./SectionHeading";
import Magnetic from "./Magnetic";
import { useI18n } from "@/i18n/I18nProvider";
import { formatNumber } from "@/i18n/text";
import type { Locale } from "@/i18n/config";

gsap.registerPlugin(ScrollTrigger);

/* NOTE: illustrative prices — replace with real tariffs before launch. */
type Row = { model: string; vendor: string; ours: number[]; market: number[] };

const llm: Row[] = [
  { model: "DeepSeek V4.1 Flash", vendor: "deepseek", ours: [7, 28], market: [25, 100] },
  { model: "GLM 5.4", vendor: "zhipu", ours: [48, 150], market: [116, 365] },
  { model: "MiniMax M4", vendor: "minimax", ours: [34, 130], market: [66, 257] },
  { model: "Qwen 3.8 Max", vendor: "alibaba", ours: [68, 205], market: [166, 498] },
  { model: "Kimi K3.1 Pro", vendor: "moonshot", ours: [68, 335], market: [166, 830] },
];

const video: Row[] = [
  { model: "Seedance 2.5 · 720p", vendor: "bytedance", ours: [16], market: [39] },
  { model: "Seedance 2.5 Flash · 480p", vendor: "bytedance", ours: [7], market: [11] },
  { model: "Kling 3.0 Pro · 720p", vendor: "kuaishou", ours: [9], market: [11.6] },
  { model: "Hailuo H3 Max · 768p", vendor: "minimax", ours: [3.2], market: [4.2] },
  { model: "Wan 3.0 · 720p", vendor: "alibaba", ours: [3], market: [4.2] },
];

const PRIORITY = 1.5;

function fmt(locale: Locale, n: number) {
  return n < 10
    ? formatNumber(locale, n, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : formatNumber(locale, Math.round(n), { maximumFractionDigits: 0 });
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

export default function Pricing() {
  const ref = useRef<HTMLElement>(null);
  const { dict, locale } = useI18n();
  const t = dict.pricing;
  const [kind, setKind] = useState<"llm" | "video">("llm");
  const [tier, setTier] = useState<"eco" | "prio">("eco");
  const rows = kind === "llm" ? llm : video;
  const mult = tier === "prio" ? PRIORITY : 1;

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
            <Seg
              value={tier}
              onChange={setTier}
              options={[
                { v: "eco", l: t.tierEco },
                { v: "prio", l: t.tierPrio },
              ]}
            />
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
                  const saving = Math.round((1 - (r.ours[r.ours.length - 1] * mult) / r.market[r.market.length - 1]) * 100);
                  return (
                    <tr key={r.model} className="price-row group border-b border-line/60 transition-colors hover:bg-white/[0.02]">
                      <td className="py-5 pr-4">
                        <div className="font-display text-[16px] md:text-[18px]">{r.model}</div>
                        <div className="font-mono text-[11px] text-dim">{r.vendor}</div>
                      </td>
                      {r.ours.map((v, i) => (
                        <td key={i} className="py-5 pr-4 font-display text-[22px] tabular-nums md:text-[28px]">
                          <Num value={v * mult} locale={locale} />
                          <span className="ml-1 text-[14px] text-muted">₽</span>
                        </td>
                      ))}
                      <td className="py-5 pr-4 font-mono text-[13px] text-dim line-through decoration-ember/60">
                        {r.market.map((m) => fmt(locale, m)).join(" / ")} ₽
                      </td>
                      <td className="py-5 text-right">
                        <span
                          className={`inline-block rounded-full px-3 py-1 font-mono text-[12px] ${
                            saving > 0 ? "bg-spark/15 text-spark-2" : "bg-white/5 text-muted"
                          }`}
                        >
                          {saving > 0 ? `−${saving}%` : t.atMarket}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-5 font-mono text-[11px] text-dim">
            {t.footnote}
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
            <a href="#start" className="btn-spark inline-flex rounded-full px-8 py-4 font-semibold">
              {t.cta}
            </a>
          </Magnetic>
        </div>
      </div>
    </section>
  );
}
