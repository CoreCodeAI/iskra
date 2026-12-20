import "server-only";
import { cacheLife } from "next/cache";
import { CANVAS_URL, CONSOLE_URL } from "@/config/site";

/**
 * The console's menu bar, read from New API rather than restated here.
 *
 * The site and the console are one product on one domain, so they show one menu.
 * New API builds the console's bar from the `HeaderNavModules` option, which it
 * publishes on the unauthenticated `/api/status`; this reads the same value, so an
 * operator who turns a module on or off in the console changes both bars at once
 * and neither can drift from the other.
 *
 * Only the labels are ours: New API names the modules, not the words a reader sees,
 * and the site is translated into three languages the console does not share.
 */

const NEWAPI_INTERNAL_URL = process.env.NEWAPI_INTERNAL_URL?.replace(/\/+$/, "");

/** A module is `false`, `true`, or an object that can also demand a sign-in. */
type NavModule = boolean | { enabled?: boolean; requireAuth?: boolean } | undefined;

type HeaderNavModules = {
  home?: NavModule;
  console?: NavModule;
  canvas?: NavModule;
  pricing?: NavModule;
  rankings?: NavModule;
  docs?: NavModule;
  about?: NavModule;
};

/** A module key, which is also the key of its label in the `nav` messages. */
export type NavId = "home" | "console" | "canvas" | "pricing" | "rankings" | "docs" | "about";

export type NavLink = {
  id: NavId;
  href: string;
  /** Set when the link leaves the site and the console, so it opens in a new tab. */
  external?: boolean;
};

/**
 * The bar when New API cannot be read: during a build with no console, and on a
 * console outage. It is the set an operator has to turn modules off from, so a
 * reader never loses the pricing page to a failed fetch.
 */
const FALLBACK: NavLink[] = [
  { id: "pricing", href: `${CONSOLE_URL}/pricing` },
  { id: "docs", href: "/#api" },
  { id: "console", href: `${CONSOLE_URL}/dashboard` },
  { id: "canvas", href: `${CANVAS_URL}/`, external: true },
];

/** New API treats a missing module as on, and an object as on only when `enabled`. */
function isOn(module: NavModule): boolean {
  if (module === undefined) return true;
  if (typeof module === "boolean") return module;
  return module.enabled === true;
}

export function buildNavLinks(
  modules: HeaderNavModules | null,
  docsLink?: string
): NavLink[] {
  if (!modules) return FALLBACK;
  const links: NavLink[] = [];
  // The order is New API's own (useTopNavLinks), so the two bars list the same
  // things in the same places.
  if (isOn(modules.home)) links.push({ id: "home", href: "/" });
  if (isOn(modules.console)) links.push({ id: "console", href: `${CONSOLE_URL}/dashboard` });
  if (isOn(modules.canvas)) links.push({ id: "canvas", href: `${CANVAS_URL}/`, external: true });
  if (isOn(modules.pricing)) links.push({ id: "pricing", href: `${CONSOLE_URL}/pricing` });
  if (isOn(modules.rankings)) links.push({ id: "rankings", href: `${CONSOLE_URL}/rankings` });
  if (isOn(modules.docs)) {
    // `docs_link` is an operator-set URL; it may point off the site entirely.
    const href = docsLink || `${CONSOLE_URL}/docs`;
    const external = !href.startsWith("/") && !href.startsWith(CONSOLE_URL);
    links.push({ id: "docs", href, external });
  }
  if (isOn(modules.about)) links.push({ id: "about", href: `${CONSOLE_URL}/about` });
  return links;
}

/** Parse the option, which New API publishes as a JSON string inside its status. */
export function parseNavModules(value: unknown): HeaderNavModules | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as HeaderNavModules;
  } catch {
    return null;
  }
}

/** The menu bar, cached and refreshed in the background like the price table. */
export async function getNavLinks(): Promise<NavLink[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86400 });

  if (!NEWAPI_INTERNAL_URL) return FALLBACK;
  try {
    const res = await fetch(`${NEWAPI_INTERNAL_URL}/api/status`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return FALLBACK;
    const body = (await res.json()) as {
      success?: boolean;
      data?: { HeaderNavModules?: unknown; docs_link?: unknown };
    };
    if (body.success === false) return FALLBACK;
    const modules = parseNavModules(body.data?.HeaderNavModules);
    const docsLink =
      typeof body.data?.docs_link === "string" ? body.data.docs_link : undefined;
    return buildNavLinks(modules, docsLink);
  } catch {
    return FALLBACK;
  }
}
