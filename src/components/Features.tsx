"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SectionHeading from "./SectionHeading";
import { useI18n } from "@/i18n/I18nProvider";
import { formatNumber } from "@/i18n/text";

gsap.registerPlugin(ScrollTrigger);

const tasks = [
  { id: "task_7f3a", m: "seedance-2.5", res: "1080p", sec: 8 },
  { id: "task_91c2", m: "seedance-2.5-flash", res: "480p", sec: 5 },
  { id: "task_04be", m: "wan-3.0", res: "720p", sec: 6 },
  { id: "task_e55d", m: "hailuo-h3", res: "768p", sec: 6 },
];
const st = ["queued", "processing", "succeeded"] as const;
const stColor = { queued: "text-muted", processing: "text-spark-2", succeeded: "text-[#7bd88f]" };

function TaskFeed() {
  const t = useI18n().dict.features;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1100);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="space-y-2 font-mono text-[12px]">
      {tasks.map((task, i) => {
        const s = st[Math.min(2, Math.max(0, ((tick + i * 2) % 7) - 2))];
        return (
          <div key={task.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-black/30 px-3 py-2.5">
            <span className="text-dim">{task.id}</span>
            <span className="hidden flex-1 truncate text-ink/80 sm:block">{task.m}</span>
            <span className="hidden text-dim md:block">
              {task.res} · {task.sec} {t.sec}
            </span>
            <span className={`w-[90px] text-right transition-colors ${stColor[s]}`}>{s}</span>
          </div>
        );
      })}
      <div className="flex items-center gap-2 pt-1 text-dim">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#7bd88f]" />
        POST {t.hookHost} · task.succeeded · 200
      </div>
    </div>
  );
}

function SpeedBars() {
  const t = useI18n().dict.features;
  return (
    <div className="space-y-4 font-mono text-[12px]">
      {[
        { l: t.tierPrio, w: "100%", s: "1.4s", c: "from-spark-2 to-ember" },
        { l: t.tierEco, w: "100%", s: "3.2s", c: "from-white/40 to-white/10" },
      ].map((b) => (
        <div key={b.l}>
          <div className="mb-1.5 flex justify-between text-muted">
            <span>{b.l}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/[0.05]">
            <div className={`h-full rounded-full bg-gradient-to-r ${b.c}`} style={{ width: b.w, animation: `bar ${b.s} cubic-bezier(.6,0,.2,1) infinite` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function KeyCard() {
  const { dict, locale } = useI18n();
  return (
    <div className="rounded-2xl border border-line bg-black/30 p-4 font-mono text-[12px]">
      <div className="flex items-center justify-between">
        <span className="text-ink">prod-backend</span>
        <span className="text-dim">sk-iskra-…9f2c</span>
      </div>
      <div className="mt-3 flex justify-between text-muted">
        <span>{dict.features.budget}</span>
        <span>
          <span className="text-ink">{formatNumber(locale, 7420)}</span> / {formatNumber(locale, 10000)} ₽
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
        <div className="h-full w-[74%] rounded-full bg-gradient-to-r from-spark-2 to-spark" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {["glm-5.4", "deepseek-*", "IP 185.12.0.0/16"].map((x) => (
          <span key={x} className="rounded-md bg-white/[0.05] px-2 py-0.5 text-ink/70">
            {x}
          </span>
        ))}
      </div>
    </div>
  );
}

function Orbit() {
  const items = ["Claude Code", "Cursor", "Cline", "n8n", "Dify", "LangChain"];
  return (
    <div className="relative mx-auto h-44 w-44">
      <div className="absolute inset-0 rounded-full border border-dashed border-line" />
      <div className="absolute inset-[30%] grid place-items-center rounded-full bg-[radial-gradient(circle,#ffc061,#ff7a1a_45%,transparent_70%)] font-mono text-[10px] font-semibold text-[#170900]">
        MCP
      </div>
      <div className="absolute inset-0 animate-[spin_24s_linear_infinite]">
        {items.map((x, i) => {
          const a = (i / items.length) * Math.PI * 2;
          return (
            <span
              key={x}
              className="absolute left-1/2 top-1/2 whitespace-nowrap rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-ink/80"
              style={{ transform: `translate(-50%,-50%) translate(${Math.cos(a) * 88}px, ${Math.sin(a) * 88}px)` }}
            >
              <span className="inline-block animate-[spin_24s_linear_infinite_reverse]">{x}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function TgChat() {
  const t = useI18n().dict.features;
  return (
    <div className="space-y-2 text-[13px]">
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-r from-spark to-ember px-3.5 py-2 text-[#170900]">
        {t.tgUser}
      </div>
      <div className="w-fit max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-white/[0.04] px-3.5 py-2 text-ink/90">
        {t.tgBot}
        <div className="mt-2 h-20 rounded-lg bg-[linear-gradient(135deg,#3b1030,#ff7a1a55,#120d20)]" />
      </div>
    </div>
  );
}

const tiles = [
  { key: "tasks", c: <TaskFeed />, span: "md:col-span-2" },
  { key: "keys", c: <KeyCard />, span: "" },
  { key: "speed", c: <SpeedBars />, span: "" },
  { key: "agents", c: <Orbit />, span: "" },
  { key: "tg", c: <TgChat />, span: "" },
] as const;

export default function Features() {
  const ref = useRef<HTMLElement>(null);
  const t = useI18n().dict.features;
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".feat-tile").forEach((el, i) => {
        gsap.from(el, {
          y: 90,
          opacity: 0,
          scale: 0.96,
          duration: 1.3,
          delay: (i % 3) * 0.08,
          ease: "expo.out",
          scrollTrigger: { trigger: el, start: "top 90%" },
        });
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={ref} id="features" className="relative py-28 md:py-40">
      <div className="mx-auto max-w-[1280px] px-5 md:px-8">
        <SectionHeading
          index="05"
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

        <div className="grid gap-4 md:grid-cols-3">
          {tiles.map((x) => (
            <article key={x.key} className={`feat-tile glow-card flex flex-col justify-between gap-8 p-7 md:p-8 ${x.span}`}>
              <div>
                <h3 className="font-display text-[22px] tracking-[-0.01em]">{t.tiles[x.key].t}</h3>
                <p className="mt-2 max-w-[460px] text-[15px] text-muted">{t.tiles[x.key].d}</p>
              </div>
              <div>{x.c}</div>
            </article>
          ))}
          <article className="feat-tile glow-card flex flex-col gap-6 p-7 md:col-span-3 md:flex-row md:items-center md:gap-12 md:p-10">
            <div className="font-display text-[96px] font-light leading-none text-spark md:text-[140px]">0</div>
            <div className="max-w-[560px]">
              <h3 className="font-display text-[24px] tracking-[-0.01em] md:text-[30px]">{t.zeroTitle}</h3>
              <p className="mt-2 text-[15px] text-muted">{t.zeroText}</p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
