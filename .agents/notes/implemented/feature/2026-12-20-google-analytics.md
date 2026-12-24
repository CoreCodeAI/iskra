# Agent Note: Google Analytics on iskraapi.com

Status: implemented

## Problem

The operators want visitor analytics for iskraapi.com. The site has two front ends: the
Next.js marketing site under `/`, `/en`, `/zh` and the New API console on every other path.
Neither loaded a tag, and no GA property existed for Iskra.

## Decision

- **A property of its own.** Iskra is GA4 property 571101007 in the AlphaFox account, beside
  CoreCode's, with web stream `iskraapi.com` and measurement ID `G-PKMBB9L5Q6`; reporting
  time zone Moscow, currency RUB, event retention 14 months.
- **One place holds the ID.** `deploy/compose.yaml` declares it once as the YAML anchor
  `x-ga-measurement-id` and hands it to both services: the site's build argument
  `NEXT_PUBLIC_GA_ID` and the console's `GOOGLE_ANALYTICS_ID`.
- **The console uses New API's own injection.** `InjectGoogleAnalytics` in `console/main.go`
  fills the `<!--Google Analytics-->` placeholder of `index.html` at startup when the variable
  is set, so the fork carries no change for it.
- **The site renders the tag only when the ID is present.** `GoogleAnalytics.tsx` loads gtag.js
  with `next/script` after hydration and renders nothing when `NEXT_PUBLIC_GA_ID` is empty or
  not a `G-` ID, so local and preview builds send no hits.
- **Credentials in URLs are redacted in the stream.** The password reset link
  (`?email=&token=`) and the OAuth callback (`?code=&state=&flow_token=`) carry credentials in
  the query string, and GA sends the full page URL. The stream redacts email addresses and
  the keys `token`, `code`, `state`, `email` and `flow_token` in the browser before a hit
  leaves.
- **The Creation Studio has its own stream** in this property since 2026-12-24:
  `canvas.iskraapi.com`, `G-MVFWMMSENK`, built into the image `deploy/canvas/Dockerfile` pins.
  A studio address can hold the visitor's prompt, and this site's stream reports full
  addresses. The studio's build cleans the address, and Google's automatic collection is off in
  its stream and tag; corecode-infra's note `2026-12-24-measure-both-studios-with-google-analytics`
  lists those settings.

## Alternatives considered

- **Reuse CoreCode's property `G-YX61KN6RQZ`.** It would mix two products, two currencies and
  two audiences in one set of reports.
- **Read the ID from an option at request time, as corecode-app does.** That needs the option
  plumbing corecode-app added to its fork; a startup variable costs a restart to change, and
  the ID is not expected to change.
- **Hard-code the snippet in `console/web/index.html`.** It bypasses the placeholder New API
  already fills and would send hits from every local build.

## Consequences

- Changing the ID is a release: the site rebuilds and the console restarts.
- The redaction lives in the GA admin (Admin → Data streams → iskraapi.com → Redact data),
  not in this repository. Turning it off sends reset tokens to Google. A new console URL that
  carries a credential under a new query key needs that key added to the list.
- The privacy policy option is empty, so no document lists GA yet; when one is written it
  must name Google Analytics as a recipient.

## Verification

- `NEXT_PUBLIC_GA_ID=G-TESTLOCAL1 npm run build`: `ru.html` contains the gtag.js script and
  `gtag('config','G-TESTLOCAL1')`. A build without the variable contains no
  `googletagmanager` reference.
- `deploy/compose.yaml` parsed with `yaml@2.8.1` resolves both `NEXT_PUBLIC_GA_ID` and
  `GOOGLE_ANALYTICS_ID` to the same ID.
