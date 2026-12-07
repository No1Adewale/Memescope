import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  GitCompareArrows,
  Star,
} from 'lucide-react';
import type {
  ChartPoint,
  DataSourceKind,
  MarketToken,
  TokenChartResponse,
  TokenDetailResponse,
} from '../../types/market';
import { formatCompactUsd, formatPrice, formatSupply } from '../../utils/formatters';
import { DeltaValue } from '../DeltaValue';
import { PriceChart } from '../PriceChart';
import { TokenAvatar } from '../TokenAvatar';

interface TokenDetailViewProps {
  tokenId: string;
  cachedToken?: MarketToken;
  isWatched: boolean;
  isCompared: boolean;
  onToggleWatchlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onTokenLoaded?: (token: MarketToken) => void;
  onBack: () => void;
}

export function TokenDetailView({
  tokenId,
  cachedToken,
  isWatched,
  isCompared,
  onToggleWatchlist,
  onToggleCompare,
  onTokenLoaded,
  onBack,
}: TokenDetailViewProps) {
  const [detail, setDetail] = useState<TokenDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [days, setDays] = useState<number>(7);
  const [chartState, setChartState] = useState<{
    points: ChartPoint[];
    loading: boolean;
    source: DataSourceKind;
    sampleNotice?: string;
  }>({
    points: [],
    loading: true,
    source: 'live',
  });

  const [copiedAddress, setCopiedAddress] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingDetail(true);
    setErrorMsg(null);

    fetch(`/api/coins/${encodeURIComponent(tokenId)}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Token "${tokenId}" details unavailable`);
        }
        return (await res.json()) as TokenDetailResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        onTokenLoaded?.(data.token);
        setLoadingDetail(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (cachedToken) {
          setDetail({
            source: 'sample',
            provider: 'Local Market Cache',
            fetchedAt: cachedToken.last_updated,
            token: cachedToken,
          });
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load token details.');
        }
        setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tokenId, cachedToken]);

  useEffect(() => {
    let cancelled = false;
    setChartState((prev) => ({ ...prev, loading: true }));

    fetch(`/api/coins/${encodeURIComponent(tokenId)}/chart?days=${days}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Chart endpoint returned HTTP ${res.status}`);
        }
        return (await res.json()) as TokenChartResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setChartState({
          points: data.prices ?? [],
          loading: false,
          source: data.source,
          sampleNotice: data.sampleNotice,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setChartState({
          points: [],
          loading: false,
          source: 'sample',
          sampleNotice: 'Could not load historical chart series.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [tokenId, days]);

  const token = detail?.token ?? cachedToken;

  if (loadingDetail && !token) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to market</span>
        </button>
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-10 text-center text-sm text-slate-400">
          Loading token intelligence from CoinGecko...
        </div>
      </div>
    );
  }

  if (errorMsg || !token) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to market</span>
        </button>
        <div className="bg-[#0D131F] border border-rose-500/30 rounded-xl p-8 text-center">
          <h2 className="text-base font-semibold text-slate-100">Unable to load token</h2>
          <p className="text-xs text-slate-400 mt-1">{errorMsg}</p>
        </div>
      </div>
    );
  }

  const volToMcap =
    token.market_cap > 0 ? ((token.total_volume / token.market_cap) * 100).toFixed(1) : '—';

  const high24 = token.high_24h ?? token.current_price;
  const low24 = token.low_24h ?? token.current_price;
  const rangeSpan = high24 - low24;
  const rangePos =
    rangeSpan > 0
      ? Math.max(0, Math.min(100, ((token.current_price - low24) / rangeSpan) * 100))
      : 50;

  const copyContract = () => {
    if (!detail?.token.contract_address) return;
    navigator.clipboard.writeText(detail.token.contract_address);
    setCopiedAddress(true);
    setTimeout(() => setCopiedAddress(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Explorer</span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleWatchlist(token.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isWatched
                ? 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                : 'bg-[#0D131F] border-slate-800 text-slate-200 hover:border-slate-700'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-amber-400' : ''}`} />
            <span>{isWatched ? 'In Watchlist' : 'Add to Watchlist'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleCompare(token.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isCompared
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-emerald-500 text-slate-950 border-emerald-400 hover:bg-emerald-400'
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>{isCompared ? 'Added to Compare' : 'Compare Token'}</span>
          </button>
        </div>
      </div>

      {/* Token Header Summary */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="lg" />
          <div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-2xl font-bold text-slate-100">{token.name}</h1>
              <span className="text-sm font-mono text-slate-400 uppercase">{token.symbol}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{token.market_cap_rank ? `Rank #${token.market_cap_rank}` : 'Unranked'}</span>
              <span aria-hidden="true">·</span>
              <span>{token.category === 'solana-meme' ? 'Solana Memecoin' : 'Crypto Asset'}</span>
              <span aria-hidden="true">·</span>
              <span className={detail?.source === 'sample' ? 'text-amber-400' : 'text-emerald-400'}>
                {detail?.source === 'sample' ? 'Sample Snapshot' : 'Data by CoinGecko API'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <div>
            <div className="text-xs text-slate-400">Current Price (USD)</div>
            <div className="mt-0.5 flex items-baseline gap-3">
              <span className="text-3xl font-mono font-semibold text-slate-100 tabular-nums">
                {formatPrice(token.current_price)}
              </span>
              <DeltaValue value={token.price_change_percentage_24h} className="text-sm" />
            </div>
          </div>

          <div className="min-w-[200px]">
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1.5 tabular-nums">
              <span>24h Low {formatPrice(low24)}</span>
              <span>High {formatPrice(high24)}</span>
            </div>
            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full"
                style={{ width: `${rangePos}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Chart + Market Metrics Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8">
          <PriceChart
            tokenName={token.name}
            tokenSymbol={token.symbol}
            points={chartState.points}
            days={days}
            onDaysChange={setDays}
            loading={chartState.loading}
            source={chartState.source}
            sampleNotice={chartState.sampleNotice}
            height={360}
          />
        </div>

        <div className="xl:col-span-4 bg-[#0D131F] border border-slate-800/80 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Key Market Statistics</h2>

          <dl className="divide-y divide-slate-800/70 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">Market Cap</dt>
              <dd className="font-mono text-slate-100 tabular-nums">
                {formatCompactUsd(token.market_cap)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">24h Trading Volume</dt>
              <dd className="font-mono text-slate-100 tabular-nums">
                {formatCompactUsd(token.total_volume)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">Vol / Market Cap Ratio</dt>
              <dd className="font-mono text-emerald-300 tabular-nums">{volToMcap}%</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">Fully Diluted Valuation</dt>
              <dd className="font-mono text-slate-200 tabular-nums">
                {formatCompactUsd(token.fully_diluted_valuation)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">Circulating Supply</dt>
              <dd className="font-mono text-slate-200 tabular-nums">
                {formatSupply(token.circulating_supply)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">Max / Total Supply</dt>
              <dd className="font-mono text-slate-200 tabular-nums">
                {formatSupply(token.max_supply ?? token.total_supply)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs text-slate-400">All-Time High</dt>
              <dd className="text-right">
                <div className="font-mono text-slate-100 tabular-nums">
                  {formatPrice(token.ath)}
                </div>
                {token.ath_change_percentage !== null && (
                  <div className="text-[11px] font-mono text-rose-400 tabular-nums">
                    {token.ath_change_percentage.toFixed(1)}% from ATH
                  </div>
                )}
              </dd>
            </div>
          </dl>

          {detail?.token.contract_address && (
            <div className="pt-2 border-t border-slate-800/80">
              <div className="text-xs text-slate-400 mb-1.5">Solana Mint Address</div>
              <button
                type="button"
                onClick={copyContract}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#070B12] border border-slate-800 hover:border-slate-700 text-xs font-mono text-slate-300 cursor-pointer"
              >
                <span className="truncate">{detail.token.contract_address}</span>
                {copiedAddress ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>
            </div>
          )}

          {detail?.token.homepage && /^https?:\/\//i.test(detail.token.homepage) && (
            <div className="pt-1">
              <a
                href={detail.token.homepage}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300"
              >
                <span>Official Website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Beginner-Friendly Metric Breakdown */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-100 mb-3">
          Beginner-Friendly Readout for {token.name}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs leading-relaxed text-slate-300">
          <div>
            <div className="font-semibold text-slate-100 mb-1">Liquidity &amp; Turnover</div>
            <p className="text-slate-400">
              {token.name} has a 24h Volume-to-Market-Cap ratio of{' '}
              <span className="font-mono text-slate-200">{volToMcap}%</span>. Ratios above 10%
              generally indicate active trading liquidity, making it easier to enter or exit without
              heavy slippage.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-100 mb-1">Supply Unlock Risk</div>
            <p className="text-slate-400">
              {token.fully_diluted_valuation && token.market_cap > 0
                ? token.fully_diluted_valuation > token.market_cap * 1.25
                  ? `FDV (${formatCompactUsd(token.fully_diluted_valuation)}) is noticeably higher than current Market Cap (${formatCompactUsd(token.market_cap)}), meaning additional tokens are not yet circulating.`
                  : `Circulating Market Cap (${formatCompactUsd(token.market_cap)}) is closely aligned with FDV (${formatCompactUsd(token.fully_diluted_valuation)}), indicating most tokens are already in circulation.`
                : 'Comparing Market Cap to Fully Diluted Valuation helps spot whether large token unlocks remain ahead.'}
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-100 mb-1">Cycle Context</div>
            <p className="text-slate-400">
              {token.ath_change_percentage !== null
                ? `Trading ${Math.abs(token.ath_change_percentage).toFixed(1)}% below its recorded all-time high of ${formatPrice(token.ath)}. Memecoins frequently experience sharp multi-week swings.`
                : 'Always evaluate 24h changes alongside 7-day trends and trading volume before reacting to short-term spikes.'}
            </p>
          </div>
        </div>

        {detail?.token.description && (
          <div className="mt-4 pt-4 border-t border-slate-800/80">
            <div className="text-xs font-semibold text-slate-200 mb-1">Project Overview</div>
            <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
              {detail.token.description}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
