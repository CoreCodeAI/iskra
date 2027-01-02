"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Magnetic from "./Magnetic";
import Logo from "./Logo";
import { useI18n } from "@/i18n/I18nProvider";
import { AIDIVE_URL, TELEGRAM_URL, consoleLinks } from "@/config/site";

/** Footer link targets. Labels live in messages/cta.ts; only pages that really exist are listed. */
const footerColumns = [
  { title: "product", links: ["models", "video", "pricing", "features"] },
  { title: "developers", links: ["quickstart", "keys", "llms"] },
  { title: "company", links: ["business", "faq", "telegram", "aidive"] },
] as const;

const footerHref = {
  models: "#models",
  video: "#video",
  // The price board is the console's own page; the home page carries no prices.
  pricing: consoleLinks.pricing,
  features: "#features",
  quickstart: "#api",
  keys: consoleLinks.keys,
  llms: "/llms.txt",
  business: "#business",
  faq: "#faq",
  telegram: TELEGRAM_URL,
  aidive: AIDIVE_URL,
} as const;

const external = (href: string) => {
  // AIDive has to see the referrer and a followed link: no noreferrer, no nofollow.
  if (href === AIDIVE_URL) return { target: "_blank", rel: "noopener" };
  return href.startsWith(TELEGRAM_URL) ? { target: "_blank", rel: "noopener noreferrer" } : {};
};

gsap.registerPlugin(ScrollTrigger);

export default function FinalCta() {
  const ref = useRef<HTMLElement>(null);
  const { dict } = useI18n();
  const t = dict.cta;

  useEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: ".cta-word", start: "top 95%", end: "bottom 55%", scrub: 1 },
      });
      tl.from(".cta-char", {
        yPercent: 60,
        opacity: 0.08,
        filter: "blur(16px)",
        stagger: 0.12,
        ease: "power2.out",
      }).from(".cta-flare", { scaleX: 0, opacity: 0, ease: "power2.out" }, 0.3);
      gsap.from(".cta-copy > *", {
        y: 30,
        opacity: 0,
        duration: 1.1,
        stagger: 0.1,
        ease: "expo.out",
        scrollTrigger: { trigger: ".cta-copy", start: "top 90%" },
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={ref} id="start" className="relative overflow-hidden pb-10 pt-28 md:pt-40">
      <div className="pointer-events-none absolute left-1/2 top-[38%] h-[600px] w-[1200px] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgb(255_122_26/0.22),transparent)]" />

      <div className="cta-word relative mx-auto flex max-w-[1400px] select-none justify-center px-4" aria-hidden>
        {t.word.split("").map((c, i) => (
          <span
            key={i}
            className="cta-char text-spark inline-block font-display text-[clamp(64px,17vw,280px)] font-black leading-[0.9] tracking-[-0.05em]"
          >
            {c}
          </span>
        ))}
        <span className="cta-flare absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 bg-[linear-gradient(90deg,transparent,#ffc061,#fff6e6,#ffc061,transparent)] shadow-[0_0_30px_6px_rgb(255_150_60/0.6)] mix-blend-screen" />
      </div>

      <div className="cta-copy relative mx-auto mt-12 flex max-w-[720px] flex-col items-center px-5 text-center">
        <h2 className="font-display text-[clamp(28px,3.6vw,48px)] font-medium tracking-[-0.02em]">{t.title}</h2>
        <p className="mt-4 text-[17px] text-muted">
          {t.text}
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Magnetic>
            <a href={consoleLinks.signUp} className="btn-spark inline-flex rounded-full px-8 py-4 text-[16px] font-semibold">
              {t.primary}
            </a>
          </Magnetic>
          <Magnetic>
            <a
              href={TELEGRAM_URL}
              {...external(TELEGRAM_URL)}
              className="inline-flex rounded-full border border-line bg-white/[0.03] px-8 py-4 text-[16px] transition-colors hover:border-white/25"
            >
              {t.secondary}
            </a>
          </Magnetic>
        </div>
      </div>

      <footer className="relative mx-auto mt-32 max-w-[1280px] px-5 md:px-8">
        <div className="grid gap-10 border-t border-line pt-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-[300px] text-[14px] text-muted">
              {t.tagline}
            </p>
          </div>
          {footerColumns.map((col) => (
            <div key={col.title}>
              <div className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-dim">{t.columnTitles[col.title]}</div>
              <ul className="space-y-2.5 text-[14px] text-muted">
                {col.links.map((k) => (
                  <li key={k}>
                    <a href={footerHref[k]} {...external(footerHref[k])} className="transition-colors hover:text-ink">
                      {t.links[k]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-col justify-between gap-3 border-t border-line py-6 font-mono text-[12px] text-dim sm:flex-row">
          <span>{t.copyright}</span>
          <span>{t.madeWith}</span>
        </div>
      </footer>
    </section>
  );
}
