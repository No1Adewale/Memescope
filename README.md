# MemeScope

**Solana Memecoin Market Intelligence, Non-Custodial Portfolio Analytics & Jupiter Swap Execution**

> Built for the **Superteam x CoinGecko Long Tail Hackathon** — **Analytics, Data & Media** track.

MemeScope is a full-stack Solana market intelligence and portfolio analytics platform powered by the **CoinGecko Analyst API**, **Solana JSON-RPC**, **Phantom Wallet**, and **Jupiter Swap API v2**. It brings verified memecoin market telemetry, on-chain SPL portfolio valuation, and explicit non-custodial swap execution together in a single dark analytical interface.

---

## Table of Contents

- [The Problem MemeScope Solves](#the-problem-memescope-solves)
- [Who It Is Designed For](#who-it-is-designed-for)
- [Screenshots](#screenshots)
- [Main Features](#main-features)
- [How MemeScope Uses the CoinGecko Analyst API](#how-memescope-uses-the-coingecko-analyst-api)
- [Solana & Jupiter Integrations](#solana--jupiter-integrations)
- [Hackathon Development (December 1–15)](#hackathon-development-december-115)
- [Environment Variables](#environment-variables)
- [Running Locally](#running-locally)
- [Technology Stack](#technology-stack)
- [Attribution & Disclaimers](#attribution--disclaimers)

---

## The Problem MemeScope Solves

Solana memecoin traders and analysts routinely have to jump between fragmented charts, unverified token explorers, wallet extensions, and swap routers while trying to answer basic questions:

1. **Fragmented Market Context**: Tracking Solana memecoins alongside macro benchmarks (`SOL`, `BTC`, `ETH`), 24h search velocity, and liquidity turnover usually requires multiple disconnected tabs.
2. **Unverified Wallet Valuations**: Standard wallet views often guess token names or invent stale prices for illiquid/unverified SPL mints.
3. **Opaque Metric Jargon**: Newer market participants struggle to interpret FDV vs. market cap, volume-to-market-cap liquidity ratios, and drawdown from all-time highs.
4. **Disconnected Research-to-Execution Flow**: Moving from token analytics to an executable Solana swap route normally forces users out of their research workflow.

MemeScope unifies these workflows: all CoinGecko pricing and Solana RPC lookups are proxied securely on the server, unverified/unpriced SPL holdings are strictly separated and labeled **`Price unavailable`**, and swaps require explicit two-step Phantom approval.

---

## Who It Is Designed For

- **Solana Memecoin Traders**: Monitor top Solana memecoins by market cap, 24h/7d momentum, volume-to-cap liquidity ratios, and execute non-custodial Jupiter V2 swaps.
- **On-Chain Portfolio Trackers**: Connect a Phantom wallet to inspect native SOL, SPL, and Token-2022 balances with CoinGecko-verified USD pricing and allocation charts.
- **Crypto Analysts & Researchers**: Compare up to 3 tokens on a normalized percentage-change curve, inspect historical price action across `24H`, `7D`, `30D`, and `90D` windows, and search any global CoinGecko asset.
- **Newer Ecosystem Participants**: Learn valuation fundamentals in the **Market Insights** tab with an interactive market-cap comparison calculator.

---

## Screenshots

> Replace these placeholder paths with captured images before final hackathon submission (for example under `docs/screenshots/`).

| View | Screenshot Placeholder |
| --- | --- |
| **Market Overview & Live Chart** | `![MemeScope Market Overview](./docs/screenshots/01-market-overview.png)` |
| **Solana Portfolio Intelligence** | `![MemeScope Solana Portfolio Intelligence](./docs/screenshots/02-portfolio-intelligence.png)` |
| **Token Explorer & Deep-Dive Analytics** | `![MemeScope Token Explorer & Detail](./docs/screenshots/03-token-explorer-detail.png)` |
| **MemeScope Swap (Jupiter V2 + Phantom)** | `![MemeScope Swap Confirmation Flow](./docs/screenshots/04-jupiter-swap-modal.png)` |

---

## Main Features

- **Market Overview (`Overview`)**: Global market cap, 24h volume, BTC dominance, tracked Solana memecoin capitalization, SOL benchmark card, interactive `PriceChart` (`24H` / `7D` / `30D` / `90D`), Trending on CoinGecko, 24h Top Gainers & Biggest Pullbacks, and Top 10 Solana Memecoins table with 7d sparklines.
- **Token Explorer (`Explorer`)**: Client-side filtering by category (`All`, `Solana Memecoins`, `Major Benchmarks`), sortable columns (market cap, 24h %, volume, price), and debounced live CoinGecko search (`/api/market/search`) for tokens beyond the overview table.
- **Trending & Movers (`Trending & Movers`)**: Top trending CoinGecko assets by 24h search velocity, 24h performance spread bar chart, and leading gainers/pullbacks.
- **Token Deep-Dive Analytics**: Historical `PriceChart`, FDV/market-cap/liquidity metrics, ATH drawdown, sanitized project links, Solana contract address copy, and 7d sparkline metrics.
- **Personal Watchlist (`Watchlist`) & Comparison (`Compare`)**: Persistent `localStorage` watchlist and 3-token normalized performance comparison (`% change from period start`) with side-by-side fundamental metrics.
- **Beginner Market Insights (`Market Insights`)**: Live market breadth digest, highest liquidity turnover spotlight, valuation concept cards, and an interactive market-cap "what-if" price multiplier calculator.
- **Solana Portfolio Intelligence (`Wallet Holdings`)**: Read-only Phantom wallet balance, SPL & Token-2022 token accounts, Recharts allocation donut chart, and separated **Priced Holdings** vs. **Unpriced Holdings** tables.
- **MemeScope Swap (`MemeScope Swap`)**: Token selector, real-time Jupiter Swap API v2 quotes, route leg breakdown, price impact warnings, and a two-step **Confirm Swap → Approve with Phantom** transaction flow.

---

## How MemeScope Uses the CoinGecko Analyst API

All CoinGecko requests are executed exclusively from `server.ts` against the Pro/Analyst base URL:

- **Base URL**: `https://pro-api.coingecko.com/api/v3`
- **Authentication**: `x-cg-pro-api-key` HTTP header read from `process.env.COINGECKO_API_KEY` (never exposed to browser bundles, responses, or error logs).

### Endpoint Usage Matrix

| Feature Area | MemeScope Route | CoinGecko Analyst API Endpoint | Caching / Behavior |
| --- | --- | --- | --- |
| **Live Market Overview** | `GET /api/market/overview`, `POST /api/market/refresh` | `/coins/markets` (`category=solana-meme-coins`, top 40 with `sparkline=true&price_change_percentage=24h,7d`), `/coins/markets` (`ids=solana,bitcoin,ethereum`), `/search/trending`, `/global` | `120s` overview cache, `250ms` inter-request pacing, `12s` manual refresh cooldown, and partial-failure warnings surfaced via `sampleNotice`. |
| **Trending Tokens** | `GET /api/market/overview` | `/search/trending` | Extracts top trending assets (`id`, `name`, `symbol`, `thumb`, `market_cap_rank`, `price_usd`, `price_change_24h`). |
| **Token Search** | `GET /api/market/search?q=` | `/search?query=...` | `120s` per-query cache returning up to 15 matched CoinGecko assets. |
| **Market Charts** | `GET /api/coins/:id/chart?days=` | `/coins/{id}/market_chart?vs_currency=usd&days={1\|7\|30\|90}` | `120s` cache powering `PriceChart` and normalized curves in `CompareView`. |
| **Token Deep-Dive** | `GET /api/coins/:id` | `/coins/{id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true` | `120s` cache with validated `http(s)` homepage links and Solana contract addresses. |
| **Portfolio Mint Registry** | `GET /api/solana/holdings/:address` | `/coins/list?include_platform=true` | `6h` cached map from verified Solana mint addresses (`platforms.solana`) to CoinGecko IDs. |
| **Portfolio USD Pricing** | `GET /api/solana/holdings/:address` | `/simple/price?ids=...&vs_currencies=usd&include_24hr_change=true` | `90s` chunked price lookup (max 75 IDs/request). Tokens without verified CoinGecko pricing display **`Price unavailable`**. |
| **Connectivity & Health Diagnostics** | `GET /api/coingecko/ping`, `GET /api/coingecko/diagnostics` | 9 total checks: `/ping` plus 8 live market-data endpoints | Returns per-endpoint HTTP status, latency, item counts, and sanitized error payloads without leaking `COINGECKO_API_KEY`. |

If CoinGecko is unreachable during an emergency outage and no live cache exists, `server.ts` falls back to clearly labeled sample data (`source: "sample"`) and displays a provenance banner in the UI—never mixing sample prices into live portfolio valuations.

---

## Solana & Jupiter Integrations

### 1. Phantom Wallet Connection (`src/hooks/usePhantomWallet.ts`)
- Detects `window.phantom?.solana` (and legacy `window.solana` when `isPhantom` is true) without ever requesting or storing private keys or seed phrases.
- Handles `connect`, `disconnect`, `accountChanged` (automatically refreshing SOL balance and SPL holdings when the active wallet switches), and friendly rejection/missing-wallet notices.

### 2. Native SOL Balance & SPL / Token-2022 Holdings (`server.ts`)
- `GET /api/solana/balance/:address` queries `getBalance` via `SOLANA_RPC_URL` (or default public Solana mainnet RPC fallbacks) after validating the base58 address.
- `GET /api/solana/holdings/:address` queries `getTokenAccountsByOwner` (`jsonParsed`) for both `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (SPL Token) and `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` (Token-2022).
- Hides zero-balance accounts by default (with an interactive show/hide toggle) and handles RPC `429` rate limits gracefully with retry UI.

### 3. Solana Portfolio Intelligence (`src/components/WalletHoldingsSection.tsx`)
- Cross-references every non-zero SPL mint against CoinGecko's verified `platforms.solana` registry (`/coins/list?include_platform=true`) and prices verified tokens via `/simple/price` (displaying on-chain Token-2022 `tokenMetadata` names/symbols when available, without inventing USD prices).
- Computes estimated USD holdings, total estimated wallet value, 24h change, and a Recharts **Portfolio Allocation** chart across priced assets.
- Strictly separates **Priced Holdings** from **Unpriced Holdings**; tokens without CoinGecko verification or USD quotes are excluded from the USD total and labeled **`Price unavailable`**.

### 4. Jupiter Swap V2 Integration & Transaction Execution (`SwapView.tsx`, `SwapConfirmationModal.tsx`)
- Powered exclusively by **`https://api.jup.ag/swap/v2`** and **`https://api.jup.ag/tokens/v2`** with server-side `JUPITER_API_KEY` (`x-api-key`) authentication:
  - `GET /api/swap/tokens`: Verified Solana swap token list merged with CoinGecko IDs and Jupiter audit metadata (mint/freeze authority, top holders percentage).
  - `GET /api/swap/quote`: Calls `/swap/v2/order` **without** a `taker` parameter (default `ExactIn`) so Jupiter returns a quote-only preview—estimated output, exchange rate, price impact, route legs, and estimated signature/priority/rent fees—without preparing any transaction.
  - `POST /api/swap/order`: Fetches an unsigned base64 versioned swap transaction from `/swap/v2/order` with the connected `taker` only after clicking **Approve with Phantom**.
  - **Explicit Signing & Submission**: Deserializes via `@solana/web3.js` `VersionedTransaction`, prompts Phantom's local `signTransaction` popup, submits the signed transaction via `POST /api/swap/execute`, polls `GET /api/swap/status/:signature`, and displays a direct `https://explorer.solana.com/tx/<signature>` confirmation link.

---

## Hackathon Development (December 1–15)

MemeScope was built and hardened iteratively during the **December 1–15 Superteam x CoinGecko Long Tail Hackathon** window across the following functional milestones:

1. **Core Market Intelligence Dashboard**: Built the Express + React/Vite analytics dashboard featuring Solana memecoin markets, macro benchmarks, Trending & Movers, Token Detail analytics, Watchlist, 3-token normalized comparison, and beginner Market Insights backed by CoinGecko data.
2. **Phantom Wallet & SPL Token Holdings**: Added non-custodial Phantom wallet detection/connection, automatic account-change syncing, native SOL balance display, and SPL / Token-2022 token account discovery with RPC rate-limit handling.
3. **Solana Portfolio Intelligence**: Integrated CoinGecko mint verification and USD pricing to compute asset values, total wallet portfolio value, 24h changes, and interactive allocation charts while isolating unpriced tokens.
4. **MemeScope Swap (Jupiter Swap API v2)**: Implemented real-time Jupiter Swap V2 quote previews, route visualization, slippage/balance checks, and the explicit **Confirm Swap → Approve with Phantom** signing and transaction status flow.
5. **Security Cleanup & CoinGecko Analyst API Verification**: Consolidated Jupiter calls exclusively onto `https://api.jup.ag/swap/v2`, added `sanitizeServerError()` and URL scheme validation, migrated CoinGecko calls to the **CoinGecko Analyst API** (`https://pro-api.coingecko.com/api/v3` + `x-cg-pro-api-key`), added `/api/coingecko/ping` and `/api/coingecko/diagnostics` endpoints, and refined non-blocking UI refresh error, partial-warning, and mobile provenance indicators.

*(Note: The AI Studio workspace container does not retain a `.git` commit history, so exact per-commit timestamps within the December 1–15 window are not itemized here.)*

---

## Environment Variables

All secrets are read strictly server-side in `server.ts` via `process.env` and are never exposed in client-side `VITE_*` variables or API error payloads. See [`.env.example`](./.env.example) for the complete template.

| Variable | Required | Purpose |
| --- | --- | --- |
| `COINGECKO_API_KEY` | **Yes** (for live Analyst API) | CoinGecko Pro / Analyst API key sent server-side via `x-cg-pro-api-key` to `https://pro-api.coingecko.com/api/v3`. |
| `JUPITER_API_KEY` | **Recommended / Portal key** | Jupiter Portal API key sent server-side via `x-api-key` to `https://api.jup.ag`. |
| `SOLANA_RPC_URL` | Optional | Custom Solana Mainnet JSON-RPC endpoint URL (falls back to public Solana mainnet RPC if empty). |
| `PORT` | Optional | Express server listening port (defaults to `3000`). |
| `GEMINI_API_KEY` | Optional (AI Studio runtime) | Runtime secret placeholder managed by Google AI Studio if Gemini features are configured. |
| `APP_URL` | Optional (AI Studio runtime) | Hosted service URL injected by AI Studio / Cloud Run. |

---

## Running Locally

### Prerequisites
- **Node.js** **v22.18+** (tested on `v22.23.5`, required for `npm run start` executing `node server.ts` natively; on Node.js v20, use `npx tsx server.ts`) and **npm** (or **Bun**)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
```bash
cp .env.example .env
```
Edit `.env` and replace placeholder strings with your `COINGECKO_API_KEY` (and `JUPITER_API_KEY` / `SOLANA_RPC_URL` as needed, or leave optional values blank `""`). Never commit `.env` to version control (`.gitignore` excludes `.env*` while keeping `.env.example` tracked).

### 3. Start Development Server (Express API + Vite SPA)
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Verify CoinGecko Analyst API Connectivity
With the server running, verify authentication and all 9 CoinGecko endpoints:
```bash
curl http://localhost:3000/api/coingecko/ping
curl http://localhost:3000/api/coingecko/diagnostics
```

### 5. Typecheck & Production Build
```bash
npm run lint
npm run build
NODE_ENV=production npm run start
```

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Recharts
- **Backend**: Node.js, Express (`server.ts`), `tsx`, `dotenv`
- **Market Data**: [CoinGecko Analyst API v3](https://www.coingecko.com/en/api) (`https://pro-api.coingecko.com/api/v3`)
- **Solana & DeFi**: `@solana/web3.js`, Phantom Wallet Provider (`window.phantom.solana`), Solana JSON-RPC, [Jupiter Swap API v2](https://developers.jup.ag/docs/swap) (`https://api.jup.ag/swap/v2`)

---

## Attribution & Disclaimers

- **Market Data Attribution**: **Data by [CoinGecko API](https://www.coingecko.com/)**. Live market prices, market caps, trending rankings, token metadata, and historical charts are retrieved from CoinGecko.
- **Swap Routing**: Powered by **Jupiter Swap API v2**. Swaps require explicit Phantom wallet signature approval by the user and settle on-chain on Solana Mainnet.
- **Informational Use Only**: MemeScope is an analytics and portfolio visualization tool. Nothing in this application constitutes financial, investment, or trading advice.
