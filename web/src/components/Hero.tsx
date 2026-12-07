"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import dynamic from "next/dynamic";

// three.js (~540 KB) ships in its own chunk, fetched after the page is interactive.
const BlackHole = dynamic(() => import("./BlackHole"), { ssr: false });
import Magnetic from "./Magnetic";
import { useI18n } from "@/i18n/I18nProvider";
import { API_URL, consoleLinks } from "@/config/site";

gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin);

/** Live ticker requests; the human-readable kind comes from `dict.hero.ticker[i]`. */
const ticker = [
  { m: "bytedance/seedance-2.5", s: "succeeded" },
  { m: "deepseek/deepseek-v4.1-flash", s: "200 OK" },
  { m: "zhipu/glm-5.4", s: "200 OK" },
  { m: "moonshot/kimi-k3.1-pro", s: "200 OK" },
  { m: "minimax/minimax-m4", s: "200 OK" },
  { m: "alibaba/qwen-3.8-max", s: "200 OK" },
];

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  const { dict } = useI18n();
  const h = dict.hero;
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % ticker.length), 2200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const split = SplitText.create(".hero-title .ln-split", { type: "chars" });
      const tl = gsap.timeline({ defaults: { ease: "expo.out" }, delay: 0.35 });
      tl.from(split.chars, { yPercent: 70, opacity: 0, filter: "blur(14px)", duration: 1.5, stagger: 0.028 })
        .fromTo(
          ".hero-title .ln-grad",
          { clipPath: "inset(0 100% 0 0)", x: -30 },
          { clipPath: "inset(0 0% 0 0)", x: 0, duration: 1.8, ease: "expo.inOut" },
          0.35,
        )
        .to(".hero-eyebrow-text", { duration: 1.2, scrambleText: { text: h.eyebrow, chars: h.scrambleChars, speed: 0.6 } }, 0.2)
        .from(".hero-eyebrow", { opacity: 0, y: 12, duration: 1 }, 0.1)
        .from(".hero-sub", { opacity: 0, y: 24, duration: 1.2 }, 0.7)
        .from(".hero-cta > *", { opacity: 0, y: 24, duration: 1.1, stagger: 0.1 }, 0.85)
        .from(".hero-meta > *", { opacity: 0, y: 16, duration: 1, stagger: 0.08 }, 1.05)
        .from(".hero-ticker", { opacity: 0, x: 40, duration: 1.4 }, 1.1);

      // parallax out on scroll
      gsap.to(".hero-copy", {
        yPercent: -18,
        opacity: 0,
        ease: "none",
        scrollTrigger: { trigger: root.current, start: "top top", end: "bottom 20%", scrub: true },
      });
    }, root);
    return () => ctx.revert();
  }, [h.eyebrow, h.scrambleChars]);

  const t = ticker[tick];

  return (
    <section ref={root} id="top" className="relative h-[100svh] min-h-[680px] w-full overflow-hidden">
      <BlackHole className="absolute inset-0" />
      {/* vignette + bottom fade */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_70%_40%,transparent_40%,#07060a_95%)]" />
      {/* keep copy legible: darken the text side */}
      <div className="pointer-events-none absolute inset-0 hidden bg-[linear-gradient(90deg,#07060a_0%,rgb(7_6_10/0.82)_28%,rgb(7_6_10/0.35)_46%,transparent_60%)] md:block" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#07060a_0%,rgb(7_6_10/0.85)_38%,transparent_62%)] md:hidden" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-bg" />

      <div className="hero-copy relative z-10 mx-auto flex h-full max-w-[1280px] flex-col justify-end px-5 pb-16 md:justify-center md:px-8 md:pb-0">
        <div className="hero-eyebrow mb-7 inline-flex w-fit items-center gap-2.5 rounded-full border border-line bg-white/[0.03] px-3.5 py-1.5 text-[13px] text-muted backdrop-blur">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-spark opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-spark-2" />
          </span>
          <span className="hero-eyebrow-text font-mono">{h.eyebrow}</span>
        </div>

        <h1 className="hero-title font-display text-[clamp(44px,8.4vw,128px)] font-medium leading-[1.02] tracking-[-0.035em]">
          <span className="ln-split block">{h.title[0]}</span>
          <span className="ln-grad block w-fit pb-[0.06em] text-spark">{h.title[1]}</span>
          <span className="ln-split block">{h.title[2]}</span>
        </h1>

        <p className="hero-sub mt-8 max-w-[560px] text-[17px] leading-relaxed text-muted md:text-[19px]">
          <span className="text-ink">{h.subLead}</span>
          {h.subRest}
        </p>

        <div className="hero-cta mt-10 flex flex-wrap items-center gap-3">
          <Magnetic>
            <a href={consoleLinks.signUp} className="btn-spark inline-flex items-center gap-2 rounded-full px-7 py-4 text-[16px] font-semibold">
              {h.ctaPrimary}
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              </svg>
            </a>
          </Magnetic>
          <Magnetic>
            <a href="#video" className="inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] px-7 py-4 text-[16px] backdrop-blur transition-colors hover:border-white/25">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-ink text-bg">
                <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden>
                  <path d="M1 0.5v7l6-3.5z" fill="currentColor" />
                </svg>
              </span>
              {h.ctaSecondary}
            </a>
          </Magnetic>
        </div>

        <div className="hero-meta mt-12 hidden flex-wrap gap-x-10 gap-y-3 font-mono text-[12px] uppercase tracking-[0.14em] text-dim md:flex">
          {h.meta.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      </div>

      {/* live request ticker */}
      <div className="hero-ticker absolute bottom-10 right-8 z-10 hidden w-[340px] rounded-2xl border border-line bg-bg/60 p-4 font-mono text-[12px] backdrop-blur-xl lg:block">
        <div className="mb-3 flex items-center justify-between text-dim">
          <span>{new URL(API_URL).host}</span>
          <span className="flex items-center gap-1.5 text-[#7bd88f]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7bd88f]" />
            online
          </span>
        </div>
        <div key={tick} className="animate-[tickIn_.6s_cubic-bezier(.16,1,.3,1)]">
          <div className="text-ink">{t.m}</div>
          <div className="mt-1 flex justify-between text-muted">
            <span>{h.ticker[tick]}</span>
            <span className="text-spark-2">{t.s}</span>
          </div>
        </div>
        <div className="mt-3 h-px w-full overflow-hidden bg-line">
          <div key={`b${tick}`} className="h-full bg-gradient-to-r from-spark-2 to-ember animate-[bar_2.2s_linear]" />
        </div>
      </div>

      <div className="absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-dim md:flex">
        <span>{h.scroll}</span>
        <span className="relative h-10 w-px overflow-hidden bg-line">
          <span className="absolute inset-x-0 top-0 h-1/2 animate-[drip_1.8s_ease-in-out_infinite] bg-spark" />
        </span>
      </div>
    </section>
  );
}
