# Token Radar — pre-token protocols ranked by implied value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rex-x317/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rex-x317/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun `token-radar-01` bounty. It reads the sealed
DefiLlama snapshot, ranks every rankable pre-token protocol by an implied launch value,
and shows a reader how to farm each one. The dashboard is static and renders with no
network: all data is baked into `data.js` at build time.

## How to run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` (Node 22, standard library only) writes `out/board.json`,
`out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`.
Open `out/dashboard/index.html` in a browser. The program is deterministic:
the same snapshot in gives the same bytes out, every run.

## The model (radar-2)

```
implied = round( tvl_usd x 0.30
               x (1 + clamp(change_7d, -50, 150) / 100 x 0.60)
               x (0.5 + min(age_days, 1095) / 1095 x 0.5) )
```

- **TVL** is the protocol's size; the launch value is modelled as 30% of it.
- **Seven-day growth** rewards momentum (clamped to −50%…+150%, weight 0.6) and
  punishes contraction; a missing value counts as 0%.
- **Age** is the days since the protocol was first listed — how long it has run
  with no token. Maturity rises from 0.5 (new) to 1.0 (3 years or older); a missing
  `listed_at` counts as 365 days, and the row says so.
- The same function scores every protocol. No name is special-cased, no row is
  hand-picked. The dashboard states the formula and its sandbox lets the reader
  change the base multiple and growth weight and watch the board re-sort.

The board ranks **243 rows**: all 40 watchlist protocols (TVL ≥ $50M, no token on
record) plus all 203 pre-token protocols below the floor that the watchlist rule
keeps (not a wrapped, staked or bridged product of a protocol whose token already
trades). Live-token protocols are set aside in their own view with their market
caps, never mixed into the ranking.

## Honesty notes

- "No token" means the snapshot **records** no token — never proof the protocol
  has none. A protocol on the list may still have a token its DefiLlama record
  does not carry.
- Implied value is the entry's own model, not a price and not a prediction that
  a token will be issued, or when.
- Farm plans are **generic guidance** derived from each protocol's category,
  chains, TVL and age (a supply step for lenders, a liquidity step for DEXes,
  and so on, each with a capital size, a gas cost and a hold time). No plan
  claims the protocol runs a points program, will airdrop, or will issue a token.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes the board, data and dossier.
- `lib/model.ts` — the model, the farm plans, the snapshot parser, the gate checks.
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the static page.
- `screenshots/` — `1-board.png` (the board), `2-detail.png` (a protocol's detail
  view), `3-filtered.png` (a filtered view).
