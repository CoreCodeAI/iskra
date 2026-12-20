"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// WebGL "film": loaded only when the player is about to scroll into view.
const AuroraFilm = dynamic(() => import("./AuroraFilm"), { ssr: false });
import { useI18n } from "@/i18n/I18nProvider";
import { localePath } from "@/i18n/config";

gsap.registerPlugin(ScrollTrigger);


export default function VideoStudio() {
  const root = useRef<HTMLElement>(null);
  const { dict, locale } = useI18n();
  const t = dict.video;
  const PROMPT = t.prompt;
  const revealRef = useRef(0);
  const [filmOn, setFilmOn] = useState(false);
  const filmBoxRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLSpanElement>(null);
  const restRef = useRef<HTMLSpanElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const tcRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const state = { p: 0 };
    let lastStep = -1;

    const render = () => {
      const p = state.p;
      // 1) prompt typing
      const typeP = gsap.utils.clamp(0, 1, p / 0.28);
      const typed = Math.round(PROMPT.length * typeP);
      if (promptRef.current) promptRef.current.textContent = PROMPT.slice(0, typed);
      if (restRef.current) restRef.current.textContent = PROMPT.slice(typed);
      // 2) generation
      const genP = gsap.utils.clamp(0, 1, (p - 0.32) / 0.42);
      revealRef.current = genP;
      const status = p < 0.32 ? "queued" : genP < 1 ? "processing" : "succeeded";
      if (statusRef.current) {
        statusRef.current.textContent = `"${status}"`;
        statusRef.current.style.color = status === "succeeded" ? "#7bd88f" : status === "processing" ? "#ffc061" : "#948e99";
      }
      if (pctRef.current) pctRef.current.textContent = String(Math.round(genP * 100));
      if (barRef.current) barRef.current.style.transform = `scaleX(${genP})`;
      // 3) step highlight
      const step = p < 0.3 ? 0 : p < 0.76 ? 1 : 2;
      if (step !== lastStep && root.current) {
        lastStep = step;
        root.current.querySelectorAll<HTMLElement>(".vs-step").forEach((el, i) => {
          gsap.to(el, { opacity: i === step ? 1 : 0.32, x: i === step ? 12 : 0, duration: 0.5, ease: "power3.out" });
          el.querySelector(".vs-step-bar")?.classList.toggle("scale-y-100", i === step);
        });
        root.current.querySelector(".vs-done")?.classList.toggle("vs-done-on", step === 2);
      }
    };

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      mm.add("(min-width: 1024px)", () => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root.current,
            start: "top top",
            end: "+=2600",
            pin: ".vs-stage",
            scrub: 0.8,
          },
        });
        tl.to(state, { p: 1, ease: "none", duration: 1, onUpdate: render })
          .fromTo(".vs-window", { scale: 0.9, rotateX: 10 }, { scale: 1, rotateX: 0, duration: 0.35, ease: "power2.out" }, 0)
          .fromTo(".vs-glow", { opacity: 0.2 }, { opacity: 1, duration: 0.5 }, 0.3);
      });
      mm.add("(max-width: 1023px)", () => {
        gsap.to(state, {
          p: 1,
          duration: 7,
          ease: "power1.inOut",
          onUpdate: render,
          scrollTrigger: { trigger: ".vs-window", start: "top 70%" },
        });
      });
    }, root);
    render();
    return () => {
      ctx.revert();
      mm.revert();
    };
  }, [PROMPT]);

  // mount the WebGL film (and fetch three.js if the hero hasn't yet) ~1 screen before it shows
  useEffect(() => {
    const el = filmBoxRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setFilmOn(true);
          io.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // running timecode for the "player"
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const s = ((performance.now() - t0) / 1000) % 8;
      if (tcRef.current) tcRef.current.textContent = `00:0${Math.floor(s)}:${String(Math.floor((s % 1) * 24)).padStart(2, "0")}`;
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <section ref={root} id="video" className="relative">
      <div className="vs-stage relative flex min-h-[100svh] items-center overflow-hidden py-24 lg:py-0">
        <div className="vs-glow pointer-events-none absolute right-[-10%] top-1/2 h-[900px] w-[900px] -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(60_200_160/0.13),transparent)]" />
        <div className="mx-auto grid w-full max-w-[1280px] gap-12 px-5 md:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:items-center">
          <div>
            <div className="mb-6 flex items-center gap-4 font-mono text-[12px] uppercase tracking-[0.2em] text-muted">
              <span className="text-spark">03</span>
              <span className="h-px w-10 bg-spark/60" />
              <span>{t.eyebrow}</span>
            </div>
            <h2 className="font-display text-[clamp(36px,4.6vw,68px)] font-medium leading-[1.02] tracking-[-0.03em]">
              {t.titleA}
              <br />
              <span className="text-spark">{t.titleAccent}</span>
            </h2>
            <p className="mt-6 max-w-[440px] text-[17px] leading-relaxed text-muted">
              {t.sub}
            </p>
            <ol className="mt-10 space-y-6">
              {t.steps.map((s, i) => (
                <li key={i} className="vs-step relative pl-6" style={{ opacity: i === 0 ? 1 : 0.32 }}>
                  <span className="vs-step-bar absolute left-0 top-1 h-[calc(100%-4px)] w-px origin-top scale-y-0 bg-spark transition-transform duration-700" />
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-[12px] text-spark">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-display text-[20px]">{s.t}</span>
                  </div>
                  <p className="mt-1 max-w-[380px] text-[14px] text-muted">{s.d}</p>
                </li>
              ))}
            </ol>
            <a
              href={localePath(locale, "/docs/video")}
              className="mt-10 inline-flex items-center gap-2 font-mono text-[13px] text-spark-2 underline decoration-spark-2/40 underline-offset-4 hover:decoration-spark-2"
            >
              {t.docsLink} →
            </a>
          </div>

          <div className="vs-window relative [transform-style:preserve-3d] [perspective:1400px]">
            <div className="overflow-hidden rounded-[28px] border border-line bg-[#0c0a10]/90 shadow-[0_60px_160px_-40px_rgb(0_0_0/0.9)] backdrop-blur">
              {/* prompt bar */}
              <div className="border-b border-line p-4 md:p-5">
                <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.16em] text-dim">
                  <span>{t.promptLabel}</span>
                  <span className="rounded-full border border-line px-2 py-0.5 normal-case tracking-normal text-muted">
                    {t.params}
                  </span>
                </div>
                <p className="min-h-[3.2em] text-[15px] leading-snug text-ink md:text-[17px]">
                  <span ref={promptRef} />
                  <span className="mx-px inline-block h-[1.1em] w-[2px] translate-y-[3px] animate-pulse bg-spark" />
                  <span ref={restRef} className="text-dim">
                    {PROMPT}
                  </span>
                </p>
              </div>

              {/* film */}
              <div ref={filmBoxRef} className="relative aspect-video w-full bg-black">
                {filmOn && <AuroraFilm reveal={revealRef} className="absolute inset-0" />}
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-4 font-mono text-[11px] text-white/70">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ember" /> REC
                  </span>
                  <span>1920×1080 · 24 fps</span>
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/70 to-transparent p-4 font-mono text-[11px] text-white/80">
                  <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden>
                    <path d="M0 0v12l10-6z" fill="currentColor" />
                  </svg>
                  <span ref={tcRef}>00:00:00</span>
                  <span className="h-px flex-1 bg-white/25" />
                  <span>00:08</span>
                </div>
                <div className="vs-done pointer-events-none absolute right-4 top-12 translate-y-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 font-mono text-[11px] text-white opacity-0 backdrop-blur transition-all duration-500">
                  <span className="text-[#7bd88f]">●</span> webhook → task.succeeded
                </div>
              </div>

              {/* task json */}
              <div className="grid gap-4 border-t border-line p-4 font-mono text-[12px] md:grid-cols-[1fr_auto] md:items-center md:p-5 md:text-[13px]">
                <div className="text-muted">
                  {"{ "}
                  <span className="text-ink/60">&quot;id&quot;</span>: <span className="text-[#ffc98a]">&quot;task_7f3a9c&quot;</span>,{" "}
                  <span className="text-ink/60">&quot;status&quot;</span>: <span ref={statusRef}>&quot;queued&quot;</span>,{" "}
                  <span className="text-ink/60">&quot;progress&quot;</span>: <span ref={pctRef} className="text-ink">0</span>
                  {" }"}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06] md:w-40">
                  <div ref={barRef} className="h-full origin-left scale-x-0 rounded-full bg-gradient-to-r from-spark-2 via-spark to-ember" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
