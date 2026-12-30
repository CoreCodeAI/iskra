# Agent Note: Answer how to pay for the DeepSeek API on a page of its own

Status: implemented

## Problem

A reader who wants the DeepSeek API from Russia asks two things: how to pay for it, and what it
costs. The site answers neither. Prices are on the console's `/pricing`, which needs JavaScript,
and no page says that an Iskra balance and a DeepSeek account are separate.

## Decision

- **One page, `/docs/deepseek-api`, in Russian only.** `/en` and `/zh` answer 404 for it, it has no
  hreflang alternates, and `web/src/proxy.ts` serves it in Russian to a visitor whose language
  cookie says otherwise.
- **DeepSeek's facts carry their source and the day they were read.** Its prices are typed into
  `web/src/content/deepseek-docs.ts`, because DeepSeek publishes them only as a page.
- **Iskra's prices are computed from `/api/pricing`** (`web/src/lib/price-list.ts`), re-read every
  five minutes. An image is built without a console beside it, so the build reads the public one.
  When neither answers, the page links to `/pricing` and shows no price.
- **Measured costs are the charges in the usage log**, five requests for each row, with the median
  and the range.
- **The words about paying Iskra live in `web/src/content/payment.ts`.**
- **The page is in the sitemap and linked from the Russian `/docs/video`.**

## Alternatives considered

- **Type Iskra's prices into the page** — a price change in the console would leave the page wrong.
- **Read prices during the request, inside `Suspense`** — the streamed part needs JavaScript, and
  the page is meant to be read without it.
- **Translate the page** — the question about Russian cards has no reader in English or Chinese.

## Consequences

- DeepSeek's prices, its payment methods, the comparison and the measurements are dated text.
  Read the sources again and change `CHECKED` when they change.
- A change of Iskra's payment methods is a change of `payment.ts`.
- A build reaches `iskraapi.com`; without it the page has no prices until its first refresh,
  a minute after the start.

## Verification

- `node --test scripts/price-list.test.mjs`; `lint`, `tsc` and `build` in `web/`.
- The built site behind Caddy 2.10.2 with `deploy/Caddyfile`: the page answers without JavaScript,
  its DeepSeek prices equal the live `/api/pricing`, and it does not overflow at 390 and 320 px.
- The `curl` example ran as printed. The other requests behind the figures were sent on 2026-12-30.
