import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, GitCompareArrows, Star } from 'lucide-react';
import type {
  ChartPoint,
  DataSourceKind,
  MarketOverviewResponse,
  MarketToken,
  TokenChartResponse,
} from '../../types/market';
import { formatCompactUsd, formatPrice } from '../../utils/formatters';
import { DeltaValue } from '../DeltaValue';
import { PriceChart } from '../PriceChart';
import { SparklineSvg } from '../SparklineSvg';
import { TokenAvatar } from '../TokenAvatar';

interface DashboardOverviewProps {
  overview: MarketOverviewResponse;
  watchlistIds: string[];
  compareIds: string[];
  onToggleWatchlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onSelectToken: (id: string) => void;
  onNavigate: (tab: 'explorer' | 'movers' | 'watchlist' | 'compare' | 'insights') => void;
}

export function DashboardOverview({
  overview,
  watchlistIds,
  compareIds,
  onToggleWatchlist,
  onToggleCompare,
  onSelectToken,
  onNavigate,
}: DashboardOverviewProps) {
  const featuredTokens = useMemo(() => {
    const sol = overview.benchmarks.find((b) => b.id === 'solana');
    const topMemes = overview.solanaMemes.slice(0, 4);
    return sol ? [sol, ...topMemes] : topMemes;
  }, [overview]);

  const [chartTokenId, setChartTokenId] = useState<string>(
    featuredTokens[0]?.id ?? 'solana'
  );
  const [days, setDays] = useState<number>(7);
  const [chartState, setChartState] = useState<{
    points: ChartPoint[];
    loading: boolean;
    source: DataSourceKind;
    sampleNotice?: string;
  }>({
    points: [],
    loading: true,
    source: overview.source,
  });

  useEffect(() => {
    if (featuredTokens.length > 0 && !featuredTokens.some((t) => t.id === chartTokenId)) {
      setChartTokenId(featuredTokens[0].id);
    }
  }, [featuredTokens, chartTokenId]);

  const activeChartToken = useMemo(
    () =>
      featuredTokens.find((t) => t.id === chartTokenId) ??
      overview.solanaMemes[0] ??
      overview.benchmarks[0],
    [featuredTokens, chartTokenId, overview]
  );

  useEffect(() => {
    if (!activeChartToken) return;
    let cancelled = false;
    setChartState((prev) => ({ ...prev, loading: true }));

    fetch(`/api/coins/${encodeURIComponent(activeChartToken.id)}/chart?days=${days}`)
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
          sampleNotice: 'Chart history could not be loaded.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [activeChartToken?.id, days]);

  const solanaBenchmark = overview.benchmarks.find((b) => b.id === 'solana');
  const totalMemeCap = overview.solanaMemes.reduce((acc, t) => acc + (t.market_cap || 0), 0);
  const totalMemeVol = overview.solanaMemes.reduce((acc, t) => acc + (t.total_volume || 0), 0);

  const sortedByChange = [...overview.solanaMemes].sort(
    (a, b) => (b.price_change_percentage_24h ?? 0) - (a.price_change_percentage_24h ?? 0)
  );
  const topGainers = sortedByChange.slice(0, 3);
  const topLosers = [...sortedByChange].reverse().slice(0, 3);

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section aria-label="Market Overview Key Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-400">Global Crypto Market Cap</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xl font-mono font-semibold text-slate-100 tabular-nums">
              {formatCompactUsd(overview.global.total_market_cap_usd)}
            </span>
            <DeltaValue value={overview.global.market_cap_change_percentage_24h} className="text-xs" />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            BTC dominance {overview.global.btc_dominance.toFixed(1)}%
          </div>
        </div>

        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-400">Global 24h Trading Volume</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xl font-mono font-semibold text-slate-100 tabular-nums">
              {formatCompactUsd(overview.global.total_volume_24h_usd)}
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {overview.global.active_cryptocurrencies.toLocaleString('en-US')} assets
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            24h spot liquidity across markets
          </div>
        </div>

        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-400">Solana Memecoin Cap (Tracked)</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xl font-mono font-semibold text-slate-100 tabular-nums">
              {formatCompactUsd(totalMemeCap)}
            </span>
            <span className="text-xs font-mono text-emerald-400 tabular-nums">
              {overview.solanaMemes.length} tokens
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            24h segment volume {formatCompactUsd(totalMemeVol)}
          </div>
        </div>

        <div
          onClick={() => solanaBenchmark && onSelectToken(solanaBenchmark.id)}
          className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4 hover:border-emerald-500/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Solana (SOL) Benchmark</span>
            <span className="text-xs text-emerald-400 font-medium">View details</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xl font-mono font-semibold text-slate-100 tabular-nums">
              {formatPrice(solanaBenchmark?.current_price)}
            </span>
            <DeltaValue value={solanaBenchmark?.price_change_percentage_24h} className="text-xs" />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Rank #{solanaBenchmark?.market_cap_rank ?? '—'} · Vol{' '}
            {formatCompactUsd(solanaBenchmark?.total_volume)}
          </div>
        </div>
      </section>

      {/* Main Focal Chart + Side Highlights */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-3">
          {/* Token Selector Bar for Chart */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {featuredTokens.map((token) => {
                const isActive = activeChartToken?.id === token.id;
                return (
                  <button
                    key={token.id}
                    type="button"
                    onClick={() => setChartTokenId(token.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                        : 'bg-[#0D131F] text-slate-300 border border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono uppercase">{token.symbol}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatPrice(token.current_price)}
                    </span>
                  </button>
                );
              })}
            </div>
            {activeChartToken && (
              <button
                type="button"
                onClick={() => onSelectToken(activeChartToken.id)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open {activeChartToken.symbol.toUpperCase()} analytics</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {activeChartToken && (
            <PriceChart
              tokenName={activeChartToken.name}
              tokenSymbol={activeChartToken.symbol}
              points={chartState.points}
              days={days}
              onDaysChange={setDays}
              loading={chartState.loading}
              source={chartState.source}
              sampleNotice={chartState.sampleNotice}
              height={320}
            />
          )}
        </div>

        {/* Right Side Panel: Trending + 24h Leaders/Laggards */}
        <div className="xl:col-span-4 bg-[#0D131F] border border-slate-800/80 rounded-xl divide-y divide-slate-800/80">
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-100">Trending on CoinGecko</h2>
              <button
                type="button"
                onClick={() => onNavigate('movers')}
                className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap cursor-pointer"
              >
                View all
              </button>
            </div>
            <div className="space-y-1">
              {overview.trending.slice(0, 4).map((coin) => (
                <button
                  key={coin.id}
                  type="button"
                  onClick={() => onSelectToken(coin.id)}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[#131B2B] transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TokenAvatar src={coin.thumb} name={coin.name} symbol={coin.symbol} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{coin.name}</div>
                      <div className="text-xs font-mono text-slate-400 uppercase">
                        {coin.symbol} {coin.market_cap_rank ? `· #${coin.market_cap_rank}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono text-slate-200 tabular-nums">
                      {coin.price_usd !== null ? formatPrice(coin.price_usd) : '—'}
                    </div>
                    <DeltaValue value={coin.price_change_24h} className="text-xs" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-100">24h Top Gainers</h2>
              <span className="text-xs text-slate-500">Solana Memes</span>
            </div>
            <div className="space-y-1">
              {topGainers.map((token) => (
                <button
                  key={token.id}
                  type="button"
                  onClick={() => onSelectToken(token.id)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#131B2B] transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                    <span className="text-xs font-medium text-slate-200 truncate">{token.name}</span>
                  </div>
                  <DeltaValue value={token.price_change_percentage_24h} className="text-xs shrink-0" />
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between mt-4 mb-2">
              <h2 className="text-sm font-semibold text-slate-100">24h Biggest Pullbacks</h2>
            </div>
            <div className="space-y-1">
              {topLosers.map((token) => (
                <button
                  key={token.id}
                  type="button"
                  onClick={() => onSelectToken(token.id)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#131B2B] transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                    <span className="text-xs font-medium text-slate-200 truncate">{token.name}</span>
                  </div>
                  <DeltaValue value={token.price_change_percentage_24h} className="text-xs shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Top Solana Memecoins Table */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Top Solana Memecoins by Market Cap
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any token row to inspect full metrics, interactive price history, and liquidity
              ratios · {overview.source === 'sample' ? 'Sample Snapshot' : 'Data by CoinGecko API'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Full Token Explorer</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                <th className="py-3 pl-5 pr-3 w-12">#</th>
                <th className="py-3 px-3">Token</th>
                <th className="py-3 px-3 text-right">Price</th>
                <th className="py-3 px-3 text-right">24h</th>
                <th className="py-3 px-3 text-right hidden sm:table-cell">7d</th>
                <th className="py-3 px-3 text-right hidden md:table-cell">24h Volume</th>
                <th className="py-3 px-3 text-right">Market Cap</th>
                <th className="py-3 px-3 text-right hidden lg:table-cell">7d Trend</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {overview.solanaMemes.slice(0, 10).map((token: MarketToken, idx: number) => {
                const isWatched = watchlistIds.includes(token.id);
                const isCompared = compareIds.includes(token.id);
                const trend7d =
                  token.price_change_percentage_7d_in_currency ??
                  token.price_change_percentage_24h ??
                  0;
                return (
                  <tr
                    key={token.id}
                    onClick={() => onSelectToken(token.id)}
                    className="hover:bg-[#131B2B]/70 transition-colors cursor-pointer group"
                  >
                    <td className="py-3 pl-5 pr-3 font-mono text-xs text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3 min-w-[160px]">
                        <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-100 group-hover:text-emerald-300 transition-colors truncate">
                            {token.name}
                          </div>
                          <div className="text-xs font-mono text-slate-400 uppercase">
                            {token.symbol}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-100 tabular-nums whitespace-nowrap">
                      {formatPrice(token.current_price)}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <DeltaValue value={token.price_change_percentage_24h} className="text-xs" />
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">
                      <DeltaValue
                        value={token.price_change_percentage_7d_in_currency}
                        className="text-xs"
                      />
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-300 tabular-nums hidden md:table-cell whitespace-nowrap">
                      {formatCompactUsd(token.total_volume)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                      {formatCompactUsd(token.market_cap)}
                    </td>
                    <td className="py-3 px-3 hidden lg:table-cell">
                      <div className="flex justify-end">
                        <SparklineSvg
                          prices={token.sparkline_in_7d?.price}
                          positive={trend7d >= 0}
                        />
                      </div>
                    </td>
                    <td
                      className="py-3 pl-3 pr-5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(token.id)}
                          aria-label={isWatched ? `Remove ${token.name} from watchlist` : `Add ${token.name} to watchlist`}
                          title={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isWatched
                              ? 'text-amber-400 bg-amber-400/10'
                              : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                          }`}
                        >
                          <Star className={`w-4 h-4 ${isWatched ? 'fill-amber-400' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCompare(token.id)}
                          aria-label={isCompared ? `Remove ${token.name} from comparison` : `Compare ${token.name}`}
                          title={isCompared ? 'Remove from compare' : 'Add to compare'}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isCompared
                              ? 'text-emerald-400 bg-emerald-500/15'
                              : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                          }`}
                        >
                          <GitCompareArrows className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
