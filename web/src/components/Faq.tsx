"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SectionHeading from "./SectionHeading";
import Magnetic from "./Magnetic";
import { useI18n } from "@/i18n/I18nProvider";
import { TELEGRAM_URL } from "@/config/site";

gsap.registerPlugin(ScrollTrigger);

export default function Faq() {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(0);
  const { dict } = useI18n();
  const t = dict.faq;

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".faq-item", {
        y: 40,
        opacity: 0,
        duration: 1.1,
        stagger: 0.06,
        ease: "expo.out",
        scrollTrigger: { trigger: ".faq-list", start: "top 85%" },
      });
      gsap.from(".faq-aside", {
        y: 40,
        opacity: 0,
        duration: 1.2,
        ease: "expo.out",
        scrollTrigger: { trigger: ".faq-aside", start: "top 90%" },
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  // Accordion: animate heights whenever the open item changes.
  useEffect(() => {
    const panels = ref.current?.querySelectorAll<HTMLElement>(".faq-panel");
    panels?.forEach((p, i) => {
      gsap.to(p, {
        height: i === open ? "auto" : 0,
        opacity: i === open ? 1 : 0,
        duration: 0.7,
        ease: "expo.out",
        overwrite: true,
      });
    });
    // page height changed — let pinned sections below recalc once the tween settles
    const dc = gsap.delayedCall(0.75, () => ScrollTrigger.refresh());
    return () => {
      dc.kill();
    };
  }, [open]);

  return (
    <section ref={ref} id="faq" className="relative py-28 md:py-40">
      <div className="mx-auto max-w-[1280px] px-5 md:px-8">
        <SectionHeading
          index="07"
          eyebrow={t.eyebrow}
          title={
            <>
              {t.titleA}
              <span className="text-spark">{t.titleAccent}</span>
            </>
          }
        />

        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <aside className="faq-aside lg:sticky lg:top-28 lg:self-start">
            <div className="glow-card p-7 md:p-8">
              <div className="flex items-center gap-3">
                <span className="relative grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-spark-2 to-ember text-[#170900]">
                  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
                    <path
                      d="M21.5 4.3 2.9 11.5c-1.3.5-1.3 1.2-.2 1.5l4.8 1.5 1.8 5.6c.2.6.1.9.8.9.5 0 .7-.2 1-.5l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.8-.8l3.2-15.2c.3-1.3-.5-1.9-1.5-1.5Z"
                      fill="currentColor"
                    />
                  </svg>
                </span>
                <div>
                  <div className="font-display text-[18px]">{t.askTitle}</div>
                  <div className="font-mono text-[12px] text-dim">@iskraapi</div>
                </div>
              </div>
              <p className="mt-5 text-[15px] leading-relaxed text-muted">
                {t.askText}
              </p>
              <Magnetic>
                <a
                  href={TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 inline-flex rounded-full border border-line bg-white/[0.03] px-6 py-3 text-[15px] transition-colors hover:border-white/25"
                >
                  {t.askCta}
                </a>
              </Magnetic>
            </div>
          </aside>

          <ul className="faq-list border-t border-line">
            {t.items.map((f, i) => {
              const isOpen = i === open;
              return (
                <li key={f.q} className="faq-item border-b border-line">
                  <h3>
                    <button
                      id={`faq-q-${i}`}
                      aria-expanded={isOpen}
                      aria-controls={`faq-a-${i}`}
                      onClick={() => setOpen(isOpen ? -1 : i)}
                      className="group flex w-full items-center gap-5 py-6 text-left md:py-7"
                    >
                      <span className={`font-mono text-[12px] transition-colors ${isOpen ? "text-spark" : "text-dim"}`}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={`flex-1 font-display text-[18px] leading-snug tracking-[-0.01em] transition-colors md:text-[22px] ${
                          isOpen ? "text-ink" : "text-ink/80 group-hover:text-ink"
                        }`}
                      >
                        {f.q}
                      </span>
                      <span
                        className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full border transition-all duration-500 ease-out-expo ${
                          isOpen ? "rotate-45 border-spark/60 bg-spark/10" : "border-line group-hover:border-white/25"
                        }`}
                        aria-hidden
                      >
                        <span className="absolute h-px w-3.5 bg-ink" />
                        <span className="absolute h-3.5 w-px bg-ink" />
                      </span>
                    </button>
                  </h3>
                  <div
                    id={`faq-a-${i}`}
                    role="region"
                    aria-labelledby={`faq-q-${i}`}
                    className="faq-panel overflow-hidden"
                    style={i === 0 ? undefined : { height: 0, opacity: 0 }}
                  >
                    <p className="max-w-[640px] pb-7 pl-[34px] text-[16px] leading-relaxed text-muted">{f.a}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
