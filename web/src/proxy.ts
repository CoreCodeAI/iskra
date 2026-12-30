import { NextResponse, type NextRequest } from "next/server";
import { DEEPSEEK_PATH } from "@/content/deepseek-docs";
import { LOCALE_COOKIE, defaultLocale, hasLocale } from "@/i18n/config";

/** Pages without an English and a Chinese version. */
const RUSSIAN_ONLY = [DEEPSEEK_PATH];

/**
 * Locale routing.
 * - `/en/...`, `/zh/...` → served as is.
 * - `/ru/...` → 308 to the unprefixed URL (one canonical URL per page).
 * - anything else → rewritten to `/ru/...`, unless the visitor explicitly picked another
 *   language earlier (cookie), then 307 to that language. Crawlers carry no cookie, so they
 *   always get the canonical Russian page at `/` and discover the rest through hreflang.
 * - a page written in Russian only is served in Russian whatever the cookie says.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const first = pathname.split("/")[1];

  if (first === defaultLocale) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(defaultLocale.length + 1) || "/";
    return NextResponse.redirect(url, 308);
  }

  if (hasLocale(first)) return NextResponse.next();

  const preferred = request.cookies.get(LOCALE_COOKIE)?.value;
  if (hasLocale(preferred) && preferred !== defaultLocale && !RUSSIAN_ONLY.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${preferred}${pathname === "/" ? "" : pathname}`;
    const res = NextResponse.redirect(url, 307);
    res.headers.set("Vary", "Cookie");
    return res;
  }

  const url = request.nextUrl.clone();
  url.pathname = `/${defaultLocale}${pathname}`;
  url.search = search;
  const res = NextResponse.rewrite(url);
  res.headers.set("Vary", "Cookie");
  return res;
}

export const config = {
  // Skip Next internals, API routes and any file with an extension (icons, og images, robots.txt,
  // sitemap.xml, llms.txt …). `/pricing` is the console's page, one URL for every language.
  matcher: ["/((?!_next/|api/|pricing$|.*\\..*).*)"],
};
