# Agent Note: Keep the console out of search results, and describe the home page only on the home page

Status: implemented

## Problem

Caddy sends every path the site does not own to the console, which answers with one
JavaScript shell and status 200. `/blog`, `/models` and any mistyped address therefore looked
like real pages to a crawler, on `iskraapi.com` and again on `api.iskraapi.com`, and nothing
told it to leave them out.

The site's structured data was in the root layout. `/docs/video` therefore also declared the
home page's `WebPage`, its `Service` and its `FAQPage`, whose questions are not on that page.

## Decision

- **Everything the console answers carries `X-Robots-Tag: noindex`**, set in
  `deploy/Caddyfile`. `/pricing` is the exception on the main domain, because `sitemap.xml`
  lists it. All of `api.iskraapi.com` carries the header: its pages are copies.
- **`StructuredData` is rendered by the home page, not by the layout.** The video guide has no
  structured data of its own.

## Alternatives considered

- **`Disallow` in robots.txt.** A crawler that may not fetch a page never sees noindex, and can
  still list the address when another page links to it.
- **Answer 404 for paths the console does not know.** The console's routes live in its client
  code, so Caddy would need a copy of that list, and a route missing from the copy would break
  a page customers use.
- **Leave out `/pricing` too and drop it from the sitemap.** It is the only page with every
  price. It needs a server-rendered page to do well in search, which is a separate change.

## Consequences

A changed Caddyfile restarts Caddy on deploy, which cuts the requests in progress. Afterwards:

```sh
curl -sI https://iskraapi.com/blog | grep -i x-robots-tag        # noindex
curl -sI https://api.iskraapi.com/ | grep -i x-robots-tag        # noindex
curl -sI https://iskraapi.com/ | grep -i x-robots-tag            # nothing
curl -sI https://iskraapi.com/pricing | grep -i x-robots-tag     # nothing
```
