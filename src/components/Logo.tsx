"use client";

import { useI18n } from "@/i18n/I18nProvider";

export default function Logo({ className = "" }: { className?: string }) {
  const { dict } = useI18n();
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <defs>
          <radialGradient id="lg-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff6e6" />
            <stop offset="35%" stopColor="#ffc061" />
            <stop offset="100%" stopColor="#ff3d2e" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lg-ray" x1="0" x2="1">
            <stop offset="0%" stopColor="#ff7a1a" stopOpacity="0" />
            <stop offset="50%" stopColor="#ffc061" />
            <stop offset="100%" stopColor="#ff7a1a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="11" fill="url(#lg-core)" />
        <path d="M16 2 L17.4 14.6 L30 16 L17.4 17.4 L16 30 L14.6 17.4 L2 16 L14.6 14.6 Z" fill="#fff3df" />
        <rect x="0" y="15.4" width="32" height="1.2" fill="url(#lg-ray)" />
      </svg>
      <span className="font-display text-[15px] font-medium tracking-[0.18em]">
        {dict.common.logoWord}<span className="text-spark-2">·</span>API
      </span>
    </span>
  );
}
