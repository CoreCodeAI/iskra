"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import SectionHeading from "./SectionHeading";
import { useI18n } from "@/i18n/I18nProvider";
import type { Dictionary } from "@/i18n/types";
import { API_BASE_URL, API_URL } from "@/config/site";

gsap.registerPlugin(ScrollTrigger, ScrambleTextPlugin);

type Line = { t: string; k?: "add" | "del" | "c" };

type Tab = { id: string; label: string; file: string; lines: Line[] };

/** Code stays identical across locales; only comments, prompts and messages are localized. */
function buildTabs(t: Dictionary["api"]): Tab[] {
  const c = t.code;
  return [
    {
      id: "py",
      label: "Python",
      file: "main.py",
      lines: [
        { t: "from openai import OpenAI" },
        { t: "" },
        { t: "client = OpenAI(" },
        { t: '    base_url="https://api.openai.com/v1",', k: "del" },
        { t: `    base_url="${API_BASE_URL}",`, k: "add" },
        { t: '    api_key="sk-iskra-••••••••",' },
        { t: ")" },
        { t: "" },
        { t: "resp = client.chat.completions.create(" },
        { t: '    model="deepseek-v4.1-flash",' },
        { t: `    messages=[{"role": "user", "content": "${c.chatHello}"}],` },
        { t: ")" },
      ],
    },
    {
      id: "video",
      label: t.tabVideo,
      file: "seedance.sh",
      lines: [
        { t: c.videoComment, k: "c" },
        { t: `curl ${API_BASE_URL}/video/generations \\`, k: "add" },
        { t: '  -H "Authorization: Bearer $ISKRA_KEY" \\' },
        { t: "  -d '{" },
        { t: '    "model": "seedance-2.5-720p",' },
        { t: `    "prompt": "${c.videoPrompt}",` },
        { t: '    "duration": 5' },
        { t: "  }'" },
        { t: "" },
        { t: c.pollComment, k: "c" },
        { t: `curl ${API_BASE_URL}/video/generations/$TASK_ID \\` },
        { t: '  -H "Authorization: Bearer $ISKRA_KEY"' },
      ],
    },
    {
      id: "node",
      label: "Node.js",
      file: "index.mjs",
      lines: [
        { t: 'import OpenAI from "openai";' },
        { t: "" },
        { t: "const client = new OpenAI({" },
        { t: '  baseURL: "https://api.openai.com/v1",', k: "del" },
        { t: `  baseURL: "${API_BASE_URL}",`, k: "add" },
        { t: "  apiKey: process.env.ISKRA_KEY," },
        { t: "});" },
        { t: "" },
        { t: "const stream = await client.chat.completions.create({" },
        { t: '  model: "glm-5.4",' },
        { t: "  stream: true," },
        { t: `  messages: [{ role: "user", content: "${c.chatSql}" }],` },
        { t: "});" },
      ],
    },
    {
      id: "agents",
      label: "Claude Code · Cursor",
      file: "~/.zshrc",
      lines: [
        { t: c.agentsComment, k: "c" },
        { t: `export ANTHROPIC_BASE_URL=${API_URL}`, k: "add" },
        { t: "export ANTHROPIC_AUTH_TOKEN=sk-iskra-••••••••", k: "add" },
        { t: "" },
        { t: "claude --model kimi-k3.1-pro" },
        { t: "" },
        { t: c.openaiComment, k: "c" },
        { t: `export OPENAI_BASE_URL=${API_BASE_URL}` },
      ],
    },
  ];
}

function highlight(t: string) {
  // tiny tokenizer: strings, keywords, comments
  if (t.trim().startsWith("#")) return <span className="text-dim">{t}</span>;
  const parts = t.split(/("[^"]*"|'[^']*')/g);
  return parts.map((p, i) =>
    /^["']/.test(p) ? (
      <span key={i} className="text-[#ffc98a]">
        {p}
      </span>
    ) : (
      <span key={i}>
        {p.split(/\b(from|import|const|await|export|new|true)\b/g).map((w, j) =>
          /^(from|import|const|await|export|new|true)$/.test(w) ? (
            <span key={j} className="text-[#ff8a5c]">
              {w}
            </span>
          ) : (
            w
          ),
        )}
      </span>
    ),
  );
}

export default function OneLine() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const t = useI18n().dict.api;
  const tabs = buildTabs(t);
  const tab = tabs[active];

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".code-window", {
        y: 100,
        opacity: 0,
        rotateX: 18,
        transformPerspective: 1400,
        transformOrigin: "center top",
        duration: 1.6,
        ease: "expo.out",
        scrollTrigger: { trigger: ".code-window", start: "top 85%" },
      });
      gsap.from(".ol-point", {
        x: -30,
        opacity: 0,
        duration: 1,
        stagger: 0.12,
        ease: "expo.out",
        scrollTrigger: { trigger: ".ol-points", start: "top 85%" },
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".code-ln", { opacity: 0, x: -12, duration: 0.6, stagger: 0.03, ease: "power3.out" });
      gsap.utils.toArray<HTMLElement>(".code-ln-add .code-txt").forEach((el) => {
        gsap.to(el, { duration: 1.1, delay: 0.3, scrambleText: { text: el.dataset.text!, chars: t.scrambleChars, speed: 0.5 } });
      });
    }, ref);
    return () => ctx.revert();
  }, [active, t.scrambleChars]);

  return (
    <section ref={ref} id="api" className="relative py-28 md:py-40">
      <div className="mx-auto grid max-w-[1280px] gap-14 px-5 md:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <div>
          <SectionHeading
            index="02"
            eyebrow={t.eyebrow}
            title={
              <>
                {t.titleA} <span className="text-spark">{t.titleAccent}</span>
              </>
            }
          >
            {t.sub}
          </SectionHeading>
          <ul className="ol-points -mt-6 space-y-4 text-[15px]">
            {t.points.map(([a, b]) => (
              <li key={a} className="ol-point flex items-start gap-3">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-spark shadow-[0_0_12px_#ff7a1a]" />
                <span>
                  <span className="text-ink">{a}</span>
                  <span className="text-muted"> — {b}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="code-window relative">
          <div className="absolute -inset-10 -z-10 rounded-[48px] bg-[radial-gradient(closest-side,rgb(255_122_26/0.18),transparent)] blur-2xl" />
          <div className="overflow-hidden rounded-3xl border border-line bg-[#0c0a10]/90 shadow-[0_40px_120px_-30px_rgb(0_0_0/0.8)] backdrop-blur">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <span className="h-3 w-3 rounded-full bg-white/10" />
              <span className="h-3 w-3 rounded-full bg-white/10" />
              <span className="h-3 w-3 rounded-full bg-white/10" />
              <span className="ml-3 font-mono text-[12px] text-dim">{tab.file}</span>
            </div>
            <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2" role="tablist">
              {tabs.map((t, i) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={i === active}
                  onClick={() => setActive(i)}
                  className={`relative shrink-0 rounded-full px-3.5 py-1.5 font-mono text-[12px] transition-colors ${
                    i === active ? "bg-white/[0.07] text-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                  {i === active && <span className="absolute inset-x-3 -bottom-[9px] h-px bg-spark" />}
                </button>
              ))}
            </div>
            <pre className="min-h-[380px] overflow-x-auto py-5 font-mono text-[13px] leading-[1.85] md:text-[14px]">
              {tab.lines.map((l, i) => (
                <div
                  key={`${tab.id}-${i}`}
                  className={`code-ln flex px-5 ${l.k === "add" ? "code-line-add code-ln-add" : ""} ${l.k === "del" ? "code-line-del" : ""}`}
                >
                  <span className="mr-5 w-5 shrink-0 select-none text-right text-dim/60">
                    {l.k === "add" ? "+" : l.k === "del" ? "−" : i + 1}
                  </span>
                  {l.k === "add" ? (
                    <span className="code-txt text-ink" data-text={l.t}>
                      {l.t}
                    </span>
                  ) : (
                    <span className="text-ink/80">{l.k === "c" ? <span className="text-dim">{l.t}</span> : highlight(l.t)}</span>
                  )}
                </div>
              ))}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
