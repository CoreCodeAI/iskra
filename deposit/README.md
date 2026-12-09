# iskra deposit

Deposit addresses for Iskra USDT/USDC top-ups. Each customer gets one EVM address, the same on
BNB Smart Chain and Arbitrum, derived from one seed at `m/44'/60'/0'/0/<user id>`. Whatever
USDT or USDC reaches it is credited, and balances are swept to the treasury
`0xB1b68E8a03950Fb22205CC9Fcc7B08cE29253739` (`internal/chain/networks.go`).

This is a copy of CoreCode's `corecode-deposit` (commit b711830) with its own treasury, seed,
gas wallet and machine. Its design is corecode-infra's
`notes/workspace/proposed/feature/2026-11-13-per-user-evm-deposit-addresses.md`; the New API
side is `console/controller/topup_chain_deposit*.go`.

`deposit serve` is the service. The app asks it for a customer's address and pulls a feed of
cumulative received totals and alerts; the service watches the addresses through Alchemy
webhooks and a 30-minute reconciliation, confirms every read with a second provider, and
sweeps balances of 1 or more of a token into the treasury.

Each customer also gets a TRON address for Tether's TRC-20 USDT, derived from the same seed at
`m/44'/195'/0'/0/<user id>` (the path TronLink and TronWeb use). TRON is credit-only: nothing
sweeps it, so a TRON address's received total is its balance, and the coins stay on the
address until someone moves them by hand with the derived key. TRON has no Alchemy webhook:
an address whose deposit dialog is open is read every 15 s for 30 minutes, and every TRON
address every 2 hours. Each read asks TronGrid and PublicNode for the balance at their
solidified (irreversible) state, at a block both have solidified with the same id, and records
the smaller of the two answers.

## Commands

```sh
deposit serve
deposit address <index>...
deposit balances [-rpc URL] <network> <address>...
deposit version
```

`address` prints each index's EVM address, then its TRON address. It reads the seed from Secret Manager or a file and
refuses it unless index 0 derives `DEPOSIT_ADDRESS0`.

`balances` finds the network's confirmed block, `finalized` on BSC and 20 blocks behind `latest`
on Arbitrum, and
reads every listed token of every address at that block's hash through Multicall3, 300
balances per `eth_call`. It prints the block, then one line per address and token in whole
units. Without `-rpc` it uses Alchemy with the key in `DEPOSIT_ALCHEMY_KEY_SECRET`. An endpoint
that serves another chain is refused. Pass only keyless URLs to `-rpc`: a command line shows
in `ps` and shell history.

On a laptop, against a public node:

```sh
go run ./cmd/deposit balances -rpc https://arb1.arbitrum.io/rpc arbitrum 0x...
```

## The app API

On `DEPOSIT_API_ADDR` (`:8081`), reached only from iskra-1 (New API). Every request carries
`X-Deposit-Timestamp` (unix seconds, within 5 minutes) and `X-Deposit-Signature`, the hex
HMAC-SHA256 under the shared key of `METHOD \n requestURI \n timestamp \n body`. Every reply
carries `X-Deposit-Signature` over `response \n <the request's signature> \n body`.

| Request | Reply |
|---|---|
| `POST /v1/addresses {"user_id":n}` | The user's address and the networks and shown tokens; issues it on first call. The `tron` network carries its own `address` |
| `POST /v1/check {"user_id":n}` | Reads the user's addresses now, TRON included, and returns its totals; 404 if never issued, 429 within 10 s |
| `GET /v1/feed?after=seq&limit=n` | Totals and alerts after `seq`, in order; a total appears at its latest value |
| `POST /v1/activity {"user_id":n}` | The user's incoming transfers of the last day, newest first, at most 10, and the user's totals |

A total is `{user_id, address, network, token, contract, decimals, received, block, block_hash, time}`;
`received` is the cumulative amount in base units, as a decimal string. A `tron` total's
`address` and `contract` are Base58 (`T...`), and its `block_hash` is the TRON block id.

A transfer is `{network, token, contract, decimals, amount, tx_hash, block, seen_at, confirmed}`, as an
Alchemy webhook reported it. It is shown to the customer while it confirms and is never
credited. `confirmed` is true once the user's total of that token was read at or past its
block. A transfer a webhook missed is credited by the reconciliation but never listed.

Alchemy's webhooks arrive on `DEPOSIT_WEBHOOK_ADDR` (`:8080`) at `/alchemy/<network>`, through
iskra-1's Caddy route `/api/deposit/alchemy/*` (`deploy/Caddyfile` at the repo root).

## Deploying

```sh
deploy/deploy.sh          # build the pushed HEAD, copy it to iskra-deposit, restart
deploy/deploy.sh --env    # also replace the machine's env with deploy/deposit.env
```

`deploy.sh` refuses uncommitted changes under `deposit/` and a HEAD that is not on GitHub.

The machine's own firewall drops inbound connections; `deploy/firewall.sh`, which
`deploy.sh` applies and installs as the startup script, admits iskra-1 (10.240.15.2) to 8080 and 8081.

Logs: `gcloud compute ssh iskra-deposit --zone europe-north1-a --tunnel-through-iap --command 'sudo docker logs --tail 100 iskra-deposit'`.

## Backups

The database is the only record of the sweeps, and a total is the balance plus the sweeps,
so without it every total reads low and nothing more is credited until the new totals pass
the old ones.

- The service writes `deposit-<UTC hour>.db` into `backups/` beside `DEPOSIT_DB` every
  hour with `VACUUM INTO`, and keeps 48. Three failures in a row alert.
- The disk `iskra-deposit` is in the snapshot schedule `iskra-deposit-daily` (19:00 UTC,
  kept 14 days, kept after the disk is deleted).

To restore, stop the container, copy the chosen file over `deposit.db` (and remove
`deposit.db-wal` and `deposit.db-shm`), and start it. Sweeps made after that copy are
missing from it: before starting, list each address's token transfers to the treasury
since the copy's hour on the block explorer and compare them with the `sweeps` table.

## The machine and its keys

- Machine `iskra-deposit` (`europe-north1-a`, `e2-small`, COS), internal IP `10.240.15.4`
  (`iskra-deposit-internal`), on the subnet `iskra-fi` beside iskra-1. Its external IP is for
  outbound calls only (Alchemy, the public nodes, Secret Manager). Inbound: `iskra-deposit-iap-ssh`
  (IAP login) and `iskra-deposit-from-app` (iskra-1 to 8080 and 8081); the host firewall
  (`deploy/firewall.sh`) admits the same.
- Service account `iskra-deposit@`: log and metric writer, and reader of the secrets below.
- Secrets (Secret Manager, `europe-north1`):

  | Secret | Content |
  |---|---|
  | `iskra-deposit-seed` | BIP-39 mnemonic (24 words); index 0 is `0xaf9E68ae918112c428f2195ea71Deb48a66072F5` |
  | `iskra-deposit-gas-key` | Gas wallet key, address `0xF9E499d5A028e5a91b9fA92028E6Aa903ef419Ed`: BNB on BSC, ETH on Arbitrum |
  | `iskra-deposit-app-hmac` | The HMAC key New API and the service sign with (New API's `ChainDepositHmacSecret`) |
  | `iskra-deposit-alchemy-api-key` | Alchemy API key of the app "Iskra" (`kvv2c54sybbmlson`, account Sseason1991); BNB Smart Chain Mainnet and Arbitrum Mainnet must stay enabled on it |
  | `iskra-deposit-alchemy-auth-token` | That account's webhook (Notify) auth token; the service creates and fills its two webhooks itself |

  `deploy/create.sh` made the resources; `deploy/keys.sh` generated the seed and the gas key on
  the machine with Foundry's `cast`, wrote them straight to Secret Manager, printed only the
  addresses, and revoked the machine's write access. **Never replace the seed**: every issued
  address derives from it. Keep an offline copy
  (`gcloud secrets versions access 1 --secret iskra-deposit-seed`, run by the owner, on paper).
- Logging in to the machine is as good as holding the seed. Grant no CI account OS Login or IAP
  on it.
- Top up the gas wallet when the service alerts that it is low; send BNB (BSC) or ETH
  (Arbitrum) to its address.

## Networks and tokens

| Network | Chain | Confirmed at | Tokens |
|---|---|---|---|
| `bsc` | 56 | `finalized` | USDT, USDC (Binance-Peg, 18 decimals) |
| `arbitrum` | 42161 | `latest` − 20 blocks | USDT0, USDC (6 decimals); USDC.e credited but not shown |
| `bsc-testnet` | 97 | `finalized` | the faucet's USDT and USDC (18 decimals) |
| `arbitrum-sepolia` | 421614 | `latest` − 20 blocks | Circle's test USDC (6 decimals) |
| `tron` | 728126428 | solidified | Tether's USDT `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t` (6 decimals); credited, never swept |

Contracts are in `internal/chain/networks.go`, and TRON's in `internal/tron/tron.go`.

## Configuration

| Variable | Meaning |
|---|---|
| `DEPOSIT_SEED_SECRET` | `projects/<project>/secrets/<secret>` holding the BIP-39 mnemonic, read with the machine's service account |
| `DEPOSIT_SEED_FILE` | A file holding the mnemonic, for local work, readable by its owner only; set this or the secret, not both |
| `DEPOSIT_ADDRESS0` | The address the seed derives at index 0; required |
| `DEPOSIT_ALCHEMY_KEY_SECRET` | `projects/<project>/secrets/<secret>` holding the Alchemy API key, for `serve` and for `balances` without `-rpc` |

`serve` also needs `DEPOSIT_GAS_KEY_SECRET` with `DEPOSIT_GAS_ADDRESS` (the key must be that
address's), `DEPOSIT_HMAC_SECRET`, `DEPOSIT_NETWORKS`, `DEPOSIT_DB`, and for webhooks
`DEPOSIT_ALCHEMY_AUTH_SECRET` with `DEPOSIT_HOOK_URL`. `DEPOSIT_SWEEP=off` stops sweeping.
`DEPOSIT_TRON_NODES=<main>,<check>` (two https TRON nodes) turns TRON on; unset, no TRON
address is issued or read.
`deploy/deposit.env` is the production set.

Secret Manager is read through the metadata server, so outside GCP only `DEPOSIT_SEED_FILE`
and `-rpc` work.

## Limits

- Only the five production tokens and three testnet tokens are read; a coin on any other
  contract or chain is not seen.
- A user id at or above 2^31 has no address.
- Credit waits for both providers; while the public node is down, nothing is credited.
- TRON: only USDT-TRC20 is read. TRON coins are not swept; moving them to the treasury is a
  manual job with the key from the seed, and once anything moves coins off a TRON address its
  total would fall, so sweeping needs `received = balance + sweeps` first.
- TRON is read through keyless public nodes, which rate-limit: the 2-hour reconciliation is
  paced at 20 addresses a second.
- One token whose `balanceOf` fails, for example while paused, fails every read on its
  network.
