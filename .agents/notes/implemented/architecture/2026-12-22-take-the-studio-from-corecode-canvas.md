# Agent Note: Take the studio's build from corecode-canvas

Status: implemented

## Problem

The studio at `canvas.iskraapi.com` came from `iskra-canvas`, a copy of `corecode-canvas`
with its text translated in place. Every fix had to be merged into the copy and its new
strings translated there, so the two drifted.

## Decision

- **`corecode-canvas` builds both studios.** The same commit produces CoreCode's studio and,
  with `STUDIO_SITE=iskra`, the Russian one: the text comes from a dictionary and the site's
  address, brand and currency from a constants file.
- **This repository keeps its pin.** `corecode-canvas` publishes the image in CoreCode's
  registry. An operator copies it unchanged to Iskra's, and `deploy/canvas/Dockerfile` pins it by
  digest. A CoreCode release never reaches Iskra without a change here.
- **The origin and the built-in channel's id stay.** Canvases and keys live in the browser
  under `canvas.iskraapi.com`, so customers keep them.
- **`iskra-canvas` stays readable until 2027-01-05**, and is then archived. Rolling back is
  restoring the previous pin, `v1.0.0-8cdd0a28`, whose image stays in the registry.

## Alternatives considered

- **Keep merging into the copy.** The copy differed in 229 source files, 216 of them only in
  text.
- **Pull from CoreCode's registry.** iskra-1 would need read access to every CoreCode image.

## Verification

- The copied image has the digest `corecode-canvas`'s main run published, and its 364 files
  equal the build that was compared with the live studio.
- That comparison: 146 states, reached by clicking every visible control on the pages, in the
  settings and in a canvas, carry the same text as `v1.0.0-8cdd0a28`, apart from generated ids
  and timestamps.
- A browser holding the old build's canvases and key opened them in the new build.
- Not verified before the release: generating an image or a video with a real key.
