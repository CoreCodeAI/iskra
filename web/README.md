# web — iskraapi.com

Next.js 16 (App Router, Cache Components), GSAP, three.js.

- `src/app/[lang]` — one page per locale (`/` ru, `/en`, `/zh`); `src/proxy.ts` does locale routing.
- `src/i18n/messages/*` — all copy, one file per section, ru is the source of truth.
- `src/config/site.ts` — console / API URLs (`NEXT_PUBLIC_*`, inlined at build).
- `src/app/pricing/route.ts` — the console's `/pricing` page with the prices already in its HTML.
- `src/lib/price-list.ts` — ruble prices computed from New API's `/api/pricing`;
  `src/lib/newapi.ts` reads them (server-only, cached 5 min; a build reads the public console).
- `src/content/payment.ts` — what the site's docs and prices say about paying, in one place.

```bash
npm run dev | npm run build | npx tsc --noEmit | npx eslint src
```
