"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SectionHeading from "./SectionHeading";
import { useI18n } from "@/i18n/I18nProvider";

gsap.registerPlugin(ScrollTrigger);

const rowA = ["Seedance 2.5", "DeepSeek V4.1", "GLM 5.4", "Kimi K3.1 Pro", "MiniMax M4", "Qwen 3.8 Max", "Kling 4.0", "Wan 3.0"];
const rowB = ["Seedream 5.0", "Hailuo H3", "Seedance 2.5 Flash", "DeepSeek V4 Pro", "Qwen 4 Max", "GLM 5.3 Flash", "Hunyuan HY4", "MiMo V2.6"];

type VendorId = "bytedance" | "deepseek" | "zhipu" | "moonshot" | "minimax" | "alibaba";

const vendors: { id: VendorId; vendor: string; name: string; models: string[]; wide?: boolean }[] = [
  {
    id: "bytedance",
    vendor: "ByteDance",
    name: "Seedance · Seedream",
    models: ["seedance-2.5", "seedance-2.5-flash", "seedance-2.0", "seedream-5.0"],
    wide: true,
  },
  { id: "deepseek", vendor: "DeepSeek", name: "DeepSeek V4", models: ["deepseek-v4.1-flash", "deepseek-v4-pro"] },
  { id: "zhipu", vendor: "Zhipu", name: "GLM 5", models: ["glm-5.4", "glm-5.3-flash"] },
  { id: "moonshot", vendor: "Moonshot", name: "Kimi K3", models: ["kimi-k3.1-pro", "kimi-k3"] },
  { id: "minimax", vendor: "MiniMax", name: "MiniMax M4 · Hailuo", models: ["minimax-m4", "minimax-m3.1-flash", "hailuo-h3"] },
  { id: "alibaba", vendor: "Alibaba", name: "Qwen · Wan", models: ["qwen-3.8-max", "qwen-4-max", "wan-3.0"] },
];

function Row({ items, reverse = false, dur = "48s" }: { items: string[]; reverse?: boolean; dur?: string }) {
  const doubled = [...items, ...items];
  return (
    <div className="mask-fade-x overflow-hidden py-3">
      <div className={`marquee-track ${reverse ? "reverse" : ""}`} style={{ ["--dur" as string]: dur }}>
        {doubled.map((m, i) => (
          <span key={i} className="mx-3 flex shrink-0 items-center gap-6 font-display text-[clamp(28px,4.4vw,64px)] font-light tracking-[-0.02em] text-ink/85">
            {m}
            <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden className="opacity-80">
              <path d="M16 2 L17.4 14.6 L30 16 L17.4 17.4 L16 30 L14.6 17.4 L2 16 L14.6 14.6 Z" fill="#ff7a1a" />
            </svg>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Models() {
  const ref = useRef<HTMLElement>(null);
  const t = useI18n().dict.models;

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".vendor-card", {
        y: 80,
        opacity: 0,
        rotateX: -12,
        transformOrigin: "top center",
        duration: 1.3,
        ease: "expo.out",
        stagger: 0.08,
        scrollTrigger: { trigger: ".vendor-grid", start: "top 80%" },
      });
      // skew marquee by scroll velocity
      const rows = gsap.utils.toArray<HTMLElement>(".mq-row");
      const skewTo = rows.map((r) => gsap.quickTo(r, "skewX", { duration: 0.6, ease: "power3.out" }));
      ScrollTrigger.create({
        trigger: ref.current,
        onUpdate: (self) => {
          const v = gsap.utils.clamp(-8, 8, self.getVelocity() / -250);
          skewTo.forEach((fn) => fn(v));
        },
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={ref} id="models" className="relative py-28 md:py-40">
      <div className="mb-20 md:mb-28">
        <div className="mq-row">
          <Row items={rowA} />
        </div>
        <div className="mq-row">
          <Row items={rowB} reverse dur="56s" />
        </div>
      </div>

      <div className="mx-auto max-w-[1280px] px-5 md:px-8">
        <SectionHeading
          index="01"
          eyebrow={t.eyebrow}
          title={
            <>
              {t.titleA} <span className="text-spark">{t.titleAccent}</span>
            </>
          }
        >
          {t.sub}
        </SectionHeading>

        <div className="vendor-grid grid gap-4 [perspective:1200px] md:grid-cols-3">
          {vendors.map((v) => (
            <article
              key={v.id}
              className={`vendor-card glow-card group flex flex-col justify-between p-7 md:p-8 ${
                v.wide ? "min-h-[340px] md:col-span-2 md:row-span-2" : "min-h-[260px]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between font-mono text-[12px] uppercase tracking-[0.16em] text-muted">
                  <span>{v.vendor}</span>
                  <span className="rounded-full border border-line px-2.5 py-1 normal-case tracking-normal">{t.vendors[v.id].tag}</span>
                </div>
                <h3 className={`mt-6 font-display font-medium tracking-[-0.02em] ${v.wide ? "text-[clamp(32px,4vw,56px)]" : "text-[28px]"}`}>
                  {v.wide ? <span className="text-spark">{v.name}</span> : v.name}
                </h3>
                <p className={`mt-3 text-muted ${v.wide ? "max-w-[460px] text-[17px]" : "text-[15px]"}`}>{t.vendors[v.id].desc}</p>
              </div>
              {v.wide && (
                <div className="pointer-events-none relative my-8 hidden h-24 overflow-hidden md:block" aria-hidden>
                  {/* film strip */}
                  <div className="marquee-track gap-3" style={{ ["--dur" as string]: "26s" }}>
                    {Array.from({ length: 16 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-24 w-40 shrink-0 rounded-xl border border-line"
                        style={{
                          background: `linear-gradient(${120 + i * 23}deg, hsl(${18 + (i % 5) * 9} 90% ${14 + (i % 3) * 6}%), hsl(${260 + (i % 4) * 12} 40% 8%))`,
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-6 flex flex-wrap gap-1.5">
                {v.models.map((m) => (
                  <code key={m} className="rounded-md bg-white/[0.04] px-2 py-1 font-mono text-[12px] text-ink/75 transition-colors group-hover:text-spark-2">
                    {m}
                  </code>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
