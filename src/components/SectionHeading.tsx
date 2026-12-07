"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useI18n } from "@/i18n/I18nProvider";
import { splitTextLangVars } from "@/i18n/text";

gsap.registerPlugin(ScrollTrigger, SplitText);

export default function SectionHeading({
  index,
  eyebrow,
  title,
  children,
  align = "left",
}: {
  index: string;
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
  align?: "left" | "center";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { locale } = useI18n();

  useEffect(() => {
    const ctx = gsap.context(() => {
      // autoSplit re-splits once web fonts load and on resize, so line breaks always match
      // the rendered text; returning the timeline lets SplitText keep its progress on re-split.
      SplitText.create(".sh-title", {
        type: "lines",
        mask: "lines",
        linesClass: "pb-[0.08em]",
        autoSplit: true,
        ...splitTextLangVars(locale),
        onSplit: (self) => {
          const tl = gsap.timeline({
            scrollTrigger: { trigger: ref.current, start: "top 82%" },
            defaults: { ease: "expo.out" },
          });
          tl.from(".sh-eyebrow", { opacity: 0, x: -20, duration: 1 })
            .from(".sh-line", { scaleX: 0, transformOrigin: "left", duration: 1.4 }, 0)
            .from(self.lines, { yPercent: 110, duration: 1.3, stagger: 0.09 }, 0.1)
            .from(".sh-sub", { opacity: 0, y: 20, duration: 1.1 }, 0.4);
          return tl;
        },
      });
    }, ref);
    return () => ctx.revert();
  }, [locale]);

  const center = align === "center";
  return (
    <div ref={ref} className={`mb-14 md:mb-20 ${center ? "mx-auto text-center" : ""} max-w-[960px]`}>
      <div className={`sh-eyebrow mb-6 flex items-center gap-4 font-mono text-[12px] uppercase tracking-[0.2em] text-muted ${center ? "justify-center" : ""}`}>
        <span className="text-spark">{index}</span>
        <span className="sh-line h-px w-10 bg-spark/60" />
        <span>{eyebrow}</span>
      </div>
      <h2 className="sh-title font-display text-[clamp(34px,5.2vw,76px)] font-medium leading-[1.02] tracking-[-0.03em]">
        {title}
      </h2>
      {children && (
        <p className={`sh-sub mt-6 max-w-[620px] text-[17px] leading-relaxed text-muted md:text-[19px] ${center ? "mx-auto" : ""}`}>
          {children}
        </p>
      )}
    </div>
  );
}
