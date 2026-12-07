"use client";

import Logo from "@/components/Logo";
import { useI18n } from "@/i18n/I18nProvider";
import { localePath } from "@/i18n/config";

export default function NotFound() {
  const { dict, locale } = useI18n();
  const t = dict.common.notFound;
  return (
    <main className="relative grid min-h-[100svh] place-items-center overflow-hidden px-6 text-center">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_122_26/0.16),transparent)]" />
      <div className="relative">
        <Logo />
        <div className="text-spark mt-10 font-display text-[clamp(96px,22vw,220px)] font-black leading-none tracking-[-0.05em]">404</div>
        <h1 className="mt-4 font-display text-[clamp(24px,3vw,36px)] font-medium">{t.title}</h1>
        <p className="mx-auto mt-3 max-w-[440px] text-muted">{t.text}</p>
        <a href={localePath(locale)} className="btn-spark mt-9 inline-flex rounded-full px-7 py-3.5 font-semibold">
          {t.back}
        </a>
      </div>
    </main>
  );
}
