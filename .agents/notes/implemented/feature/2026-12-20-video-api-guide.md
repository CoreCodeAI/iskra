# Agent Note: Serve a video API guide at /docs/video from the site

Status: implemented

## Problem

Iskra sells fifteen video models in the `Seedance视频` and `WAN3.0` groups, and nothing on
iskraapi.com says how to call them. The home page shows an animation, and `llms.txt` named
`/v1/video/generations` rather than the `/v1/videos` routes the video plugins serve. A customer, or
the AI that writes the customer's integration, had to guess the request fields, each model's
limits and prices, and above all what to do when a submit times out. Resending it starts and
bills a second video.

## Decision

A guide at `/docs/video` in Russian, English and Chinese, rendered by the Next.js site
(`web/src/app/[lang]/docs/video/page.tsx`) from `web/src/content/video-docs.ts`.

- **Content outside the dictionary.** The guide is long and only its page reads it, so it is a
  module of its own, not a section of the site dictionary that every page ships to the browser.
  Russian is still the source of the shape, through `defineMessages`.
- **Facts from the deployed console and plugins.** Prices are the console's own, read from
  `/api/pricing` on 2026-12-20 at 82 ₽ a unit. Duration ranges, reference limits and ratios
  are the task plugins' (`corecode-infra/config/task-plugins/`) checks, which refuse anything
  outside them before charging. The page names the console's price page as the authority.
- **Only HTTPS references.** The console has no `TASK_PLUGIN_FILE_URL_BUCKET`, so a plugin
  cannot turn a multipart upload or a `data:` URL into a link the generator can fetch. The guide
  asks for public links and says uploads are not accepted yet.
- **Routing.** Russian pages carry no prefix, so `/docs/video` went to New API. Caddy's
  `@brand` matcher now sends `/docs/*` to the site; New API serves no `/docs` route.
  `deploy/gcp/remote.sh` restarts Caddy when the Caddyfile changes.
- **Discovery.** The sitemap lists the guide in every language, `llms.txt` names the
  `/v1/videos` routes and the guide, and the home page's video section links to it.

CoreCode's guide at `corecode.live/docs/videos/` covers the same API and was extended at the
same time; the two differ where the deployments differ: ruble prices, a 403 for an
insufficient balance where CoreCode answers 402, and no uploads.

## Alternatives considered

- **Point `docs_link` at the guide.** The console's menu link would then skip the API overview
  on the home page, which covers text models too. The guide is one topic; the link stays.
- **Publish a Markdown file only, like other gateways do.** An AI reads it well, people do not,
  and it would carry none of the site's languages or metadata.
- **Do nothing** — customers keep asking support how to call the video models, and each
  integration written without the guide risks resubmitting on a timeout.

## Consequences

- Prices and model limits are written into the page. A price change, a new video model or a
  plugin with other limits needs the page updated in the same change.
- When the console gains a file store for task plugins, the media section should say uploads
  work.

## Verification

`npm run lint` and `npm run build` in `web/`; the build lists `/ru/docs/video`,
`/en/docs/video` and `/zh/docs/video`. With `next start`, `/docs/video` answered 200 with the
Russian title and canonical `https://iskraapi.com/docs/video`, the sitemap listed the three
pages, and `/en` linked to `/en/docs/video`. Screenshots at 1280 and 500 px wide showed the
tables and code blocks inside the viewport.
