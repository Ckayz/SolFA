# SolFA

Kalshi-only FIFA World Cup prediction-market app. Derived from `predictefy`, focused on a single
product: FIFA World Cup markets sourced from **Kalshi**, with a **dflow** (Solana) deposit model.

## Architecture

- **Next.js 16** (App Router, `[locale]` i18n via next-intl), React 19, MUI 7, Tailwind 4.
- **Data**: reuses the existing predictefy **NestJS backend** via the `/api/*` proxy (`BACKEND_URL`).
  No direct DB access from this app.
- **FIFA fixtures** come from Kalshi series (`KXWCGAME-*` anchor + `KXWC*` companions), mapped to the
  `WorldCupFixtureCluster` shape in `src/lib/markets/kalshiWorldCup.ts`. The cross-venue compare engine
  from predictefy is intentionally stripped.
- **Auth**: Privy (shared app with predictefy). **Deposit**: Glide + dflow on Solana (shared Glide project).

## Routes

- `/` → World Cup fixtures grid (`WorldCupView`)
- `/world-cup/[slug]` → fixture detail + trade panel (`WorldCupDetailView`), `slug = KXWCGAME-<suffix>`
- `/api/world-cup/fixtures` and `/api/world-cup/fixtures/[slug]` → Kalshi-backed fixture data

## Setup

```bash
cp .env.example .env.local   # fill BACKEND_URL, Privy, Glide, Solana RPC
pnpm install
pnpm dev                     # http://localhost:3035
```

Point `BACKEND_URL` at a running predictefy backend (default `http://localhost:3135/api`).

## Status / TODO

Search for `TODO(solfa)` for data-shape assumptions to verify against the live backend (draw-market
presence, standings/outrights/player-prop availability on Kalshi, companion line encoding, live-quote
stream venue, dflow mint listing).
