# web — iskraapi.com

Next.js 16 (App Router, Cache Components), GSAP, three.js.

- `src/app/[lang]` — one page per locale (`/` ru, `/en`, `/zh`); `src/proxy.ts` does locale routing.
- `src/i18n/messages/*` — all copy, one file per section, ru is the source of truth.
- `src/config/site.ts` — console / API URLs (`NEXT_PUBLIC_*`, inlined at build).
- `src/config/catalog.ts` — models shown in the price table (+ fallback prices).
- `src/lib/newapi.ts` — reads New API's public `/api/status` and `/api/pricing` (server-only,
  cached 10 min, falls back to the catalog when `NEWAPI_INTERNAL_URL` is unset or unreachable).

```bash
npm run dev | npm run build | npx tsc --noEmit | npx eslint src
```
