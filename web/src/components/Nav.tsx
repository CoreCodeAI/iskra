"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Logo from "./Logo";
import Magnetic from "./Magnetic";
import LanguageSwitcher from "./LanguageSwitcher";
import { useI18n } from "@/i18n/I18nProvider";
import { consoleLinks } from "@/config/site";
import { localeInfo, localePath, locales } from "@/i18n/config";
import { rememberLocale } from "./LanguageSwitcher";

gsap.registerPlugin(ScrollTrigger);

const links = [
  { href: "#models", key: "models" },
  { href: "#video", key: "video" },
  { href: "#pricing", key: "pricing" },
  { href: "#features", key: "features" },
  { href: "#business", key: "business" },
  { href: "#faq", key: "faq" },
] as const;

export default function Nav() {
  const ref = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { dict, locale } = useI18n();
  const c = dict.common;
  const [active, setActive] = useState("");
  const barRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    gsap.fromTo(ref.current, { y: -40, opacity: 0 }, { y: 0, opacity: 1, duration: 1.2, ease: "expo.out", delay: 0.9 });
    let lastY = 0;
    // An anchor jump scrolls down too; keep the bar visible during it and for a moment after.
    let lockUntil = 0;
    const onAnchor = (e: Event) => {
      lockUntil = performance.now() + ((e as CustomEvent<{ ms?: number }>).detail?.ms ?? 2600);
      gsap.to(ref.current, { yPercent: 0, duration: 0.5, ease: "power3.out", overwrite: "auto" });
    };
    window.addEventListener("iskra:anchor", onAnchor);
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 40);
      if (!ref.current) return;
      const hide = performance.now() > lockUntil && y > lastY && y > 400;
      gsap.to(ref.current, { yPercent: hide ? -130 : 0, duration: 0.5, ease: "power3.out", overwrite: "auto" });
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    // reading progress + highlight the section currently in view
    const progress = ScrollTrigger.create({
      start: 0,
      end: "max",
      refreshPriority: -1,
      onUpdate: (self) => gsap.set(barRef.current, { scaleX: self.progress }),
    });
    const sections = links
      .map((l) => document.querySelector<HTMLElement>(l.href))
      .filter((el): el is HTMLElement => !!el)
      .map((el) =>
        ScrollTrigger.create({
          trigger: el,
          start: "top 50%",
          end: "bottom 50%",
          // compute after pinned sections (VideoStudio) have added their spacing
          refreshPriority: -1,
          onToggle: (self) => {
            if (self.isActive) setActive(`#${el.id}`);
            else setActive((cur) => (cur === `#${el.id}` ? "" : cur));
          },
        }),
      );

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("iskra:anchor", onAnchor);
      progress.kill();
      sections.forEach((s) => s.kill());
    };
  }, []);

  return (
    <header ref={ref} className="fixed inset-x-0 top-0 z-50 px-4 pt-4 opacity-0 md:px-8">
      <nav
        className={`relative mx-auto flex max-w-[1280px] items-center justify-between rounded-full px-4 py-2.5 transition-all duration-500 md:px-6 ${
          scrolled ? "border border-line bg-bg/70 backdrop-blur-xl" : "border border-transparent"
        }`}
      >
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-x-8 -bottom-px h-px overflow-hidden transition-opacity duration-500 ${scrolled ? "opacity-100" : "opacity-0"}`}
        >
          <span
            ref={barRef}
            className="block h-full w-full origin-left scale-x-0 bg-gradient-to-r from-spark-2 via-spark to-ember shadow-[0_0_8px_rgb(255_122_26/0.8)]"
          />
        </span>
        <a href="#top" aria-label={c.homeAria} className="shrink-0">
          <Logo />
        </a>
        <ul className="hidden items-center gap-8 text-[14px] text-muted xl:flex">
          {links.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                aria-current={active === l.href ? "location" : undefined}
                className={`group relative transition-colors hover:text-ink ${active === l.href ? "text-ink" : ""}`}
              >
                {c.nav[l.key]}
                <span
                  className={`absolute -bottom-1 left-0 h-px w-full bg-spark transition-transform duration-500 ease-out-expo group-hover:origin-left group-hover:scale-x-100 ${
                    active === l.href ? "origin-left scale-x-100" : "origin-right scale-x-0"
                  }`}
                />
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <LanguageSwitcher className="hidden sm:block" />
          <a href={consoleLinks.signIn} className="hidden whitespace-nowrap rounded-full px-4 py-2 text-[14px] text-muted transition-colors hover:text-ink sm:block">
            {c.login}
          </a>
          <Magnetic>
            <a href={consoleLinks.signUp} className="btn-spark inline-block whitespace-nowrap rounded-full px-5 py-2.5 text-[14px] font-semibold">
              {c.getKey}
            </a>
          </Magnetic>
          <button
            className="ml-1 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line xl:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label={c.menu}
            aria-expanded={open}
          >
            <span className="relative block h-3 w-4">
              <span className={`absolute left-0 top-0 h-px w-4 bg-ink transition-transform ${open ? "translate-y-1.5 rotate-45" : ""}`} />
              <span className={`absolute bottom-0 left-0 h-px w-4 bg-ink transition-transform ${open ? "-translate-y-1.5 -rotate-45" : ""}`} />
            </span>
          </button>
        </div>
      </nav>
      {open && (
        <div className="mx-auto mt-2 max-w-[1280px] rounded-3xl border border-line bg-bg/90 p-6 backdrop-blur-xl xl:hidden">
          <ul className="flex flex-col gap-4 font-display text-xl">
            {links.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => setOpen(false)}>
                  {c.nav[l.key]}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex gap-2 border-t border-line pt-5 sm:hidden" aria-label={c.language}>
            {locales.map((l) => (
              <a
                key={l}
                href={localePath(l)}
                hrefLang={localeInfo[l].hreflang}
                lang={localeInfo[l].htmlLang}
                onClick={() => rememberLocale(l)}
                aria-current={l === locale ? "true" : undefined}
                className={`rounded-full border px-4 py-2 font-mono text-[13px] ${
                  l === locale ? "border-spark/60 text-ink" : "border-line text-muted"
                }`}
              >
                {localeInfo[l].short}
              </a>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
