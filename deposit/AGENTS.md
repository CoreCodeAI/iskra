# iskra deposit agent guide

This directory is a copy of CoreCode's `corecode-deposit` service, run for Iskra with its own
treasury, seed, gas wallet and machine (see README.md). This file records only what is true of
this service.

The design is corecode-infra's note
`notes/workspace/proposed/feature/2026-11-13-per-user-evm-deposit-addresses.md`. The machine,
its firewall and its secrets are in README.md.

## Navigation

- `cmd/deposit/` — the command: configuration, the seed check, the subcommands.
- `internal/hd/` — BIP-39 mnemonic validation and seed, BIP-32 private derivation along
  `m/44'/60'/0'/0/<index>`, and TRON's `m/44'/195'/0'/0/<index>`. `english.txt` is BIP-39's word list, unchanged.
- `internal/chain/` — the networks and tokens (`networks.go`), the JSON-RPC client
  (`rpc.go`), balances at a confirmed block through Multicall3 (`balances.go`).
- `internal/chain/tx.go` — nonces, receipts, gas, EIP-155 signing.
- `internal/store/` — the SQLite state: addresses, totals, sweeps, gas top-ups, alerts.
- `internal/service/` — reads and totals (`read.go`), sweeping and the gas rule (`sweep.go`),
  the app API and the webhook (`http.go`), the loops (`service.go`).
- `internal/tron/` — TRON addresses (Base58Check) and USDT-TRC20 balances at the solidified
  block over a node's HTTP API. Read-only.
- `internal/service/tron.go` — TRON reads: credit-only, the smaller of two nodes' balances.
- `internal/alchemy/` — Alchemy's webhook API and delivery signatures.
- `internal/secret/` — Secret Manager over REST with the machine's service account.
- `deploy/` — the release image, the machine's env, and `deploy.sh`.

## Commands

```sh
go build ./...
go vet ./...
go test -race ./...
```

The tests reach no network. To read live chains, see the README.

## Local rules

- **Never print, log or write a secret.** The mnemonic, a private key, an API key, and any URL
  that carries one stay in memory and out of every error. `chain.Client` errors name only the
  scheme and host; keep it that way. Clearing memory is best effort (see `hd.Deriver`); call
  `Close` when a Deriver is done.
- **The seed never changes.** Every issued address derives from it, so the command refuses a
  seed whose index 0 is not `DEPOSIT_ADDRESS0`. Never weaken that check or make it optional.
- **Index = user id, below 2^31.** Indexes are non-hardened; a user id at or above 2^31 is an
  error, never wrapped or hashed.
- **Tokens by contract, never by symbol.** A new token is a row in `internal/chain/networks.go`
  with its contract and decimals checked on-chain and against its issuer's list.
- **A failed read is an error, never a zero.** A `balanceOf` that reverts or returns anything but
  one word fails the whole read. Balances are read by block hash with `requireCanonical`, so a
  reorg fails the read rather than mixing two chains.
- **Two providers before credit.** `chain.Reader` believes its node, so `service` asks the
  network's public node again, at the same block hash, for every balance, nonce and receipt
  before a total moves or a sweep settles. Never record a total from one provider.
- **A total never falls.** `received = balance at B + sweeps mined by B`, where the nonce at `B`
  decides which sweeps are mined. Record a sweep before broadcasting it, and fetch the block
  before reading the records.
- **Sweeps go to `chain.Treasury` only**, a committed constant. Gas top-ups are the shortfall
  of `estimate × 1.3 × gas price` against the address's own balance, never more.
- **TRON is credit-only.** Its total is its balance, which is right only while nothing moves
  coins off a TRON address. Adding a TRON sweep means recording sweeps and counting them into
  `received` first, as on the EVM networks.
- **Amounts are `*big.Int` in base units.** An 18-decimal coin passes `int64` at about 9 dollars.
- **Derivation changes need vectors.** A change under `internal/hd/` keeps the BIP-32 and BIP-39
  published vectors, the Hardhat addresses and `testdata/cast.tsv` passing. Never edit the
  fixture to make a test pass.

## Deployment

The service runs on the VM `iskra-deposit` (europe-north1-a), the only machine that can read the
seed, as the container `iskra-deposit` with its state in `/var/lib/iskra-deposit`.
`deploy/deploy.sh` releases the committed, pushed `HEAD`; only the project owner can run it.
