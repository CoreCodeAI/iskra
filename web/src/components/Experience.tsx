"use client";

import { useEffect, useRef } from "react";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * Global interaction layer: Lenis smooth scroll synced to GSAP ticker,
 * custom glowing cursor, and pointer-tracked glow for every `.glow-card`.
 */
export default function Experience() {
  const glowRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let lenis: Lenis | null = null;
    const raf = (time: number) => lenis?.raf(time * 1000);
    if (!reduce) {
      lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);
      (window as unknown as { __lenis?: Lenis }).__lenis = lenis;
    }

    // Cursor
    const glow = glowRef.current!;
    const dot = dotRef.current!;
    const gx = gsap.quickTo(glow, "x", { duration: 0.9, ease: "power3.out" });
    const gy = gsap.quickTo(glow, "y", { duration: 0.9, ease: "power3.out" });
    const dx = gsap.quickTo(dot, "x", { duration: 0.15, ease: "power3.out" });
    const dy = gsap.quickTo(dot, "y", { duration: 0.15, ease: "power3.out" });

    const onMove = (e: PointerEvent) => {
      gx(e.clientX);
      gy(e.clientY);
      dx(e.clientX);
      dy(e.clientY);
      const card = (e.target as HTMLElement | null)?.closest?.(".glow-card") as HTMLElement | null;
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
    };
    const onOver = (e: PointerEvent) => {
      const interactive = (e.target as HTMLElement | null)?.closest?.("a,button,[data-cursor]");
      gsap.to(dot, { scale: interactive ? 4 : 1, opacity: interactive ? 0.5 : 1, duration: 0.3 });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerover", onOver);

    // Anchor links go through Lenis
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const id = a.getAttribute("href")!;
      if (id.length < 2) return;
      const el = document.querySelector(id);
      if (!el) return;
      e.preventDefault();
      // tell the nav not to auto-hide while this jump scrolls down (1.6 s + 1 s grace)
      window.dispatchEvent(new CustomEvent("iskra:anchor", { detail: { ms: 2600 } }));
      if (lenis) lenis.scrollTo(el as HTMLElement, { duration: 1.6 }); // offset comes from scroll-margin-top
      else el.scrollIntoView();
    };
    document.addEventListener("click", onClick);

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerover", onOver);
      document.removeEventListener("click", onClick);
      gsap.ticker.remove(raf);
      lenis?.destroy();
    };
  }, []);

  return (
    <>
      <div ref={glowRef} className="cursor-glow" aria-hidden />
      <div ref={dotRef} className="cursor-dot" aria-hidden />
      <div className="grain" aria-hidden />
    </>
  );
}
