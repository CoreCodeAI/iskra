# Agent Note: The marketing site records campaigns and invite codes for sign-up

Status: implemented

## Problem

The console makes promotion links (`/campaign-links`, short links under `/c/`) and credits
sign-ups to them from two cookies and a saved invite code. Only console pages wrote them. A
link that landed on `/`, `/en`, `/zh` or `/docs/*` lost its utm tags and invite code when the
visitor went on to `/sign-up`, because the site's own pages are the referrer there.

## Decision

`web/src/lib/arrival.ts` holds one inline script, and the root layout puts it in the head of
every page. It writes `cc_ft` (first visit, only when absent) and `cc_lt` (each visit with a
utm tag or an outside referrer) for 90 days, and saves `?aff=` or `?ref=` under the
localStorage key `aff`. Names, fields and limits are corecode-app's
(`web/src/lib/last-touch.ts`, and `cc_ft` beside it), whose server reads them at sign-up.
`scripts/arrival.test.mjs` runs the script and pins that format.

Links should land on `/`, `/en`, `/zh`, `/docs/video` or a console page. `/docs` redirects to
`/#api` and drops the query.

## Alternatives considered

- **A client component that writes them after hydration.** A visitor who clicks "sign up"
  before the page's scripts have loaded would lose the campaign.
- **Land every link on `/sign-up`.** It needs no change here, but sends cold traffic past the
  page that explains the product.
- **Add the tags to the site's sign-up links.** It covers one click path and loses a visitor
  who returns the next day.

## Consequences

- The site sets two first-party cookies that hold the campaign, referrer host and landing
  path. A privacy policy, when one is written, must name them.
- A change to the cookie format in corecode-app needs the same change here.
- The dialog that creates links with an invite code arrives with corecode-app's server image,
  pinned in `deploy/new-api/image`, not with this change.

## Verification

- `node --test scripts/arrival.test.mjs` passes; `npm run lint` and `npm run build` pass in
  `web/`.
- In Chromium, the production build recorded a link's tags and invite code on `/`, `/en`, `/zh`
  and `/docs/video`, and a later plain visit kept them.
- Not verified: a sign-up on iskraapi.com that came through such a link.
