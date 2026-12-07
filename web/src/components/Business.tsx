"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SectionHeading from "./SectionHeading";
import { useI18n } from "@/i18n/I18nProvider";

gsap.registerPlugin(ScrollTrigger);

export default function Business() {
  const ref = useRef<HTMLElement>(null);
  const { dict } = useI18n();
  const t = dict.business;
  const inv = t.invoice;

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".biz-point", {
        opacity: 0,
        y: 30,
        duration: 1,
        stagger: 0.08,
        ease: "expo.out",
        scrollTrigger: { trigger: ".biz-points", start: "top 85%" },
      });
      const tl = gsap.timeline({
        scrollTrigger: { trigger: ".biz-doc", start: "top 75%", end: "bottom 40%", scrub: 1 },
      });
      tl.from(".biz-doc", { rotate: -6, y: 120, ease: "none" })
        .from(".biz-doc-row", { scaleX: 0, transformOrigin: "left", stagger: 0.1, ease: "none" }, 0)
        .fromTo(".biz-stamp", { scale: 2.6, opacity: 0, rotate: -40 }, { scale: 1, opacity: 1, rotate: -14, ease: "back.out(2)" }, 0.6);
    }, ref);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={ref} id="business" className="relative overflow-hidden py-28 md:py-40">
      <div className="mx-auto grid max-w-[1280px] gap-16 px-5 md:px-8 lg:grid-cols-2 lg:items-center">
        <div>
          <SectionHeading
            index="06"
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
          <ul className="biz-points -mt-4 divide-y divide-line border-y border-line">
            {t.points.map(({ a, b }) => (
              <li key={a} className="biz-point flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
                <span className="font-display text-[17px]">{a}</span>
                <span className="text-[14px] text-muted">{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex justify-center">
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(closest-side,rgb(255_122_26/0.16),transparent)] blur-2xl" />
          <div className="biz-doc relative w-full max-w-[460px] rounded-[20px] bg-[#f4efe6] p-8 text-[#1a1410] shadow-[0_50px_120px_-30px_rgb(255_110_20/0.35)]">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#8a7f75]">{inv.kind}</div>
                <div className="mt-1 font-display text-[22px] font-medium">{inv.number}</div>
              </div>
              <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
                <path d="M16 2 L17.4 14.6 L30 16 L17.4 17.4 L16 30 L14.6 17.4 L2 16 L14.6 14.6 Z" fill="#ff7a1a" />
              </svg>
            </div>
            <div className="mt-6 space-y-1 text-[12px] text-[#5d544c]">
              <div>{inv.supplier}</div>
              <div>{inv.buyer}</div>
            </div>
            <div className="mt-6 space-y-3 text-[13px]">
              {inv.rows.map(({ a, b }) => (
                <div key={a} className="biz-doc-row flex justify-between border-b border-dashed border-[#d6cbbd] pb-2">
                  <span>{a}</span>
                  <span className="font-mono">{b}</span>
                </div>
              ))}
            </div>
            <div className="mt-8 flex items-end justify-between">
              <div>
                <div className="text-[11px] text-[#8a7f75]">{inv.total}</div>
                <div className="font-display text-[32px] font-medium">{inv.totalValue}</div>
              </div>
            </div>
            <div className="biz-stamp absolute bottom-8 right-8 grid h-28 w-28 place-items-center rounded-full border-[3px] border-[#e2401c] text-center font-display text-[13px] font-bold uppercase leading-tight tracking-[0.08em] text-[#e2401c] opacity-0 mix-blend-multiply">
              <span>
                {inv.stamp}
                <br />
                <span className="text-[9px] tracking-[0.2em]">{inv.stampSub}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
