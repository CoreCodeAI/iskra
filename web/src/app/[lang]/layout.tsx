import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Unbounded, Manrope, JetBrains_Mono, Noto_Sans_SC } from "next/font/google";
import "../globals.css";
import { I18nProvider } from "@/i18n/I18nProvider";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, hreflangAlternates, localeInfo, localeUrl, locales } from "@/i18n/config";
import StructuredData from "@/components/StructuredData";
import LocaleSuggest from "@/components/LocaleSuggest";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { ARRIVAL_SCRIPT } from "@/lib/arrival";

const display = Unbounded({
  variable: "--nf-display",
  subsets: ["latin", "cyrillic"],
  weight: ["300", "400", "500", "700", "900"],
});

const sans = Manrope({
  variable: "--nf-body",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
});

const mono = JetBrains_Mono({
  variable: "--nf-code",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500"],
});

// Chinese glyph fallback. Google serves it in small unicode-range slices, so browsers
// only download the pieces a page actually uses (i.e. nothing on ru/en pages).
const cjk = Noto_Sans_SC({
  variable: "--nf-cjk",
  weight: "variable",
  preload: false,
  display: "swap",
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const m = getDictionary(lang).meta;
  const info = localeInfo[lang];
  const ogImage = { url: `/og/${lang}.png`, width: 1200, height: 630, alt: m.ogAlt };

  return {
    metadataBase: new URL(localeUrl("ru")),
    title: m.title,
    description: m.description,
    keywords: m.keywords,
    applicationName: m.siteName,
    alternates: {
      canonical: localeUrl(lang),
      languages: hreflangAlternates(),
    },
    openGraph: {
      type: "website",
      url: localeUrl(lang),
      siteName: m.siteName,
      title: m.title,
      description: m.description,
      locale: info.ogLocale,
      alternateLocale: locales.filter((l) => l !== lang).map((l) => localeInfo[l].ogLocale),
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title: m.title,
      description: m.description,
      images: [ogImage],
    },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  };
}

export const viewport: Viewport = {
  themeColor: "#07060a",
};

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <html
      lang={localeInfo[lang].htmlLang}
      className={`${display.variable} ${sans.variable} ${mono.variable} ${cjk.variable} antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: ARRIVAL_SCRIPT }} />
        <link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt" />
      </head>
      <body>
        <StructuredData locale={lang} dict={dict} />
        <I18nProvider locale={lang} dict={dict}>
          {children}
          <LocaleSuggest />
        </I18nProvider>
        <GoogleAnalytics />
      </body>
    </html>
  );
}
