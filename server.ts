import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  SAMPLE_BENCHMARKS,
  SAMPLE_SOLANA_MEMES,
  buildSampleChartPoints,
  getSampleOverview,
} from './src/data/sampleMarketData.ts';
import type {
  ChartPoint,
  GlobalMarketSummary,
  MarketOverviewResponse,
  MarketToken,
  SearchResultToken,
  TokenChartResponse,
  TokenDetailResponse,
  TrendingCoin,
} from './src/types/market.ts';
import type {
  PortfolioAllocationItem,
  SolanaHoldingsResponse,
  SplTokenHolding,
} from './src/types/phantom.ts';
import type {
  JupiterSwapOrderResponse,
  JupiterSwapQuoteResponse,
  SolanaSwapToken,
  SwapExecuteResponse,
  SwapRouteLeg,
  SwapTokensResponse,
  SwapTxStatusResponse,
} from './src/types/swap.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const COINGECKO_BASE = 'https://pro-api.coingecko.com/api/v3';
const JUPITER_API_BASE = 'https://api.jup.ag';
const JUPITER_SWAP_V2_BASE = 'https://api.jup.ag/swap/v2';
const PORT = Number(process.env.PORT) || 3000;
const LAMPORTS_PER_SOL = 1_000_000_000;
const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SOLANA_SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{64,96}$/;
const COINGECKO_ID_RE = /^[a-z0-9][a-z0-9.+_-]{0,120}$/;
const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const SPL_TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

function sanitizeServerError(rawMessage: string): string {
  let clean = String(rawMessage || 'External service request failed.');

  // Redact any configured server environment secrets if they ever appear in an exception string
  const sensitiveValues = [
    process.env.JUPITER_API_KEY?.trim(),
    process.env.COINGECKO_API_KEY?.trim(),
    process.env.GEMINI_API_KEY?.trim(),
    process.env.SOLANA_RPC_URL?.trim(),
  ].filter((v): v is string => Boolean(v && v.length >= 6));

  for (const secret of sensitiveValues) {
    clean = clean.split(secret).join('[redacted]');
  }

  // Strip full HTTP(S) URLs with paths/query params or embedded credentials
  clean = clean.replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted-url]');
  clean = clean.replace(
    /((?:api[-_]?key|x-api-key|x-cg-[a-z0-9-]+-api-key|token|key|secret)=)[^\s&"']+/gi,
    '$1[redacted]'
  );

  return clean.length > 260 ? `${clean.slice(0, 260)}...` : clean;
}

function safeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

interface VerifiedMintMeta {
  coingeckoId: string;
  name: string;
  symbol: string;
}

const overviewCache: { entry: CacheEntry<MarketOverviewResponse> | null } = { entry: null };
const detailCache = new Map<string, CacheEntry<TokenDetailResponse>>();
const chartCache = new Map<string, CacheEntry<TokenChartResponse>>();
const searchCache = new Map<string, CacheEntry<SearchResultToken[]>>();
const holdingsCache = new Map<string, CacheEntry<SolanaHoldingsResponse>>();
const simplePriceCache = new Map<
  string,
  CacheEntry<{ usd: number | null; usd_24h_change: number | null }>
>();
const solanaMintRegistry: {
  map: Map<string, VerifiedMintMeta>;
  expiresAt: number;
  inFlight: Promise<Map<string, VerifiedMintMeta>> | null;
} = {
  map: new Map(),
  expiresAt: 0,
  inFlight: null,
};

const swapTopTokensCache: { entry: CacheEntry<SolanaSwapToken[]> | null } = { entry: null };
const swapTokenMetaCache = new Map<string, CacheEntry<SolanaSwapToken>>();
const swapSearchCache = new Map<string, CacheEntry<SolanaSwapToken[]>>();

const WSOL_MINT = 'So11111111111111111111111111111111111111112';

const CORE_SWAP_TOKENS: SolanaSwapToken[] = [
  {
    mint: WSOL_MINT,
    symbol: 'SOL',
    name: 'Solana',
    decimals: 9,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'native'],
    coingeckoId: 'solana',
  },
  {
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'strict'],
    coingeckoId: 'usd-coin',
  },
  {
    mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    symbol: 'USDT',
    name: 'Tether USD',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'strict'],
    coingeckoId: 'tether',
  },
  {
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    symbol: 'BONK',
    name: 'Bonk',
    decimals: 5,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'meme'],
    coingeckoId: 'bonk',
  },
  {
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    symbol: '$WIF',
    name: 'dogwifhat',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'meme'],
    coingeckoId: 'dogwifcoin',
  },
  {
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    symbol: 'JUP',
    name: 'Jupiter',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'strict'],
    coingeckoId: 'jupiter-exchange-solana',
  },
  {
    mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
    symbol: 'POPCAT',
    name: 'Popcat',
    decimals: 9,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'meme'],
    coingeckoId: 'popcat',
  },
  {
    mint: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
    symbol: 'PENGU',
    name: 'Pudgy Penguins',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'meme'],
    coingeckoId: 'pudgy-penguins',
  },
  {
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    symbol: 'RAY',
    name: 'Raydium',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'strict'],
    coingeckoId: 'raydium',
  },
  {
    mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    symbol: 'JTO',
    name: 'Jito',
    decimals: 9,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'strict'],
    coingeckoId: 'jito-governance-token',
  },
  {
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    symbol: 'PYTH',
    name: 'Pyth Network',
    decimals: 6,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'strict'],
    coingeckoId: 'pyth-network',
  },
  {
    mint: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
    symbol: 'MEW',
    name: 'cat in a dogs world',
    decimals: 5,
    isVerified: true,
    verificationSource: 'jupiter',
    tags: ['verified', 'meme'],
    coingeckoId: 'cat-in-a-dogs-world',
  },
];

let lastManualRefresh = 0;

class CoinGeckoApiError extends Error {
  statusCode: number;
  errorCode: number | null;

  constructor(message: string, statusCode = 502, errorCode: number | null = null) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

function parseCoinGeckoErrorPayload(
  rawBodyText: string,
  httpStatus: number
): { message: string; errorCode: number | null } {
  let parsed: unknown = null;
  try {
    parsed = rawBodyText ? JSON.parse(rawBodyText) : null;
  } catch {
    parsed = null;
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as {
      error?: unknown;
      message?: unknown;
      status?: { error_code?: unknown; error_message?: unknown };
    };
    const errorCode =
      typeof obj.status?.error_code === 'number' ? obj.status.error_code : null;
    const rawMsg =
      (typeof obj.status?.error_message === 'string' && obj.status.error_message) ||
      (typeof obj.error === 'string' && obj.error) ||
      (typeof obj.message === 'string' && obj.message) ||
      `CoinGecko Pro API HTTP ${httpStatus}`;
    return {
      message: sanitizeServerError(rawMsg),
      errorCode,
    };
  }

  return {
    message: `CoinGecko Pro API HTTP ${httpStatus}`,
    errorCode: null,
  };
}

async function fetchCoinGeckoJson<T>(endpoint: string, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'MemeScope-Analytics/1.0',
    };
    const apiKey = process.env.COINGECKO_API_KEY?.trim();
    if (apiKey) {
      headers['x-cg-pro-api-key'] = apiKey;
    }
    const response = await fetch(`${COINGECKO_BASE}${endpoint}`, {
      headers,
      signal: controller.signal,
    });
    const bodyText = await response.text();
    if (!response.ok) {
      const parsedErr = parseCoinGeckoErrorPayload(bodyText, response.status);
      const pathOnly = endpoint.split('?')[0];
      console.error(
        `[CoinGecko] ${pathOnly} HTTP ${response.status}: ${parsedErr.message}`
      );
      throw new CoinGeckoApiError(
        `CoinGecko HTTP ${response.status}: ${parsedErr.message}`,
        response.status,
        parsedErr.errorCode
      );
    }
    return (bodyText ? JSON.parse(bodyText) : {}) as T;
  } catch (err) {
    if (err instanceof CoinGeckoApiError) {
      throw err;
    }
    const msg = err instanceof Error ? sanitizeServerError(err.message) : 'CoinGecko unavailable';
    console.error(`[CoinGecko] ${endpoint.split('?')[0]} error: ${msg}`);
    throw new CoinGeckoApiError(msg, 502, null);
  } finally {
    clearTimeout(timer);
  }
}

async function testCoinGeckoPing(): Promise<{
  ok: boolean;
  httpStatus: number;
  endpoint: string;
  hasApiKeyConfigured: boolean;
  geckoSays: string | null;
  error: string | null;
  errorCode: number | null;
  checkedAt: string;
}> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const checkedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'MemeScope-Analytics/1.0',
    };
    if (apiKey) {
      headers['x-cg-pro-api-key'] = apiKey;
    }
    const response = await fetch(`${COINGECKO_BASE}/ping`, {
      headers,
      signal: controller.signal,
    });
    const bodyText = await response.text();

    if (!response.ok) {
      const parsedErr = parseCoinGeckoErrorPayload(bodyText, response.status);
      console.error(
        `[CoinGecko] /ping HTTP ${response.status}: ${parsedErr.message}`
      );
      return {
        ok: false,
        httpStatus: response.status,
        endpoint: `${COINGECKO_BASE}/ping`,
        hasApiKeyConfigured: Boolean(apiKey),
        geckoSays: null,
        error: parsedErr.message,
        errorCode: parsedErr.errorCode,
        checkedAt,
      };
    }

    let geckoSays: string | null = null;
    try {
      const parsed = JSON.parse(bodyText) as { gecko_says?: unknown };
      if (typeof parsed.gecko_says === 'string') {
        geckoSays = parsed.gecko_says;
      }
    } catch {
      geckoSays = null;
    }

    return {
      ok: response.status === 200,
      httpStatus: response.status,
      endpoint: `${COINGECKO_BASE}/ping`,
      hasApiKeyConfigured: Boolean(apiKey),
      geckoSays,
      error: null,
      errorCode: null,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 502,
      endpoint: `${COINGECKO_BASE}/ping`,
      hasApiKeyConfigured: Boolean(apiKey),
      geckoSays: null,
      error: err instanceof Error ? sanitizeServerError(err.message) : 'CoinGecko ping failed',
      errorCode: null,
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

interface CoinGeckoEndpointCheck {
  name: string;
  endpoint: string;
  ok: boolean;
  httpStatus: number;
  durationMs: number;
  itemCount: number | null;
  error: string | null;
  errorCode: number | null;
}

async function runCoinGeckoDiagnostics(): Promise<{
  ok: boolean;
  baseUrl: string;
  hasApiKeyConfigured: boolean;
  checkedAt: string;
  checks: CoinGeckoEndpointCheck[];
}> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const checkedAt = new Date().toISOString();

  const targets: Array<{
    name: string;
    endpoint: string;
    timeoutMs?: number;
    countItems: (data: unknown) => number | null;
  }> = [
    {
      name: 'ping',
      endpoint: '/ping',
      countItems: () => null,
    },
    {
      name: 'markets_solana_memes',
      endpoint:
        '/coins/markets?vs_currency=usd&category=solana-meme-coins&order=market_cap_desc&per_page=40&page=1&sparkline=true&price_change_percentage=24h,7d',
      countItems: (d) => (Array.isArray(d) ? d.length : null),
    },
    {
      name: 'markets_benchmarks',
      endpoint:
        '/coins/markets?vs_currency=usd&ids=solana,bitcoin,ethereum&order=market_cap_desc&per_page=10&page=1&sparkline=true&price_change_percentage=24h,7d',
      countItems: (d) => (Array.isArray(d) ? d.length : null),
    },
    {
      name: 'search_trending',
      endpoint: '/search/trending',
      countItems: (d) => {
        const obj = d as { coins?: unknown[] } | null;
        return Array.isArray(obj?.coins) ? obj.coins.length : null;
      },
    },
    {
      name: 'global',
      endpoint: '/global',
      countItems: (d) => ((d as { data?: unknown } | null)?.data ? 1 : 0),
    },
    {
      name: 'simple_price',
      endpoint: '/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true',
      countItems: (d) =>
        d && typeof d === 'object' ? Object.keys(d as Record<string, unknown>).length : null,
    },
    {
      name: 'search',
      endpoint: '/search?query=bonk',
      countItems: (d) => {
        const obj = d as { coins?: unknown[] } | null;
        return Array.isArray(obj?.coins) ? obj.coins.length : null;
      },
    },
    {
      name: 'coin_detail_solana',
      endpoint:
        '/coins/solana?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true',
      countItems: (d) => ((d as { id?: unknown } | null)?.id ? 1 : 0),
    },
    {
      name: 'market_chart_solana_7d',
      endpoint: '/coins/solana/market_chart?vs_currency=usd&days=7',
      countItems: (d) => {
        const obj = d as { prices?: unknown[] } | null;
        return Array.isArray(obj?.prices) ? obj.prices.length : null;
      },
    },
  ];

  const checks: CoinGeckoEndpointCheck[] = [];
  for (const target of targets) {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), target.timeoutMs ?? 9000);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'MemeScope-Analytics/1.0',
      };
      if (apiKey) {
        headers['x-cg-pro-api-key'] = apiKey;
      }
      const response = await fetch(`${COINGECKO_BASE}${target.endpoint}`, {
        headers,
        signal: controller.signal,
      });
      const bodyText = await response.text();
      if (!response.ok) {
        const parsedErr = parseCoinGeckoErrorPayload(bodyText, response.status);
        checks.push({
          name: target.name,
          endpoint: target.endpoint.split('?')[0],
          ok: false,
          httpStatus: response.status,
          durationMs: Date.now() - started,
          itemCount: null,
          error: parsedErr.message,
          errorCode: parsedErr.errorCode,
        });
      } else {
        const parsed = bodyText ? (JSON.parse(bodyText) as unknown) : {};
        checks.push({
          name: target.name,
          endpoint: target.endpoint.split('?')[0],
          ok: true,
          httpStatus: response.status,
          durationMs: Date.now() - started,
          itemCount: target.countItems(parsed),
          error: null,
          errorCode: null,
        });
      }
    } catch (err) {
      checks.push({
        name: target.name,
        endpoint: target.endpoint.split('?')[0],
        ok: false,
        httpStatus: 502,
        durationMs: Date.now() - started,
        itemCount: null,
        error:
          err instanceof Error
            ? sanitizeServerError(err.message)
            : 'CoinGecko diagnostic request failed',
        errorCode: null,
      });
    } finally {
      clearTimeout(timer);
    }
    await sleep(120);
  }

  return {
    ok: checks.every((c) => c.ok),
    baseUrl: COINGECKO_BASE,
    hasApiKeyConfigured: Boolean(apiKey),
    checkedAt,
    checks,
  };
}

function mapRawCoin(raw: Record<string, unknown>, category: 'solana-meme' | 'major'): MarketToken {
  const sparkRaw = raw.sparkline_in_7d as { price?: number[] } | undefined;
  return {
    id: String(raw.id ?? ''),
    symbol: String(raw.symbol ?? ''),
    name: String(raw.name ?? ''),
    image: String(raw.image ?? ''),
    current_price: Number(raw.current_price ?? 0),
    market_cap: Number(raw.market_cap ?? 0),
    market_cap_rank: raw.market_cap_rank != null ? Number(raw.market_cap_rank) : null,
    fully_diluted_valuation:
      raw.fully_diluted_valuation != null ? Number(raw.fully_diluted_valuation) : null,
    total_volume: Number(raw.total_volume ?? 0),
    high_24h: raw.high_24h != null ? Number(raw.high_24h) : null,
    low_24h: raw.low_24h != null ? Number(raw.low_24h) : null,
    price_change_24h: raw.price_change_24h != null ? Number(raw.price_change_24h) : null,
    price_change_percentage_24h:
      raw.price_change_percentage_24h != null ? Number(raw.price_change_percentage_24h) : null,
    price_change_percentage_7d_in_currency:
      raw.price_change_percentage_7d_in_currency != null
        ? Number(raw.price_change_percentage_7d_in_currency)
        : null,
    circulating_supply: raw.circulating_supply != null ? Number(raw.circulating_supply) : null,
    total_supply: raw.total_supply != null ? Number(raw.total_supply) : null,
    max_supply: raw.max_supply != null ? Number(raw.max_supply) : null,
    ath: raw.ath != null ? Number(raw.ath) : null,
    ath_change_percentage:
      raw.ath_change_percentage != null ? Number(raw.ath_change_percentage) : null,
    ath_date: raw.ath_date != null ? String(raw.ath_date) : null,
    last_updated: String(raw.last_updated ?? new Date().toISOString()),
    sparkline_in_7d:
      sparkRaw && Array.isArray(sparkRaw.price) ? { price: sparkRaw.price } : undefined,
    category,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadMarketOverview(forceRefresh = false): Promise<MarketOverviewResponse> {
  const now = Date.now();
  if (!forceRefresh && overviewCache.entry && overviewCache.entry.expiresAt > now) {
    return overviewCache.entry.data;
  }

  try {
    const partialFailures: string[] = [];

    const memesRaw = await fetchCoinGeckoJson<Record<string, unknown>[]>(
      '/coins/markets?vs_currency=usd&category=solana-meme-coins&order=market_cap_desc&per_page=40&page=1&sparkline=true&price_change_percentage=24h,7d'
    );
    await sleep(250);

    const benchmarksRaw = await fetchCoinGeckoJson<Record<string, unknown>[]>(
      '/coins/markets?vs_currency=usd&ids=solana,bitcoin,ethereum&order=market_cap_desc&per_page=10&page=1&sparkline=true&price_change_percentage=24h,7d'
    ).catch((err: unknown) => {
      const msg = err instanceof Error ? sanitizeServerError(err.message) : 'unavailable';
      partialFailures.push(`benchmarks (${msg})`);
      return [] as Record<string, unknown>[];
    });
    await sleep(250);

    const trendingRaw = await fetchCoinGeckoJson<{
      coins?: Array<{ item?: Record<string, unknown> }>;
    }>('/search/trending').catch((err: unknown) => {
      const msg = err instanceof Error ? sanitizeServerError(err.message) : 'unavailable';
      partialFailures.push(`trending (${msg})`);
      return { coins: [] };
    });
    await sleep(250);

    const globalRaw = await fetchCoinGeckoJson<{ data?: Record<string, unknown> }>('/global').catch(
      (err: unknown) => {
        const msg = err instanceof Error ? sanitizeServerError(err.message) : 'unavailable';
        partialFailures.push(`global (${msg})`);
        return { data: undefined };
      }
    );

    const solanaMemes = memesRaw.map((c) => mapRawCoin(c, 'solana-meme'));
    const benchmarks = benchmarksRaw.map((c) => mapRawCoin(c, 'major'));

    const trendingCoins = (trendingRaw.coins ?? [])
      .slice(0, 10)
      .map((entry) => {
        const item = (entry.item ?? {}) as Record<string, unknown>;
        const itemData = (item.data ?? {}) as Record<string, unknown>;
        const pctObj = (itemData.price_change_percentage_24h ?? {}) as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          symbol: String(item.symbol ?? ''),
          name: String(item.name ?? ''),
          thumb: String(item.small ?? item.thumb ?? ''),
          market_cap_rank: item.market_cap_rank != null ? Number(item.market_cap_rank) : null,
          price_usd: itemData.price != null ? Number(itemData.price) : null,
          price_change_24h: pctObj.usd != null ? Number(pctObj.usd) : null,
          market_cap_str: itemData.market_cap ? String(itemData.market_cap) : undefined,
          volume_str: itemData.total_volume ? String(itemData.total_volume) : undefined,
        };
      })
      .filter((c) => c.id.length > 0);

    const trending: TrendingCoin[] =
      trendingCoins.length > 0
        ? trendingCoins
        : solanaMemes.slice(0, 6).map((m) => ({
            id: m.id,
            symbol: m.symbol.toUpperCase(),
            name: m.name,
            thumb: m.image,
            market_cap_rank: m.market_cap_rank,
            price_usd: m.current_price,
            price_change_24h: m.price_change_percentage_24h,
          }));

    const gData = (globalRaw.data ?? {}) as Record<string, unknown>;
    const totalMcapMap = (gData.total_market_cap ?? {}) as Record<string, unknown>;
    const totalVolMap = (gData.total_volume ?? {}) as Record<string, unknown>;
    const mcapPctMap = (gData.market_cap_percentage ?? {}) as Record<string, unknown>;

    const globalSummary: GlobalMarketSummary = globalRaw.data
      ? {
          total_market_cap_usd: Number(totalMcapMap.usd ?? 0),
          total_volume_24h_usd: Number(totalVolMap.usd ?? 0),
          btc_dominance: Number(mcapPctMap.btc ?? 0),
          market_cap_change_percentage_24h: Number(
            gData.market_cap_change_percentage_24h_usd ?? 0
          ),
          active_cryptocurrencies: Number(gData.active_cryptocurrencies ?? 0),
        }
      : {
          total_market_cap_usd: benchmarks.reduce((a, b) => a + b.market_cap, 0),
          total_volume_24h_usd: benchmarks.reduce((a, b) => a + b.total_volume, 0),
          btc_dominance: 0,
          market_cap_change_percentage_24h:
            benchmarks[1]?.price_change_percentage_24h ?? 0,
          active_cryptocurrencies: solanaMemes.length + benchmarks.length,
        };

    const payload: MarketOverviewResponse = {
      source: 'live',
      provider: 'CoinGecko API v3',
      fetchedAt: new Date().toISOString(),
      ...(partialFailures.length > 0
        ? {
            sampleNotice: `Partial CoinGecko data unavailable: ${partialFailures.join(', ')}.`,
          }
        : {}),
      solanaMemes,
      benchmarks,
      trending,
      global: globalSummary,
    };

    if (partialFailures.length === 0) {
      overviewCache.entry = {
        data: payload,
        expiresAt: now + 120_000,
      };
    }
    return payload;
  } catch (err) {
    if (overviewCache.entry && overviewCache.entry.data.source === 'live') {
      return overviewCache.entry.data;
    }
    const message = err instanceof Error ? sanitizeServerError(err.message) : 'Network error';
    console.error(`[CoinGecko] overview fallback to sample snapshot: ${message}`);
    return getSampleOverview(
      `CoinGecko live feed could not be reached (${message}). Showing clearly labeled sample market data.`
    );
  }
}

function findSampleToken(id: string): MarketToken | undefined {
  return [...SAMPLE_SOLANA_MEMES, ...SAMPLE_BENCHMARKS].find(
    (t) => t.id.toLowerCase() === id.toLowerCase()
  );
}

function findCachedToken(id: string): MarketToken | undefined {
  const cached = overviewCache.entry?.data;
  if (!cached) return undefined;
  return [...cached.solanaMemes, ...cached.benchmarks].find(
    (t) => t.id.toLowerCase() === id.toLowerCase()
  );
}

class SolanaRpcError extends Error {
  statusCode: number;
  isRateLimited: boolean;

  constructor(message: string, statusCode = 502, isRateLimited = false) {
    super(message);
    this.statusCode = statusCode;
    this.isRateLimited = isRateLimited;
  }
}

function getSolanaRpcEndpoints(includePublicNodeFallback: boolean): string[] {
  const configuredRpc = process.env.SOLANA_RPC_URL?.trim();
  const candidates = [configuredRpc, 'https://api.mainnet-beta.solana.com'];
  if (includePublicNodeFallback) {
    candidates.push('https://solana-rpc.publicnode.com');
  }
  return Array.from(new Set(candidates.filter((url): url is string => Boolean(url))));
}

async function callSolanaRpc<T>(
  method: string,
  params: unknown[],
  endpoints: string[]
): Promise<T> {
  let lastError = 'Solana RPC did not respond.';
  let sawRateLimit = false;

  for (const rpcUrl of endpoints) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(rpcUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method,
            params,
          }),
          signal: controller.signal,
        });

        if (response.status === 429) {
          sawRateLimit = true;
          lastError = 'Solana RPC rate limit reached (HTTP 429)';
          if (attempt === 0) {
            await sleep(550);
            continue;
          }
          break;
        }

        if (!response.ok) {
          lastError = `Solana RPC HTTP ${response.status}`;
          break;
        }

        const json = (await response.json()) as {
          result?: T;
          error?: { code?: number; message?: string };
        };

        if (json.error) {
          const msg = json.error.message || 'Solana RPC error';
          if (
            json.error.code === 429 ||
            json.error.code === -32005 ||
            /rate limit|too many requests/i.test(msg)
          ) {
            sawRateLimit = true;
            lastError = msg;
            if (attempt === 0) {
              await sleep(550);
              continue;
            }
            break;
          }
          lastError = msg;
          break;
        }

        if (json.result === undefined) {
          lastError = 'Empty result from Solana RPC';
          break;
        }

        return json.result;
      } catch (err) {
        lastError = err instanceof Error ? sanitizeServerError(err.message) : 'Network error';
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  throw new SolanaRpcError(sanitizeServerError(lastError), sawRateLimit ? 429 : 502, sawRateLimit);
}

async function fetchSolanaBalance(address: string): Promise<{
  address: string;
  lamports: number;
  solBalance: number;
  slot: number | null;
  fetchedAt: string;
}> {
  const result = await callSolanaRpc<{ value?: number; context?: { slot?: number } }>(
    'getBalance',
    [address, { commitment: 'confirmed' }],
    getSolanaRpcEndpoints(true)
  );

  const lamports = result?.value;
  if (typeof lamports !== 'number' || Number.isNaN(lamports)) {
    throw new SolanaRpcError('Invalid balance payload from Solana RPC', 502, false);
  }

  return {
    address,
    lamports,
    solBalance: lamports / LAMPORTS_PER_SOL,
    slot: typeof result?.context?.slot === 'number' ? result.context.slot : null,
    fetchedAt: new Date().toISOString(),
  };
}

async function getVerifiedSolanaMintMap(): Promise<Map<string, VerifiedMintMeta>> {
  const now = Date.now();
  if (solanaMintRegistry.map.size > 0 && solanaMintRegistry.expiresAt > now) {
    return solanaMintRegistry.map;
  }
  if (solanaMintRegistry.inFlight) {
    return solanaMintRegistry.inFlight;
  }

  solanaMintRegistry.inFlight = (async () => {
    try {
      const list = await fetchCoinGeckoJson<
        Array<{
          id?: string;
          symbol?: string;
          name?: string;
          platforms?: Record<string, string>;
        }>
      >('/coins/list?include_platform=true', 15_000);

      const nextMap = new Map<string, VerifiedMintMeta>();
      for (const coin of list) {
        const mint = coin.platforms?.solana?.trim();
        if (mint && coin.id && coin.name && coin.symbol) {
          nextMap.set(mint, {
            coingeckoId: coin.id,
            name: coin.name,
            symbol: coin.symbol.toUpperCase(),
          });
        }
      }
      if (nextMap.size > 0) {
        solanaMintRegistry.map = nextMap;
        solanaMintRegistry.expiresAt = Date.now() + 6 * 60 * 60 * 1000;
      }
      return solanaMintRegistry.map;
    } catch {
      return solanaMintRegistry.map;
    } finally {
      solanaMintRegistry.inFlight = null;
    }
  })();

  return solanaMintRegistry.inFlight;
}

interface RawTokenAccountItem {
  pubkey?: string;
  account?: {
    data?: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: {
            amount?: string;
            decimals?: number;
            uiAmount?: number | null;
            uiAmountString?: string;
          };
          extensions?: Array<{
            extension?: string;
            state?: {
              name?: string;
              symbol?: string;
            };
          }>;
        };
      };
    };
  };
}

async function fetchCoinGeckoSimplePrices(
  coingeckoIds: string[]
): Promise<{
  prices: Map<string, { usd: number | null; usd_24h_change: number | null }>;
  priceSource: 'live-coingecko' | 'unavailable';
  priceNotice?: string;
}> {
  const uniqueIds = Array.from(
    new Set(
      coingeckoIds
        .map((id) => id.trim().toLowerCase())
        .filter((id) => COINGECKO_ID_RE.test(id))
    )
  );
  const result = new Map<string, { usd: number | null; usd_24h_change: number | null }>();
  if (uniqueIds.length === 0) {
    return { prices: result, priceSource: 'unavailable' };
  }

  const now = Date.now();
  const missingIds: string[] = [];

  for (const id of uniqueIds) {
    const cached = simplePriceCache.get(id);
    if (cached && cached.expiresAt > now) {
      result.set(id, cached.data);
    } else {
      missingIds.push(id);
    }
  }

  if (missingIds.length === 0) {
    return { prices: result, priceSource: 'live-coingecko' };
  }

  let fetchedLive = result.size > 0;
  let notice: string | undefined;

  // Query in chunks of 75 ids to stay well within URL length limits
  for (let i = 0; i < missingIds.length; i += 75) {
    const chunk = missingIds.slice(i, i + 75);
    try {
      const raw = await fetchCoinGeckoJson<
        Record<string, { usd?: number | null; usd_24h_change?: number | null }>
      >(
        `/simple/price?ids=${encodeURIComponent(chunk.join(','))}&vs_currencies=usd&include_24hr_change=true`
      );
      fetchedLive = true;
      for (const id of chunk) {
        const entry = raw[id];
        const usd = typeof entry?.usd === 'number' && Number.isFinite(entry.usd) ? entry.usd : null;
        const change =
          typeof entry?.usd_24h_change === 'number' && Number.isFinite(entry.usd_24h_change)
            ? entry.usd_24h_change
            : null;
        const normalized = { usd, usd_24h_change: change };
        result.set(id, normalized);
        simplePriceCache.set(id, { data: normalized, expiresAt: Date.now() + 90_000 });
      }
      if (i + 75 < missingIds.length) {
        await sleep(200);
      }
    } catch (err) {
      // Fall back to live overview cache ONLY if live (never sample prices)
      const liveOverview =
        overviewCache.entry?.data.source === 'live' ? overviewCache.entry.data : null;
      if (liveOverview) {
        const livePool = [...liveOverview.solanaMemes, ...liveOverview.benchmarks];
        for (const id of chunk) {
          const match = livePool.find((t) => t.id === id);
          if (match && Number.isFinite(match.current_price) && match.current_price > 0) {
            fetchedLive = true;
            result.set(id, {
              usd: match.current_price,
              usd_24h_change: match.price_change_percentage_24h ?? null,
            });
          }
        }
      }
      const msg = err instanceof Error ? err.message : 'CoinGecko price lookup unavailable';
      notice = `CoinGecko pricing partially unavailable (${msg}). Unpriced tokens are marked "Price unavailable".`;
    }
  }

  return {
    prices: result,
    priceSource: fetchedLive ? 'live-coingecko' : 'unavailable',
    priceNotice: notice,
  };
}

function parseTokenAccounts(
  items: RawTokenAccountItem[],
  program: 'spl-token' | 'spl-token-2022',
  verifiedMap: Map<string, VerifiedMintMeta>
): SplTokenHolding[] {
  const holdings: SplTokenHolding[] = [];

  for (const item of items) {
    const info = item.account?.data?.parsed?.info;
    const mint = info?.mint?.trim();
    const tokenAmount = info?.tokenAmount;
    if (!mint || !tokenAmount) continue;

    const rawAmount = String(tokenAmount.amount ?? '0');
    const decimals = Number(tokenAmount.decimals ?? 0);
    const uiAmountString =
      tokenAmount.uiAmountString != null
        ? String(tokenAmount.uiAmountString)
        : String(tokenAmount.uiAmount ?? 0);
    const uiAmount =
      typeof tokenAmount.uiAmount === 'number'
        ? tokenAmount.uiAmount
        : Number(uiAmountString) || 0;
    const isZero = rawAmount === '0' || uiAmount === 0;

    const cgMeta = verifiedMap.get(mint);
    const onChainExt = info?.extensions?.find(
      (ext) => ext.extension === 'tokenMetadata' && (ext.state?.name || ext.state?.symbol)
    );

    const verifiedMetadata = cgMeta
      ? {
          source: 'coingecko' as const,
          coingeckoId: cgMeta.coingeckoId,
          name: cgMeta.name,
          symbol: cgMeta.symbol,
        }
      : onChainExt?.state
        ? {
            source: 'onchain' as const,
            name: onChainExt.state.name?.trim() || undefined,
            symbol: onChainExt.state.symbol?.trim() || undefined,
          }
        : undefined;

    holdings.push({
      tokenAccount: String(item.pubkey ?? mint),
      mint,
      rawAmount,
      uiAmountString,
      uiAmount,
      decimals,
      program,
      isZero,
      verifiedMetadata,
      priceUsd: null,
      priceChange24h: null,
      valueUsd: null,
    });
  }

  return holdings;
}

async function fetchSolanaHoldings(
  address: string,
  forceRefresh = false
): Promise<SolanaHoldingsResponse> {
  const now = Date.now();
  const cached = holdingsCache.get(address);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  const endpoints = getSolanaRpcEndpoints(false);
  const warnings: string[] = [];

  const balanceData = await fetchSolanaBalance(address);
  await sleep(120);

  const splResult = await callSolanaRpc<{ value?: RawTokenAccountItem[] }>(
    'getTokenAccountsByOwner',
    [
      address,
      { programId: SPL_TOKEN_PROGRAM_ID },
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    ],
    endpoints
  );

  await sleep(120);

  let token2022Items: RawTokenAccountItem[] = [];
  try {
    const t22Result = await callSolanaRpc<{ value?: RawTokenAccountItem[] }>(
      'getTokenAccountsByOwner',
      [
        address,
        { programId: SPL_TOKEN_2022_PROGRAM_ID },
        { encoding: 'jsonParsed', commitment: 'confirmed' },
      ],
      endpoints
    );
    token2022Items = t22Result.value ?? [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unavailable';
    warnings.push(`Token-2022 accounts could not be queried (${msg}).`);
  }

  const rawSplItems = splResult.value ?? [];
  const hasAnyAccounts = rawSplItems.length > 0 || token2022Items.length > 0;
  const verifiedMap = hasAnyAccounts
    ? await getVerifiedSolanaMintMap()
    : new Map<string, VerifiedMintMeta>();

  const combined = [
    ...parseTokenAccounts(rawSplItems, 'spl-token', verifiedMap),
    ...parseTokenAccounts(token2022Items, 'spl-token-2022', verifiedMap),
  ];

  // Fetch CoinGecko verified USD prices for SOL + all non-zero CoinGecko-verified SPL tokens
  const idsToPrice = ['solana'];
  for (const item of combined) {
    if (!item.isZero && item.verifiedMetadata?.source === 'coingecko' && item.verifiedMetadata.coingeckoId) {
      idsToPrice.push(item.verifiedMetadata.coingeckoId);
    }
  }

  const { prices: cgPrices, priceSource, priceNotice } = await fetchCoinGeckoSimplePrices(idsToPrice);

  const solPriceEntry = cgPrices.get('solana');
  const solPriceUsd = solPriceEntry?.usd ?? null;
  const solPriceChange24h = solPriceEntry?.usd_24h_change ?? null;
  const solValueUsd =
    solPriceUsd !== null ? balanceData.solBalance * solPriceUsd : null;

  for (const item of combined) {
    const cgId =
      item.verifiedMetadata?.source === 'coingecko'
        ? item.verifiedMetadata.coingeckoId
        : undefined;
    if (cgId) {
      const pEntry = cgPrices.get(cgId);
      if (pEntry && pEntry.usd !== null) {
        item.priceUsd = pEntry.usd;
        item.priceChange24h = pEntry.usd_24h_change;
        item.valueUsd = item.uiAmount * pEntry.usd;
      }
    }
  }

  // Sort: non-zero first -> priced valueUsd desc -> verified metadata -> uiAmount desc
  combined.sort((a, b) => {
    if (a.isZero !== b.isZero) return a.isZero ? 1 : -1;
    const aHasVal = a.valueUsd !== null ? 1 : 0;
    const bHasVal = b.valueUsd !== null ? 1 : 0;
    if (aHasVal !== bHasVal) return bHasVal - aHasVal;
    if (a.valueUsd !== null && b.valueUsd !== null && a.valueUsd !== b.valueUsd) {
      return b.valueUsd - a.valueUsd;
    }
    const aVerified = a.verifiedMetadata ? 1 : 0;
    const bVerified = b.verifiedMetadata ? 1 : 0;
    if (aVerified !== bVerified) return bVerified - aVerified;
    return b.uiAmount - a.uiAmount;
  });

  const nonZeroHoldings = combined.filter((h) => !h.isZero);
  const pricedSplHoldings = nonZeroHoldings.filter((h) => h.valueUsd !== null);
  const unpricedSplHoldings = nonZeroHoldings.filter((h) => h.valueUsd === null);

  const hasAnyPricedValue = solValueUsd !== null || pricedSplHoldings.length > 0;
  const totalPortfolioValueUsd = hasAnyPricedValue
    ? (solValueUsd ?? 0) + pricedSplHoldings.reduce((acc, h) => acc + (h.valueUsd ?? 0), 0)
    : null;

  const pricedAssetsCount =
    (solValueUsd !== null ? 1 : 0) + pricedSplHoldings.length;
  const unpricedAssetsCount =
    (solValueUsd === null ? 1 : 0) + unpricedSplHoldings.length;

  // Build portfolio allocation across all priced assets with valueUsd > 0
  const rawAllocations: Array<Omit<PortfolioAllocationItem, 'percentage'>> = [];
  if (solValueUsd !== null && solPriceUsd !== null && solValueUsd > 0) {
    rawAllocations.push({
      id: 'solana',
      name: 'Solana',
      symbol: 'SOL',
      mint: null,
      coingeckoId: 'solana',
      valueUsd: solValueUsd,
      priceUsd: solPriceUsd,
      priceChange24h: solPriceChange24h,
      quantityDisplay: `${balanceData.solBalance.toFixed(4)} SOL`,
    });
  }
  for (const h of pricedSplHoldings) {
    if (h.valueUsd !== null && h.priceUsd !== null && h.valueUsd > 0) {
      rawAllocations.push({
        id: h.tokenAccount,
        name: h.verifiedMetadata?.name ?? h.mint,
        symbol: h.verifiedMetadata?.symbol ?? 'SPL',
        mint: h.mint,
        coingeckoId: h.verifiedMetadata?.coingeckoId ?? null,
        valueUsd: h.valueUsd,
        priceUsd: h.priceUsd,
        priceChange24h: h.priceChange24h,
        quantityDisplay: h.uiAmountString,
      });
    }
  }

  rawAllocations.sort((a, b) => b.valueUsd - a.valueUsd);
  const allocTotal = rawAllocations.reduce((acc, item) => acc + item.valueUsd, 0);
  const allocation: PortfolioAllocationItem[] =
    allocTotal > 0
      ? rawAllocations.map((item) => ({
          ...item,
          percentage: (item.valueUsd / allocTotal) * 100,
        }))
      : [];

  const payload: SolanaHoldingsResponse = {
    address,
    lamports: balanceData.lamports,
    solBalance: balanceData.solBalance,
    solPriceUsd,
    solPriceChange24h,
    solValueUsd,
    totalPortfolioValueUsd,
    pricedAssetsCount,
    unpricedAssetsCount,
    priceSource,
    priceNotice,
    allocation,
    slot: balanceData.slot,
    holdings: combined,
    totalAccounts: combined.length,
    nonZeroCount: nonZeroHoldings.length,
    fetchedAt: new Date().toISOString(),
    warning: warnings.length > 0 ? warnings.join(' ') : undefined,
  };

  holdingsCache.set(address, { data: payload, expiresAt: now + 15_000 });
  return payload;
}

class JupiterApiError extends Error {
  statusCode: number;
  rawError?: string;

  constructor(message: string, statusCode = 502, rawError?: string) {
    super(message);
    this.statusCode = statusCode;
    this.rawError = rawError;
  }
}

function buildJupiterUrl(pathAndQuery: string): string {
  if (pathAndQuery.startsWith('/swap/v2')) {
    return `${JUPITER_SWAP_V2_BASE}${pathAndQuery.slice('/swap/v2'.length)}`;
  }
  return `${JUPITER_API_BASE}${pathAndQuery}`;
}

async function fetchJupiterJson<T>(pathAndQuery: string): Promise<T> {
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'MemeScope-Swap/1.0',
    };
    if (apiKey) {
      headers['x-api-key'] = apiKey;
    }

    const response = await fetch(buildJupiterUrl(pathAndQuery), {
      headers,
      signal: controller.signal,
    });

    const bodyText = await response.text();
    let parsed: unknown = null;
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errObj = parsed as { error?: string; message?: string; errorMessage?: string } | null;
      const msg =
        errObj?.error || errObj?.errorMessage || errObj?.message || `Jupiter HTTP ${response.status}`;
      throw new JupiterApiError(sanitizeServerError(msg), response.status);
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof JupiterApiError) {
      throw err;
    }
    const rawMsg = err instanceof Error ? err.message : 'Network error contacting Jupiter';
    throw new JupiterApiError(sanitizeServerError(rawMsg), 502);
  } finally {
    clearTimeout(timer);
  }
}

function mapJupiterV2Token(
  raw: Record<string, unknown>,
  cgMap: Map<string, VerifiedMintMeta>
): SolanaSwapToken | null {
  const mint = String(raw.id ?? '').trim();
  if (!SOLANA_ADDRESS_RE.test(mint)) return null;

  const core = CORE_SWAP_TOKENS.find((c) => c.mint === mint);
  const cgMeta = cgMap.get(mint);
  const tags = Array.isArray(raw.tags) ? raw.tags.map((t) => String(t)) : [];
  const hasVerifiedFlag =
    Boolean(raw.isVerified) ||
    tags.includes('verified') ||
    tags.includes('strict') ||
    Boolean(core);

  const auditRaw = (raw.audit ?? null) as Record<string, unknown> | null;
  const audit = auditRaw
    ? {
        mintAuthorityDisabled:
          typeof auditRaw.mintAuthorityDisabled === 'boolean'
            ? auditRaw.mintAuthorityDisabled
            : null,
        freezeAuthorityDisabled:
          typeof auditRaw.freezeAuthorityDisabled === 'boolean'
            ? auditRaw.freezeAuthorityDisabled
            : null,
        topHoldersPercentage:
          typeof auditRaw.topHoldersPercentage === 'number' &&
          Number.isFinite(auditRaw.topHoldersPercentage)
            ? auditRaw.topHoldersPercentage
            : null,
      }
    : undefined;

  const symbolRaw = String(raw.symbol ?? '').trim();
  const nameRaw = String(raw.name ?? '').trim();

  const token: SolanaSwapToken = {
    mint,
    symbol: mint === WSOL_MINT ? 'SOL' : symbolRaw || core?.symbol || cgMeta?.symbol || 'SPL',
    name: mint === WSOL_MINT ? 'Solana' : nameRaw || core?.name || cgMeta?.name || 'Solana Token',
    decimals:
      typeof raw.decimals === 'number' && Number.isFinite(raw.decimals)
        ? raw.decimals
        : core?.decimals ?? 6,
    icon: typeof raw.icon === 'string' && raw.icon.startsWith('http') ? raw.icon : null,
    isVerified: hasVerifiedFlag || Boolean(cgMeta),
    verificationSource: hasVerifiedFlag ? 'jupiter' : cgMeta ? 'coingecko' : 'unverified',
    tags: tags.length > 0 ? tags : core?.tags ?? [],
    tokenProgram: typeof raw.tokenProgram === 'string' ? raw.tokenProgram : undefined,
    usdPrice:
      typeof raw.usdPrice === 'number' && Number.isFinite(raw.usdPrice) ? raw.usdPrice : null,
    liquidity:
      typeof raw.liquidity === 'number' && Number.isFinite(raw.liquidity) ? raw.liquidity : null,
    coingeckoId: core?.coingeckoId ?? cgMeta?.coingeckoId ?? null,
    audit,
  };

  swapTokenMetaCache.set(mint, { data: token, expiresAt: Date.now() + 5 * 60 * 1000 });
  return token;
}

async function resolveSwapTokensBatch(mints: string[]): Promise<Map<string, SolanaSwapToken>> {
  const result = new Map<string, SolanaSwapToken>();
  const now = Date.now();
  const missing: string[] = [];

  for (const rawMint of mints) {
    const mint = rawMint.trim();
    if (!SOLANA_ADDRESS_RE.test(mint)) continue;
    const cached = swapTokenMetaCache.get(mint);
    if (cached && cached.expiresAt > now) {
      result.set(mint, cached.data);
    } else {
      missing.push(mint);
    }
  }

  if (missing.length === 0) return result;

  const cgMap = await getVerifiedSolanaMintMap().catch(() => new Map<string, VerifiedMintMeta>());

  // Jupiter Tokens V2 search supports up to 100 comma-separated mints
  for (let i = 0; i < missing.length; i += 80) {
    const chunk = missing.slice(i, i + 80);
    try {
      const items = await fetchJupiterJson<Array<Record<string, unknown>>>(
        `/tokens/v2/search?query=${encodeURIComponent(chunk.join(','))}`
      );
      if (Array.isArray(items)) {
        for (const raw of items) {
          const mapped = mapJupiterV2Token(raw, cgMap);
          if (mapped) {
            result.set(mapped.mint, mapped);
          }
        }
      }
    } catch {
      // Fallback below handles unresolved mints cleanly
    }
  }

  // Fallback for any mints not returned by Jupiter search
  for (const mint of missing) {
    if (result.has(mint)) continue;
    const core = CORE_SWAP_TOKENS.find((c) => c.mint === mint);
    if (core) {
      result.set(mint, core);
      swapTokenMetaCache.set(mint, { data: core, expiresAt: Date.now() + 5 * 60 * 1000 });
      continue;
    }

    const cgMeta = cgMap.get(mint);
    // Try on-chain Solana RPC getAccountInfo (jsonParsed) for exact decimals and authority audit
    let decimals = 6;
    let mintAuthorityDisabled: boolean | null = null;
    let freezeAuthorityDisabled: boolean | null = null;
    let tokenProgram: string | undefined;
    let foundOnChain = false;

    try {
      const accInfo = await callSolanaRpc<{
        value?: {
          owner?: string;
          data?: {
            parsed?: {
              type?: string;
              info?: {
                decimals?: number;
                mintAuthority?: string | null;
                freezeAuthority?: string | null;
              };
            };
          };
        } | null;
      }>(
        'getAccountInfo',
        [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }],
        getSolanaRpcEndpoints(true)
      );

      const parsed = accInfo?.value?.data?.parsed;
      if (parsed?.type === 'mint' && parsed.info) {
        foundOnChain = true;
        if (typeof parsed.info.decimals === 'number') {
          decimals = parsed.info.decimals;
        }
        mintAuthorityDisabled = parsed.info.mintAuthority === null;
        freezeAuthorityDisabled = parsed.info.freezeAuthority === null;
        tokenProgram = accInfo.value?.owner;
      }
    } catch {
      // ignore RPC failure
    }

    if (foundOnChain || cgMeta) {
      const fallbackToken: SolanaSwapToken = {
        mint,
        symbol: cgMeta?.symbol ?? 'UNVERIFIED',
        name: cgMeta?.name ?? `Unverified Mint (${mint.slice(0, 4)}...${mint.slice(-4)})`,
        decimals,
        icon: null,
        isVerified: Boolean(cgMeta),
        verificationSource: cgMeta ? 'coingecko' : foundOnChain ? 'onchain' : 'unverified',
        tags: cgMeta ? ['coingecko-verified'] : ['unverified'],
        tokenProgram,
        coingeckoId: cgMeta?.coingeckoId ?? null,
        audit: foundOnChain
          ? {
              mintAuthorityDisabled,
              freezeAuthorityDisabled,
              topHoldersPercentage: null,
            }
          : undefined,
      };
      result.set(mint, fallbackToken);
      swapTokenMetaCache.set(mint, { data: fallbackToken, expiresAt: Date.now() + 5 * 60 * 1000 });
    }
  }

  return result;
}

async function getSwapDirectoryTokens(extraMints: string[] = []): Promise<SwapTokensResponse> {
  const now = Date.now();
  let topTokens: SolanaSwapToken[] = [];
  let source: 'jupiter-v2' | 'core-verified' = 'core-verified';
  let notice: string | undefined;

  if (swapTopTokensCache.entry && swapTopTokensCache.entry.expiresAt > now) {
    topTokens = swapTopTokensCache.entry.data;
    source = 'jupiter-v2';
  } else {
    const cgMap = await getVerifiedSolanaMintMap().catch(() => new Map<string, VerifiedMintMeta>());
    try {
      const [coreLive, topOrganic] = await Promise.all([
        fetchJupiterJson<Array<Record<string, unknown>>>(
          `/tokens/v2/search?query=${encodeURIComponent(CORE_SWAP_TOKENS.map((c) => c.mint).join(','))}`
        ),
        fetchJupiterJson<Array<Record<string, unknown>>>(
          '/tokens/v2/toporganicscore/24h?limit=30'
        ).catch(() => []),
      ]);

      const mergedMap = new Map<string, SolanaSwapToken>();
      for (const core of CORE_SWAP_TOKENS) {
        mergedMap.set(core.mint, core);
      }
      for (const raw of [...(Array.isArray(coreLive) ? coreLive : []), ...(Array.isArray(topOrganic) ? topOrganic : [])]) {
        const mapped = mapJupiterV2Token(raw, cgMap);
        if (mapped && mapped.isVerified) {
          mergedMap.set(mapped.mint, mapped);
        }
      }
      topTokens = Array.from(mergedMap.values());
      swapTopTokensCache.entry = { data: topTokens, expiresAt: now + 3 * 60 * 1000 };
      source = 'jupiter-v2';
    } catch {
      topTokens = [...CORE_SWAP_TOKENS];
      source = 'core-verified';
      notice = 'Showing canonical Solana verified tokens (Jupiter token search temporarily unavailable).';
    }
  }

  const byMint = new Map<string, SolanaSwapToken>();
  for (const t of topTokens) {
    byMint.set(t.mint, t);
  }

  if (extraMints.length > 0) {
    const extraResolved = await resolveSwapTokensBatch(extraMints.slice(0, 40));
    for (const [mint, token] of extraResolved.entries()) {
      if (!byMint.has(mint)) {
        byMint.set(mint, token);
      }
    }
  }

  return {
    tokens: Array.from(byMint.values()),
    source,
    fetchedAt: new Date().toISOString(),
    notice,
  };
}

async function fetchJupiterSwapQuote(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps: number;
  swapMode: 'ExactIn' | 'ExactOut';
}): Promise<JupiterSwapQuoteResponse> {
  const { inputMint, outputMint, amount, slippageBps, swapMode } = params;

  const qs = new URLSearchParams({
    inputMint,
    outputMint,
    amount,
    slippageBps: String(slippageBps),
    swapMode,
  });

  // Intentionally omit `taker` so Jupiter Swap API V2 returns a quote-only response (`transaction: null`).
  let raw: Record<string, unknown>;
  try {
    raw = await fetchJupiterJson<Record<string, unknown>>(`/swap/v2/order?${qs.toString()}`);
  } catch (err) {
    if (err instanceof JupiterApiError && (err.statusCode === 400 || err.statusCode === 404)) {
      const tokenMetaMap = await resolveSwapTokensBatch([inputMint, outputMint]);
      return {
        mode: 'quote-only',
        status: 'unavailable',
        unavailableReason:
          err.message || 'No Jupiter swap route is currently available for this pair or amount.',
        inputMint,
        outputMint,
        inAmount: amount,
        outAmount: '0',
        otherAmountThreshold: '0',
        swapMode,
        slippageBps,
        priceImpactPct: null,
        inUsdValue: null,
        outUsdValue: null,
        swapUsdValue: null,
        feeBps: null,
        feeMint: null,
        feeMintSymbol: null,
        signatureFeeLamports: 0,
        prioritizationFeeLamports: 0,
        rentFeeLamports: 0,
        gasless: false,
        router: null,
        swapType: null,
        guaranteedPrice: false,
        routePlan: [],
        fetchedAt: new Date().toISOString(),
        inputTokenMeta: tokenMetaMap.get(inputMint) ?? null,
        outputTokenMeta: tokenMetaMap.get(outputMint) ?? null,
      };
    }
    throw err;
  }

  const rawRoutePlan = Array.isArray(raw.routePlan)
    ? (raw.routePlan as Array<Record<string, unknown>>)
    : [];
  const outAmount = String(raw.outAmount ?? '0');

  if (raw.errorCode || raw.errorMessage || outAmount === '0' || rawRoutePlan.length === 0) {
    const tokenMetaMap = await resolveSwapTokensBatch([inputMint, outputMint]);
    return {
      mode: 'quote-only',
      status: 'unavailable',
      unavailableReason:
        String(raw.errorMessage || raw.error || '') ||
        'Jupiter found no executable liquidity route for this pair and amount.',
      inputMint,
      outputMint,
      inAmount: String(raw.inAmount ?? amount),
      outAmount: '0',
      otherAmountThreshold: '0',
      swapMode,
      slippageBps,
      priceImpactPct: null,
      inUsdValue: null,
      outUsdValue: null,
      swapUsdValue: null,
      feeBps: null,
      feeMint: null,
      feeMintSymbol: null,
      signatureFeeLamports: 0,
      prioritizationFeeLamports: 0,
      rentFeeLamports: 0,
      gasless: Boolean(raw.gasless),
      router: raw.router ? String(raw.router) : null,
      swapType: raw.swapType ? String(raw.swapType) : null,
      guaranteedPrice: Boolean(raw.guaranteedPrice),
      routePlan: [],
      fetchedAt: new Date().toISOString(),
      inputTokenMeta: tokenMetaMap.get(inputMint) ?? null,
      outputTokenMeta: tokenMetaMap.get(outputMint) ?? null,
    };
  }

  // Collect all mints in the quote & route hops to resolve genuine symbols
  const mintsToResolve = new Set<string>([inputMint, outputMint]);
  const feeMint = raw.feeMint ? String(raw.feeMint) : null;
  if (feeMint && SOLANA_ADDRESS_RE.test(feeMint)) {
    mintsToResolve.add(feeMint);
  }
  for (const leg of rawRoutePlan) {
    const info = (leg.swapInfo ?? {}) as Record<string, unknown>;
    if (typeof info.inputMint === 'string') mintsToResolve.add(info.inputMint);
    if (typeof info.outputMint === 'string') mintsToResolve.add(info.outputMint);
  }

  const tokenMetaMap = await resolveSwapTokensBatch(Array.from(mintsToResolve));
  const resolveSymbol = (mintAddr: string): string => {
    const meta = tokenMetaMap.get(mintAddr);
    if (meta?.symbol && meta.symbol !== 'UNVERIFIED') return meta.symbol;
    return `${mintAddr.slice(0, 4)}...${mintAddr.slice(-4)}`;
  };

  const routePlan: SwapRouteLeg[] = rawRoutePlan.map((leg) => {
    const info = (leg.swapInfo ?? {}) as Record<string, unknown>;
    const legInMint = String(info.inputMint ?? inputMint);
    const legOutMint = String(info.outputMint ?? outputMint);
    return {
      percent: typeof leg.percent === 'number' ? leg.percent : 100,
      bps: typeof leg.bps === 'number' ? leg.bps : 10000,
      usdValue:
        typeof leg.usdValue === 'number' && Number.isFinite(leg.usdValue) ? leg.usdValue : null,
      ammKey: String(info.ammKey ?? ''),
      label: String(info.label ?? 'DEX Pool'),
      inputMint: legInMint,
      inputSymbol: resolveSymbol(legInMint),
      outputMint: legOutMint,
      outputSymbol: resolveSymbol(legOutMint),
      inAmount: String(info.inAmount ?? '0'),
      outAmount: String(info.outAmount ?? '0'),
    };
  });

  // In Jupiter Swap V2 /order: `priceImpact` is percentage (e.g. -0.21) whereas `priceImpactPct` is a string decimal ratio (e.g. "-0.0021")
  let parsedImpactPct: number | null = null;
  if (typeof raw.priceImpact === 'number' && Number.isFinite(raw.priceImpact)) {
    parsedImpactPct = raw.priceImpact;
  } else if (raw.priceImpactPct != null) {
    const ratio = Number(raw.priceImpactPct);
    if (Number.isFinite(ratio)) {
      parsedImpactPct = ratio * 100;
    }
  }

  const platformFeeObj = (raw.platformFee ?? null) as Record<string, unknown> | null;
  const resolvedFeeBps =
    typeof raw.feeBps === 'number'
      ? raw.feeBps
      : typeof platformFeeObj?.feeBps === 'number'
        ? platformFeeObj.feeBps
        : null;

  return {
    mode: 'quote-only',
    status: 'quoted',
    inputMint,
    outputMint,
    inAmount: String(raw.inAmount ?? amount),
    outAmount,
    otherAmountThreshold: String(raw.otherAmountThreshold ?? outAmount),
    swapMode: raw.swapMode === 'ExactOut' ? 'ExactOut' : 'ExactIn',
    slippageBps: typeof raw.slippageBps === 'number' ? raw.slippageBps : slippageBps,
    priceImpactPct: parsedImpactPct,
    inUsdValue:
      typeof raw.inUsdValue === 'number' && Number.isFinite(raw.inUsdValue)
        ? raw.inUsdValue
        : null,
    outUsdValue:
      typeof raw.outUsdValue === 'number' && Number.isFinite(raw.outUsdValue)
        ? raw.outUsdValue
        : null,
    swapUsdValue:
      typeof raw.swapUsdValue === 'number' && Number.isFinite(raw.swapUsdValue)
        ? raw.swapUsdValue
        : null,
    feeBps: resolvedFeeBps,
    feeMint,
    feeMintSymbol: feeMint ? resolveSymbol(feeMint) : null,
    signatureFeeLamports:
      typeof raw.signatureFeeLamports === 'number' ? raw.signatureFeeLamports : 0,
    prioritizationFeeLamports:
      typeof raw.prioritizationFeeLamports === 'number' ? raw.prioritizationFeeLamports : 0,
    rentFeeLamports: typeof raw.rentFeeLamports === 'number' ? raw.rentFeeLamports : 0,
    gasless: Boolean(raw.gasless),
    router: raw.router ? String(raw.router) : null,
    swapType: raw.swapType ? String(raw.swapType) : null,
    guaranteedPrice: Boolean(raw.guaranteedPrice),
    routePlan,
    fetchedAt: new Date().toISOString(),
    inputTokenMeta: tokenMetaMap.get(inputMint) ?? null,
    outputTokenMeta: tokenMetaMap.get(outputMint) ?? null,
  };
}

async function postJupiterJson<T>(pathStr: string, body: unknown): Promise<T> {
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'MemeScope-Swap/1.0',
    };
    if (apiKey) {
      headers['x-api-key'] = apiKey;
    }

    const response = await fetch(buildJupiterUrl(pathStr), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const bodyText = await response.text();
    let parsed: unknown = null;
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errObj = parsed as { error?: string; message?: string; errorMessage?: string } | null;
      const msg =
        errObj?.error || errObj?.errorMessage || errObj?.message || `Jupiter HTTP ${response.status}`;
      throw new JupiterApiError(sanitizeServerError(msg), response.status);
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof JupiterApiError) {
      throw err;
    }
    const rawMsg = err instanceof Error ? err.message : 'Network error submitting to Jupiter';
    throw new JupiterApiError(sanitizeServerError(rawMsg), 502);
  } finally {
    clearTimeout(timer);
  }
}

async function checkSolanaTxStatus(signature: string): Promise<SwapTxStatusResponse> {
  const explorerUrl = `https://explorer.solana.com/tx/${signature}`;
  try {
    const rpcRes = await callSolanaRpc<{
      value?: Array<{
        slot?: number;
        confirmations?: number | null;
        err?: unknown;
        confirmationStatus?: 'processed' | 'confirmed' | 'finalized';
      } | null>;
    }>(
      'getSignatureStatuses',
      [[signature], { searchTransactionHistory: true }],
      getSolanaRpcEndpoints(true)
    );

    const statusInfo = rpcRes?.value?.[0] ?? null;
    if (!statusInfo) {
      return {
        signature,
        status: 'pending',
        confirmationStatus: null,
        slot: null,
        error: null,
        explorerUrl,
      };
    }

    if (statusInfo.err != null) {
      return {
        signature,
        status: 'failed',
        confirmationStatus: statusInfo.confirmationStatus ?? null,
        slot: statusInfo.slot != null ? String(statusInfo.slot) : null,
        error: `Transaction failed on-chain: ${JSON.stringify(statusInfo.err)}`,
        explorerUrl,
      };
    }

    const conf = statusInfo.confirmationStatus ?? null;
    if (conf === 'confirmed' || conf === 'finalized') {
      return {
        signature,
        status: 'confirmed',
        confirmationStatus: conf,
        slot: statusInfo.slot != null ? String(statusInfo.slot) : null,
        error: null,
        explorerUrl,
      };
    }

    return {
      signature,
      status: 'pending',
      confirmationStatus: conf,
      slot: statusInfo.slot != null ? String(statusInfo.slot) : null,
      error: null,
      explorerUrl,
    };
  } catch {
    return {
      signature,
      status: 'pending',
      confirmationStatus: null,
      slot: null,
      error: null,
      explorerUrl,
    };
  }
}

async function fetchJupiterOrderWithTaker(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps: number;
  swapMode: 'ExactIn' | 'ExactOut';
  taker: string;
}): Promise<JupiterSwapOrderResponse> {
  const { inputMint, outputMint, amount, slippageBps, swapMode, taker } = params;

  const qs = new URLSearchParams({
    inputMint,
    outputMint,
    amount,
    slippageBps: String(slippageBps),
    swapMode,
    taker,
  });

  const raw = await fetchJupiterJson<Record<string, unknown>>(`/swap/v2/order?${qs.toString()}`);

  const rawRoutePlan = Array.isArray(raw.routePlan)
    ? (raw.routePlan as Array<Record<string, unknown>>)
    : [];
  const outAmount = String(raw.outAmount ?? '0');

  const mintsToResolve = new Set<string>([inputMint, outputMint]);
  const feeMint = raw.feeMint ? String(raw.feeMint) : null;
  if (feeMint && SOLANA_ADDRESS_RE.test(feeMint)) {
    mintsToResolve.add(feeMint);
  }
  for (const leg of rawRoutePlan) {
    const info = (leg.swapInfo ?? {}) as Record<string, unknown>;
    if (typeof info.inputMint === 'string') mintsToResolve.add(info.inputMint);
    if (typeof info.outputMint === 'string') mintsToResolve.add(info.outputMint);
  }

  const tokenMetaMap = await resolveSwapTokensBatch(Array.from(mintsToResolve));
  const resolveSymbol = (mintAddr: string): string => {
    const meta = tokenMetaMap.get(mintAddr);
    if (meta?.symbol && meta.symbol !== 'UNVERIFIED') return meta.symbol;
    return `${mintAddr.slice(0, 4)}...${mintAddr.slice(-4)}`;
  };

  const routePlan: SwapRouteLeg[] = rawRoutePlan.map((leg) => {
    const info = (leg.swapInfo ?? {}) as Record<string, unknown>;
    const legInMint = String(info.inputMint ?? inputMint);
    const legOutMint = String(info.outputMint ?? outputMint);
    return {
      percent: typeof leg.percent === 'number' ? leg.percent : 100,
      bps: typeof leg.bps === 'number' ? leg.bps : 10000,
      usdValue:
        typeof leg.usdValue === 'number' && Number.isFinite(leg.usdValue) ? leg.usdValue : null,
      ammKey: String(info.ammKey ?? ''),
      label: String(info.label ?? 'DEX Pool'),
      inputMint: legInMint,
      inputSymbol: resolveSymbol(legInMint),
      outputMint: legOutMint,
      outputSymbol: resolveSymbol(legOutMint),
      inAmount: String(info.inAmount ?? '0'),
      outAmount: String(info.outAmount ?? '0'),
    };
  });

  let parsedImpactPct: number | null = null;
  if (typeof raw.priceImpact === 'number' && Number.isFinite(raw.priceImpact)) {
    parsedImpactPct = raw.priceImpact;
  } else if (raw.priceImpactPct != null) {
    const ratio = Number(raw.priceImpactPct);
    if (Number.isFinite(ratio)) {
      parsedImpactPct = ratio * 100;
    }
  }

  const platformFeeObj = (raw.platformFee ?? null) as Record<string, unknown> | null;
  const resolvedFeeBps =
    typeof raw.feeBps === 'number'
      ? raw.feeBps
      : typeof platformFeeObj?.feeBps === 'number'
        ? platformFeeObj.feeBps
        : null;

  const isUnavailable = outAmount === '0' || rawRoutePlan.length === 0;
  const quote: JupiterSwapQuoteResponse = {
    mode: 'quote-only',
    status: isUnavailable ? 'unavailable' : 'quoted',
    unavailableReason: isUnavailable
      ? String(raw.errorMessage || raw.error || 'No liquidity route available for this swap.')
      : undefined,
    inputMint,
    outputMint,
    inAmount: String(raw.inAmount ?? amount),
    outAmount,
    otherAmountThreshold: String(raw.otherAmountThreshold ?? outAmount),
    swapMode: raw.swapMode === 'ExactOut' ? 'ExactOut' : 'ExactIn',
    slippageBps: typeof raw.slippageBps === 'number' ? raw.slippageBps : slippageBps,
    priceImpactPct: parsedImpactPct,
    inUsdValue:
      typeof raw.inUsdValue === 'number' && Number.isFinite(raw.inUsdValue)
        ? raw.inUsdValue
        : null,
    outUsdValue:
      typeof raw.outUsdValue === 'number' && Number.isFinite(raw.outUsdValue)
        ? raw.outUsdValue
        : null,
    swapUsdValue:
      typeof raw.swapUsdValue === 'number' && Number.isFinite(raw.swapUsdValue)
        ? raw.swapUsdValue
        : null,
    feeBps: resolvedFeeBps,
    feeMint,
    feeMintSymbol: feeMint ? resolveSymbol(feeMint) : null,
    signatureFeeLamports:
      typeof raw.signatureFeeLamports === 'number' ? raw.signatureFeeLamports : 0,
    prioritizationFeeLamports:
      typeof raw.prioritizationFeeLamports === 'number' ? raw.prioritizationFeeLamports : 0,
    rentFeeLamports: typeof raw.rentFeeLamports === 'number' ? raw.rentFeeLamports : 0,
    gasless: Boolean(raw.gasless),
    router: raw.router ? String(raw.router) : null,
    swapType: raw.swapType ? String(raw.swapType) : null,
    guaranteedPrice: Boolean(raw.guaranteedPrice),
    routePlan,
    fetchedAt: new Date().toISOString(),
    inputTokenMeta: tokenMetaMap.get(inputMint) ?? null,
    outputTokenMeta: tokenMetaMap.get(outputMint) ?? null,
  };

  const txStr =
    typeof raw.transaction === 'string' && raw.transaction.trim().length > 0
      ? raw.transaction.trim()
      : null;

  return {
    quote,
    transaction: txStr,
    requestId: raw.requestId ? String(raw.requestId) : null,
    lastValidBlockHeight:
      raw.lastValidBlockHeight != null ? String(raw.lastValidBlockHeight) : null,
    taker,
    errorCode: typeof raw.errorCode === 'number' ? raw.errorCode : undefined,
    errorMessage:
      raw.errorMessage != null
        ? String(raw.errorMessage)
        : raw.error != null
          ? String(raw.error)
          : undefined,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/solana/balance/:address', async (req, res) => {
    const address = String(req.params.address ?? '').trim();
    if (!SOLANA_ADDRESS_RE.test(address)) {
      res.status(400).json({ error: 'Invalid Solana public wallet address.' });
      return;
    }

    try {
      const balanceData = await fetchSolanaBalance(address);
      res.json(balanceData);
    } catch (err) {
      const status = err instanceof SolanaRpcError ? err.statusCode : 502;
      const message =
        err instanceof Error ? sanitizeServerError(err.message) : 'Solana RPC unavailable.';
      res.status(status).json({
        error:
          status === 429
            ? 'Solana RPC rate limit reached. Please wait a moment and try again.'
            : `Unable to retrieve SOL balance from Solana RPC (${message}).`,
      });
    }
  });

  app.get('/api/solana/holdings/:address', async (req, res) => {
    const address = String(req.params.address ?? '').trim();
    if (!SOLANA_ADDRESS_RE.test(address)) {
      res.status(400).json({ error: 'Invalid Solana public wallet address.' });
      return;
    }

    const forceRefresh = req.query.refresh === 'true';

    try {
      const data = await fetchSolanaHoldings(address, forceRefresh);
      res.json(data);
    } catch (err) {
      const status = err instanceof SolanaRpcError ? err.statusCode : 502;
      const message =
        err instanceof Error ? sanitizeServerError(err.message) : 'Solana RPC unavailable.';
      res.status(status).json({
        error:
          status === 429
            ? 'Solana RPC rate limit reached. Please wait a few seconds and click Refresh.'
            : `Unable to load SPL token holdings from Solana RPC (${message}).`,
      });
    }
  });

  app.get('/api/swap/tokens', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const extraMintsRaw = String(req.query.mints ?? '').trim();
    const extraMints = extraMintsRaw
      ? extraMintsRaw
          .split(',')
          .map((m) => m.trim())
          .filter((m) => SOLANA_ADDRESS_RE.test(m))
      : [];

    try {
      if (!q) {
        const dir = await getSwapDirectoryTokens(extraMints);
        res.json(dir);
        return;
      }

      if (SOLANA_ADDRESS_RE.test(q)) {
        const resolved = await resolveSwapTokensBatch([q]);
        const token = resolved.get(q);
        res.json({
          tokens: token ? [token] : [],
          source: token?.verificationSource === 'jupiter' ? 'jupiter-v2' : 'core-verified',
          fetchedAt: new Date().toISOString(),
          notice: token
            ? undefined
            : 'Mint address not found on Jupiter or Solana mainnet RPC.',
        } satisfies SwapTokensResponse);
        return;
      }

      const cacheKey = q.toLowerCase();
      const cached = swapSearchCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({
          tokens: cached.data,
          source: 'jupiter-v2',
          fetchedAt: new Date().toISOString(),
        } satisfies SwapTokensResponse);
        return;
      }

      const cgMap = await getVerifiedSolanaMintMap().catch(() => new Map<string, VerifiedMintMeta>());
      const coreMatches = CORE_SWAP_TOKENS.filter(
        (t) =>
          t.symbol.toLowerCase().includes(cacheKey) ||
          t.name.toLowerCase().includes(cacheKey) ||
          t.mint.toLowerCase().includes(cacheKey)
      );

      let jupMatches: SolanaSwapToken[] = [];
      try {
        const items = await fetchJupiterJson<Array<Record<string, unknown>>>(
          `/tokens/v2/search?query=${encodeURIComponent(q)}`
        );
        if (Array.isArray(items)) {
          jupMatches = items
            .slice(0, 30)
            .map((raw) => mapJupiterV2Token(raw, cgMap))
            .filter((t): t is SolanaSwapToken => Boolean(t));
        }
      } catch {
        // Core fallback below
      }

      const deduped = new Map<string, SolanaSwapToken>();
      for (const item of [...coreMatches, ...jupMatches]) {
        if (!deduped.has(item.mint)) {
          deduped.set(item.mint, item);
        }
      }

      const finalTokens = Array.from(deduped.values());
      if (finalTokens.length > 0) {
        swapSearchCache.set(cacheKey, { data: finalTokens, expiresAt: Date.now() + 90_000 });
      }

      res.json({
        tokens: finalTokens,
        source: jupMatches.length > 0 ? 'jupiter-v2' : 'core-verified',
        fetchedAt: new Date().toISOString(),
      } satisfies SwapTokensResponse);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? sanitizeServerError(err.message)
            : 'Unable to load Solana swap token directory.',
      });
    }
  });

  app.get('/api/swap/quote', async (req, res) => {
    const inputMint = String(req.query.inputMint ?? '').trim();
    const outputMint = String(req.query.outputMint ?? '').trim();
    const amount = String(req.query.amount ?? '').trim();
    const rawSlippage = Number(req.query.slippageBps ?? 50);
    const swapMode = req.query.swapMode === 'ExactOut' ? 'ExactOut' : 'ExactIn';

    if (!SOLANA_ADDRESS_RE.test(inputMint) || !SOLANA_ADDRESS_RE.test(outputMint)) {
      res.status(400).json({ error: 'Valid Solana input and output mint addresses are required.' });
      return;
    }

    if (inputMint === outputMint) {
      res.status(400).json({ error: 'Input and output tokens must be different mints.' });
      return;
    }

    if (!/^[1-9]\d{0,24}$/.test(amount)) {
      res.status(400).json({ error: 'Amount must be a positive integer in base token units.' });
      return;
    }

    const slippageBps =
      Number.isFinite(rawSlippage) && rawSlippage >= 0 && rawSlippage <= 5000
        ? Math.round(rawSlippage)
        : 50;

    try {
      const quote = await fetchJupiterSwapQuote({
        inputMint,
        outputMint,
        amount,
        slippageBps,
        swapMode,
      });
      res.json(quote);
    } catch (err) {
      const status = err instanceof JupiterApiError ? err.statusCode : 502;
      const message =
        err instanceof Error
          ? sanitizeServerError(err.message)
          : 'Unable to fetch quote from Jupiter Swap API v2.';
      res.status(status === 429 ? 429 : 502).json({
        error:
          status === 429
            ? 'Jupiter Swap API v2 rate limit reached. Please wait a moment and click Refresh Quote.'
            : message,
      });
    }
  });

  app.post('/api/swap/order', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const inputMint = String(body.inputMint ?? '').trim();
    const outputMint = String(body.outputMint ?? '').trim();
    const amount = String(body.amount ?? '').trim();
    const taker = String(body.taker ?? '').trim();
    const rawSlippage = Number(body.slippageBps ?? 50);
    const swapMode = body.swapMode === 'ExactOut' ? 'ExactOut' : 'ExactIn';

    if (!SOLANA_ADDRESS_RE.test(inputMint) || !SOLANA_ADDRESS_RE.test(outputMint)) {
      res.status(400).json({ error: 'Valid Solana input and output mint addresses are required.' });
      return;
    }

    if (inputMint === outputMint) {
      res.status(400).json({ error: 'Input and output tokens must be different mints.' });
      return;
    }

    if (!SOLANA_ADDRESS_RE.test(taker)) {
      res.status(400).json({ error: 'A valid connected Phantom Solana public key is required.' });
      return;
    }

    if (!/^[1-9]\d{0,24}$/.test(amount)) {
      res.status(400).json({ error: 'Amount must be a positive integer in base token units.' });
      return;
    }

    const slippageBps =
      Number.isFinite(rawSlippage) && rawSlippage >= 0 && rawSlippage <= 5000
        ? Math.round(rawSlippage)
        : 50;

    try {
      const order = await fetchJupiterOrderWithTaker({
        inputMint,
        outputMint,
        amount,
        slippageBps,
        swapMode,
        taker,
      });
      res.json(order);
    } catch (err) {
      const status = err instanceof JupiterApiError ? err.statusCode : 502;
      const message =
        err instanceof Error
          ? sanitizeServerError(err.message)
          : 'Unable to build swap transaction with Jupiter Swap API v2.';
      res.status(status === 400 || status === 429 ? status : 502).json({
        error:
          status === 429
            ? 'Jupiter Swap API v2 rate limit reached. Please wait a moment and try again.'
            : message,
      });
    }
  });

  app.post('/api/swap/execute', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const signedTransaction = String(body.signedTransaction ?? '').trim();
    const requestId = String(body.requestId ?? '').trim();
    const lastValidBlockHeight =
      body.lastValidBlockHeight != null ? String(body.lastValidBlockHeight).trim() : '';

    if (
      !signedTransaction ||
      signedTransaction.length > 16_384 ||
      !/^[A-Za-z0-9+/=]+$/.test(signedTransaction)
    ) {
      res.status(400).json({ error: 'Valid base64-encoded signedTransaction is required.' });
      return;
    }

    if (!requestId || requestId.length > 128) {
      res.status(400).json({ error: 'Valid Jupiter requestId is required.' });
      return;
    }

    if (lastValidBlockHeight && !/^\d{1,24}$/.test(lastValidBlockHeight)) {
      res.status(400).json({ error: 'Invalid lastValidBlockHeight format.' });
      return;
    }

    try {
      const execPayload: Record<string, string> = {
        signedTransaction,
        requestId,
      };
      if (lastValidBlockHeight) {
        execPayload.lastValidBlockHeight = lastValidBlockHeight;
      }

      const jupExec = await postJupiterJson<Record<string, unknown>>(
        '/swap/v2/execute',
        execPayload
      );

      const signature =
        typeof jupExec.signature === 'string' && SOLANA_SIGNATURE_RE.test(jupExec.signature)
          ? jupExec.signature
          : null;
      const explorerUrl = signature ? `https://explorer.solana.com/tx/${signature}` : null;
      const jupStatus = String(jupExec.status ?? '');
      const jupCode = typeof jupExec.code === 'number' ? jupExec.code : null;
      const jupError = jupExec.error != null ? sanitizeServerError(String(jupExec.error)) : null;

      if (jupStatus === 'Failed' || (jupCode !== null && jupCode !== 0)) {
        res.json({
          status: 'failed',
          signature,
          slot: jupExec.slot != null ? String(jupExec.slot) : null,
          confirmationStatus: null,
          error: jupError || 'Jupiter reported that the swap transaction failed.',
          code: jupCode,
          inputAmountResult: null,
          outputAmountResult: null,
          explorerUrl,
        } satisfies SwapExecuteResponse);
        return;
      }

      if (!signature) {
        res.json({
          status: 'failed',
          signature: null,
          slot: null,
          confirmationStatus: null,
          error: jupError || 'Jupiter execute response did not return a transaction signature.',
          code: jupCode,
          inputAmountResult: null,
          outputAmountResult: null,
          explorerUrl: null,
        } satisfies SwapExecuteResponse);
        return;
      }

      // Strictly verify on-chain confirmation via Solana RPC before ever reporting confirmed success
      let txStatus = await checkSolanaTxStatus(signature);
      for (let attempt = 0; attempt < 2 && txStatus.status === 'pending'; attempt++) {
        await sleep(1100);
        txStatus = await checkSolanaTxStatus(signature);
      }

      res.json({
        status: txStatus.status,
        signature,
        slot: txStatus.slot ?? (jupExec.slot != null ? String(jupExec.slot) : null),
        confirmationStatus: txStatus.confirmationStatus,
        error: txStatus.error ? sanitizeServerError(txStatus.error) : null,
        code: jupCode,
        inputAmountResult:
          jupExec.inputAmountResult != null ? String(jupExec.inputAmountResult) : null,
        outputAmountResult:
          jupExec.outputAmountResult != null ? String(jupExec.outputAmountResult) : null,
        explorerUrl,
      } satisfies SwapExecuteResponse);
    } catch (err) {
      const status = err instanceof JupiterApiError ? err.statusCode : 502;
      const message =
        err instanceof Error
          ? sanitizeServerError(err.message)
          : 'Unable to submit signed swap to Jupiter Swap API v2.';
      res.status(status === 400 || status === 429 ? status : 502).json({
        error:
          status === 429
            ? 'Jupiter Swap API v2 rate limit reached. Check Solana Explorer if already broadcast.'
            : message,
      });
    }
  });

  app.get('/api/swap/status/:signature', async (req, res) => {
    const signature = String(req.params.signature ?? '').trim();
    if (!SOLANA_SIGNATURE_RE.test(signature)) {
      res.status(400).json({ error: 'Invalid Solana transaction signature.' });
      return;
    }

    const status = await checkSolanaTxStatus(signature);
    res.json(status);
  });

  app.get('/api/coingecko/ping', async (req, res) => {
    if (req.query.full === 'true') {
      const report = await runCoinGeckoDiagnostics();
      res.status(report.ok ? 200 : 502).json(report);
      return;
    }
    const ping = await testCoinGeckoPing();
    res.status(ping.ok ? 200 : ping.httpStatus).json(ping);
  });

  app.get('/api/coingecko/diagnostics', async (_req, res) => {
    const report = await runCoinGeckoDiagnostics();
    res.status(report.ok ? 200 : 502).json(report);
  });

  app.get('/api/market/overview', async (_req, res) => {
    const data = await loadMarketOverview(false);
    res.json(data);
  });

  app.post('/api/market/refresh', async (_req, res) => {
    const now = Date.now();
    const canForce = now - lastManualRefresh > 12_000;
    if (canForce) {
      lastManualRefresh = now;
    }
    const data = await loadMarketOverview(canForce);
    res.json(data);
  });

  app.get('/api/market/search', async (req, res) => {
    const q = String(req.query.q ?? '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, 100);
    if (!q) {
      res.json({ source: 'live', results: [] });
      return;
    }

    const cacheKey = q.toLowerCase();
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ source: cached.data[0]?.source ?? 'live', results: cached.data });
      return;
    }

    try {
      const raw = await fetchCoinGeckoJson<{ coins?: Array<Record<string, unknown>> }>(
        `/search?query=${encodeURIComponent(q)}`
      );
      const results: SearchResultToken[] = (raw.coins ?? []).slice(0, 15).map((c) => ({
        id: String(c.id ?? ''),
        name: String(c.name ?? ''),
        symbol: String(c.symbol ?? ''),
        market_cap_rank: c.market_cap_rank != null ? Number(c.market_cap_rank) : null,
        thumb: String(c.large ?? c.thumb ?? ''),
        source: 'live',
      }));
      searchCache.set(cacheKey, { data: results, expiresAt: Date.now() + 120_000 });
      res.json({ source: 'live', results });
    } catch (err) {
      const errMsg = err instanceof Error ? sanitizeServerError(err.message) : 'unavailable';
      console.error(`[CoinGecko] search fallback (${errMsg})`);
      const pool = [
        ...(overviewCache.entry?.data.solanaMemes ?? SAMPLE_SOLANA_MEMES),
        ...(overviewCache.entry?.data.benchmarks ?? SAMPLE_BENCHMARKS),
      ];
      const results: SearchResultToken[] = pool
        .filter(
          (t) =>
            t.name.toLowerCase().includes(cacheKey) ||
            t.symbol.toLowerCase().includes(cacheKey) ||
            t.id.toLowerCase().includes(cacheKey)
        )
        .map((t) => ({
          id: t.id,
          name: t.name,
          symbol: t.symbol.toUpperCase(),
          market_cap_rank: t.market_cap_rank,
          thumb: t.image,
          source: 'sample',
        }));
      res.json({ source: 'sample', results });
    }
  });

  app.get('/api/coins/:id', async (req, res) => {
    const id = String(req.params.id ?? '').trim().toLowerCase();
    if (!id || !COINGECKO_ID_RE.test(id)) {
      res.status(400).json({ error: 'Valid CoinGecko token id is required.' });
      return;
    }

    const cached = detailCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      const raw = await fetchCoinGeckoJson<Record<string, unknown>>(
        `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true`
      );
      const md = (raw.market_data ?? {}) as Record<string, unknown>;
      const img = (raw.image ?? {}) as Record<string, unknown>;
      const desc = (raw.description ?? {}) as Record<string, unknown>;
      const links = (raw.links ?? {}) as Record<string, unknown>;
      const platforms = (raw.platforms ?? {}) as Record<string, unknown>;
      const categories = Array.isArray(raw.categories)
        ? raw.categories.map((c) => String(c)).filter(Boolean)
        : [];

      const getUsd = (field: string): number | null => {
        const obj = md[field] as Record<string, unknown> | undefined;
        return obj && obj.usd != null ? Number(obj.usd) : null;
      };
      const getDate = (field: string): string | null => {
        const obj = md[field] as Record<string, unknown> | undefined;
        return obj && obj.usd != null ? String(obj.usd) : null;
      };

      const sparkObj = md.sparkline_7d as { price?: number[] } | undefined;
      const homepageArr = Array.isArray(links.homepage) ? links.homepage : [];
      const isSolMeme =
        categories.some((c) => c.toLowerCase().includes('meme')) || Boolean(platforms.solana);

      const tokenDetail: TokenDetailResponse = {
        source: 'live',
        provider: 'CoinGecko API v3',
        fetchedAt: new Date().toISOString(),
        token: {
          id: String(raw.id ?? id),
          symbol: String(raw.symbol ?? ''),
          name: String(raw.name ?? id),
          image: String(img.large ?? img.small ?? ''),
          current_price: getUsd('current_price') ?? 0,
          market_cap: getUsd('market_cap') ?? 0,
          market_cap_rank: raw.market_cap_rank != null ? Number(raw.market_cap_rank) : null,
          fully_diluted_valuation: getUsd('fully_diluted_valuation'),
          total_volume: getUsd('total_volume') ?? 0,
          high_24h: getUsd('high_24h'),
          low_24h: getUsd('low_24h'),
          price_change_24h:
            md.price_change_24h != null ? Number(md.price_change_24h) : null,
          price_change_percentage_24h:
            md.price_change_percentage_24h != null
              ? Number(md.price_change_percentage_24h)
              : null,
          price_change_percentage_7d_in_currency:
            md.price_change_percentage_7d != null
              ? Number(md.price_change_percentage_7d)
              : null,
          circulating_supply:
            md.circulating_supply != null ? Number(md.circulating_supply) : null,
          total_supply: md.total_supply != null ? Number(md.total_supply) : null,
          max_supply: md.max_supply != null ? Number(md.max_supply) : null,
          ath: getUsd('ath'),
          ath_change_percentage: getUsd('ath_change_percentage'),
          ath_date: getDate('ath_date'),
          last_updated: String(raw.last_updated ?? new Date().toISOString()),
          sparkline_in_7d:
            sparkObj && Array.isArray(sparkObj.price) ? { price: sparkObj.price } : undefined,
          category: isSolMeme ? 'solana-meme' : 'major',
          description: desc.en ? String(desc.en).replace(/<[^>]*>/g, '').trim() : undefined,
          homepage: safeHttpUrl(homepageArr[0]),
          twitter_screen_name: links.twitter_screen_name
            ? String(links.twitter_screen_name)
            : undefined,
          contract_address: platforms.solana ? String(platforms.solana) : undefined,
          categories,
        },
      };

      detailCache.set(id, { data: tokenDetail, expiresAt: Date.now() + 120_000 });
      res.json(tokenDetail);
    } catch (err) {
      const errMsg = err instanceof Error ? sanitizeServerError(err.message) : 'unavailable';
      console.error(`[CoinGecko] coin detail fallback (${id}): ${errMsg}`);
      const liveCachedToken = findCachedToken(id);
      if (liveCachedToken && overviewCache.entry?.data.source === 'live') {
        res.json({
          source: 'live',
          provider: 'CoinGecko API v3 (Market Cache)',
          fetchedAt: overviewCache.entry.data.fetchedAt,
          token: liveCachedToken,
        } satisfies TokenDetailResponse);
        return;
      }
      const sample = findSampleToken(id);
      if (sample) {
        res.json({
          source: 'sample',
          provider: 'MemeScope Sample Snapshot',
          fetchedAt: sample.last_updated,
          sampleNotice: 'CoinGecko token detail unavailable. Showing sample snapshot metrics.',
          token: sample,
        } satisfies TokenDetailResponse);
        return;
      }
      res.status(404).json({ error: `Token "${id}" not found or CoinGecko unavailable.` });
    }
  });

  app.get('/api/coins/:id/chart', async (req, res) => {
    const id = String(req.params.id ?? '').trim().toLowerCase();
    const rawDays = Number(req.query.days ?? 7);
    const days = [1, 7, 30, 90].includes(rawDays) ? rawDays : 7;

    if (!id || !COINGECKO_ID_RE.test(id)) {
      res.status(400).json({ error: 'Valid CoinGecko token id is required.' });
      return;
    }

    const cacheKey = `${id}:${days}`;
    const cached = chartCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      const raw = await fetchCoinGeckoJson<{
        prices?: Array<[number, number]>;
        total_volumes?: Array<[number, number]>;
      }>(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`);

      const rawPrices = raw.prices ?? [];
      const rawVolumes = raw.total_volumes ?? [];
      const prices: ChartPoint[] = rawPrices.map(([ts, price], idx) => ({
        timestamp: ts,
        price,
        volume: rawVolumes[idx]?.[1],
      }));

      const payload: TokenChartResponse = {
        id,
        days,
        source: 'live',
        provider: 'CoinGecko API v3',
        fetchedAt: new Date().toISOString(),
        prices,
      };
      chartCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 120_000 });
      res.json(payload);
    } catch (err) {
      const errMsg = err instanceof Error ? sanitizeServerError(err.message) : 'unavailable';
      console.error(`[CoinGecko] chart fallback (${id}, ${days}d): ${errMsg}`);
      const cachedToken = findCachedToken(id);
      if (days === 7 && cachedToken?.sparkline_in_7d?.price?.length) {
        const spark = cachedToken.sparkline_in_7d.price;
        const now = Date.now();
        const span = 7 * 24 * 60 * 60 * 1000;
        const prices: ChartPoint[] = spark.map((p, i) => ({
          timestamp: Math.round(now - span + (span * i) / Math.max(spark.length - 1, 1)),
          price: p,
        }));
        res.json({
          id,
          days,
          source: overviewCache.entry?.data.source ?? 'live',
          provider: 'CoinGecko 7d Sparkline Cache',
          fetchedAt: overviewCache.entry?.data.fetchedAt ?? new Date().toISOString(),
          prices,
        } satisfies TokenChartResponse);
        return;
      }

      const fallbackToken = cachedToken ?? findSampleToken(id) ?? SAMPLE_SOLANA_MEMES[0];
      res.json({
        id,
        days,
        source: 'sample',
        provider: 'MemeScope Sample Curve',
        fetchedAt: fallbackToken.last_updated,
        sampleNotice:
          'CoinGecko historical chart endpoint rate-limited or offline. Displaying illustrative sample curve anchored to snapshot price.',
        prices: buildSampleChartPoints(fallbackToken, days),
      } satisfies TokenChartResponse);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 400;
      res.status(status >= 400 && status < 500 ? status : 500).json({
        error: status === 400 ? 'Invalid request payload.' : 'Internal server error.',
      });
    }
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MemeScope server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  const safeMsg = err instanceof Error ? sanitizeServerError(err.message) : 'Startup error';
  console.error('Failed to start MemeScope server:', safeMsg);
  process.exit(1);
});
