# Agent Note: Bill gpt-image by the picture, in CoreCode's shape

Status: implemented

## Problem

Iskra's five gpt-image models billed per token: `p * 5 + cr * 1.25 + img * 8 + img_cr * 2 +
c * 30`, with no `img_o` term, so the tokens the model generates stay inside `c` and are
charged at the completion rate. CoreCode sells the same five models, through the same
upstream channels, by the picture: `tier("image", fixed(0.32)) * image_count` times a
multiplier that halves a 1K size and raises a 4K one by half.

The 2026-12-19 survey anchored Iskra's per-token prices and left the shape difference open.
Two things made it worth closing. A customer asking the two sites for the same picture
cannot see why one charges per token and one per picture. And per-token billing has no idea
what it is selling: a 4K image carries about 26,000 output tokens against a 2K image's
2,566, so a 4K picture cost ten times a 2K one on Iskra and one and a half times on
CoreCode.

## Decision

Bill the five models by the picture, with CoreCode's expression: the same size lists, the
same 0.5 and 1.5 multipliers, `image_count` so a batch pays per picture. Only the base
price differs.

The base is 12.6 ₽ for a 2K picture. It comes from the standing rule — half of the dearest
of the three named Russian resellers — applied to the only one that lists these models.
ProxyAPI prices them per token, so converting its listing to a per-picture figure needs the
tokens a real picture costs; those were read from 30 days of CoreCode's production logs.
Each size band yields its own ceiling on the base, and the tightest, the 1K band at 12.63,
is the one that binds. Rounded down: 12.6.

`anchor-prices.json` grows a third per-unit shape, `perImage`, beside `perSecond` and
`perCall`, and `scripts/anchor-prices.mjs` builds the expression rather than scaling one:
there is no per-picture base in a per-token expression to scale from. Switching a model to
`perImage` also drops any `ModelRatio` and `CompletionRatio` it carried, so nothing reading
the plain fields reports a per-token price for a model that charges per picture.

The derivation is in `docs/pricing/2026-12-20-gpt-image-per-image.md`.

## Alternatives considered

**Keep per-token billing and only re-anchor the price.** It is what 2026-12-19 did, and it
leaves the 4K band charging ten times the 2K band against CoreCode's one and a half. The
request was to match CoreCode's shape, and the shape is where the two boards diverged.

**Hold revenue neutral at 9.07 ₽ per 2K picture.** That is what the current per-token
prices take across CoreCode's 30-day mix, so nobody's bill would move in aggregate. It was
rejected because it abandons the rule every other model on the board is priced by: the
anchor half. Revenue neutrality is an accident of one month's size mix, and the next
month's mix would silently reprice the board.

**Give 4K a larger multiplier than CoreCode's 1.5, so the band keeps more of its price.**
It would hold 4K revenue up, but it is exactly the divergence this change exists to remove,
and 4K is 3% of requests.

**Scale the existing expression instead of building a new one.** There is no per-picture
coefficient in `p * 5 + … + c * 30` to scale, so the generator would have had to invent
one. Building the expression from the anchor keeps one path from the agreed rubles to what
New API stores.

## Consequences

A 1K picture goes from about 3.41 ₽ to 6.30 ₽ and a 2K one from 7.08 ₽ to 12.60 ₽, while a
4K one falls from about 65.97 ₽ to 18.90 ₽. The 4K fall is the point of the change rather
than a side effect: a 4K picture was expensive only because per-token billing counted its
tokens. 4K is 3% of requests, and on CoreCode's volume the five models take about 39% more
in total.

CoreCode's live expression is pinned in `scripts/anchor-prices.test.mjs` as the comparison.
A size one site halves and the other does not would charge two customers of the same
upstream differently for the same picture, and the test fails on any difference outside
`fixed()`. It is a copy, so it goes stale if CoreCode changes its own sizes; that is the
intended failure, since the two boards are meant to move together.

The size distribution behind the base is CoreCode's, because Iskra has no gpt-image traffic
of its own yet. Re-derive the base from Iskra's own distribution once there is a month of
it.

## Verification

`node scripts/anchor-prices.mjs --check` passes twice in a row, so the generated board is a
fixed point. `node --test scripts/anchor-prices.test.mjs` passes 23 tests, five of them new.
Two mutations were run against the new guards: dropping one size from the 1K list failed the
CoreCode-shape test, and moving the anchor to 14 ₽ without regenerating failed `--check`.
