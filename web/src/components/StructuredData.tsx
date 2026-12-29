import { SITE_URL, localeInfo, localeUrl, locales, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/types";

/**
 * schema.org JSON-LD for search engines and AI answer engines (GEO):
 * Organization + WebSite + WebPage + Service + FAQPage, all in the page's language.
 * It describes the home page and quotes its FAQ, so only the home page renders it.
 */
export default function StructuredData({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const m = dict.meta;
  const lang = localeInfo[locale].htmlLang;
  const orgId = `${SITE_URL}/#org`;
  const siteId = `${SITE_URL}/#website`;
  const pageUrl = localeUrl(locale);

  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: m.siteName,
        alternateName: ["Искра API", "Iskra API", "iskraapi"],
        url: localeUrl("ru"),
        logo: `${SITE_URL}/icon.svg`,
        areaServed: { "@type": "Country", name: "Russia" },
      },
      {
        "@type": "WebSite",
        "@id": siteId,
        url: localeUrl("ru"),
        name: m.siteName,
        publisher: { "@id": orgId },
        inLanguage: locales.map((l) => localeInfo[l].htmlLang),
      },
      {
        "@type": "WebPage",
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name: m.title,
        description: m.description,
        inLanguage: lang,
        isPartOf: { "@id": siteId },
        about: { "@id": `${SITE_URL}/#service` },
        primaryImageOfPage: `${SITE_URL}/og/${locale}.png`,
      },
      {
        "@type": "Service",
        "@id": `${SITE_URL}/#service`,
        name: m.siteName,
        serviceType: m.serviceType,
        description: m.summary,
        provider: { "@id": orgId },
        areaServed: { "@type": "Country", name: "Russia" },
        availableLanguage: locales.map((l) => localeInfo[l].htmlLang),
        url: pageUrl,
      },
      {
        "@type": "FAQPage",
        "@id": `${pageUrl}#faq`,
        inLanguage: lang,
        mainEntity: dict.faq.items.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // escape "<" so content can never close the script tag
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, "\\u003c") }}
    />
  );
}
