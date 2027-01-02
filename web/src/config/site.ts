/**
 * Public endpoints of the Iskra platform. The account console and the API are served by
 * New API (see /deploy); this site only links to them. Values are inlined at build time.
 */
const trim = (u: string) => u.replace(/\/+$/, "");

/** New API web console (accounts, keys, wallet, usage): same origin as the site, other paths. */
export const CONSOLE_URL = trim(process.env.NEXT_PUBLIC_CONSOLE_URL ?? "https://iskraapi.com");

/** New API relay origin used in code samples. */
export const API_URL = trim(process.env.NEXT_PUBLIC_API_URL ?? "https://api.iskraapi.com");
export const API_BASE_URL = `${API_URL}/v1`;

/** The Creation Studio (CoreCodeAI/corecode-canvas), a separate static site. */
export const CANVAS_URL = trim(process.env.NEXT_PUBLIC_CANVAS_URL ?? "https://canvas.iskraapi.com");

/** Support / sales chat (also shown as @iskraapi in the FAQ card). */
export const TELEGRAM_URL = "https://t.me/iskraapi";

/** Iskra's page in the AIDive catalog, linked from the footer in exchange for their link. */
export const AIDIVE_URL = "https://aidive.org/ai/iskra-api";

/** Deep links into the New API console (routes of New API's frontend). */
export const consoleLinks = {
  signUp: `${CONSOLE_URL}/sign-up`,
  signIn: `${CONSOLE_URL}/sign-in`,
  dashboard: `${CONSOLE_URL}/dashboard`,
  keys: `${CONSOLE_URL}/keys`,
  wallet: `${CONSOLE_URL}/wallet`,
  pricing: `${CONSOLE_URL}/pricing`,
} as const;
