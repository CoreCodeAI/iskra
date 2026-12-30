import type { NextRequest } from "next/server";
import { defaultLocale, SHOWN_LOCALE_COOKIE, SITE_URL } from "@/i18n/config";
import { getPriceList, NEWAPI_INTERNAL_URL } from "@/lib/newapi";
import { withStaticPrices } from "@/lib/pricing-page";

/**
 * The console's price board, with the prices readable before its JavaScript runs.
 * deploy/Caddyfile sends only the exact path here; `/pricing/<model>` stays the console's.
 */

/** Set by the console in a browser that has signed in. */
const SESSION_HINT_COOKIE = "new_api_has_session";

/** Headers that describe the shell's own transfer, not this answer. */
const HOP_HEADERS = ["connection", "content-encoding", "content-length", "keep-alive", "transfer-encoding"];

/** The list is in Russian and for visitors; everyone else gets the console's page untouched. */
function wantsStaticPrices(request: NextRequest): boolean {
  if (request.cookies.has(SESSION_HINT_COOKIE)) return false;
  const shown = request.cookies.get(SHOWN_LOCALE_COOKIE)?.value ?? request.cookies.get("i18next")?.value;
  return !shown || shown.startsWith(defaultLocale);
}

export async function GET(request: NextRequest) {
  const wanted = wantsStaticPrices(request);
  if (!NEWAPI_INTERNAL_URL) return new Response("The console is not configured.\n", { status: 503 });

  // Read on every request: the shell names hashed files that change with a console release.
  const shell = await fetch(`${NEWAPI_INTERNAL_URL}/pricing`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const headers = new Headers(shell.headers);
  for (const name of HOP_HEADERS) headers.delete(name);
  headers.append("Vary", "Cookie");

  let html = await shell.text();
  const prices = wanted && shell.ok ? await getPriceList() : null;
  if (prices) html = withStaticPrices(html, prices, `${SITE_URL}/pricing`);
  return new Response(html, { status: shell.status, headers });
}
