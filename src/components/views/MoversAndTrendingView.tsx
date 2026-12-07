import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Flame, TrendingDown, TrendingUp } from 'lucide-react';
import type { MarketToken, TrendingCoin } from '../../types/market';
import { formatCompactUsd, formatPrice } from '../../utils/formatters';
import { DeltaValue } from '../DeltaValue';
import { TokenAvatar } from '../TokenAvatar';

interface MoversAndTrendingViewProps {
  solanaMemes: MarketToken[];
  trending: TrendingCoin[];
  onSelectToken: (id: string) => void;
}

export function MoversAndTrendingView({
  solanaMemes,
  trending,
  onSelectToken,
}: MoversAndTrendingViewProps) {
  const sorted = [...solanaMemes].sort(
    (a, b) => (b.price_change_percentage_24h ?? 0) - (a.price_change_percentage_24h ?? 0)
  );
  const gainers = sorted.filter((t) => (t.price_change_percentage_24h ?? 0) >= 0).slice(0, 6);
  const losers = [...sorted]
    .filter((t) => (t.price_change_percentage_24h ?? 0) < 0)
    .reverse()
    .slice(0, 6);

  const barChartData = [
    ...gainers.slice(0, 4),
    ...losers.slice(0, 4).reverse(),
  ].map((t) => ({
    symbol: t.symbol.toUpperCase(),
    name: t.name,
    change: Number((t.price_change_percentage_24h ?? 0).toFixed(2)),
    id: t.id,
  }));

  return (
    <div className="space-y-6">
      {/* Trending Coins Grid */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-100">
              Trending on CoinGecko (24h Search Velocity)
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Data by CoinGecko API · Click any asset to inspect
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {trending.map((coin, index) => (
            <button
              key={coin.id}
              type="button"
              onClick={() => onSelectToken(coin.id)}
              className="p-3.5 rounded-xl bg-[#070B12] border border-slate-800/80 hover:border-emerald-500/40 transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-mono text-slate-500">#{index + 1} Trending</span>
                {coin.market_cap_rank && (
                  <span className="text-xs font-mono text-slate-400">Rank #{coin.market_cap_rank}</span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <TokenAvatar src={coin.thumb} name={coin.name} symbol={coin.symbol} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100 truncate">{coin.name}</div>
                  <div className="text-xs font-mono text-slate-400 uppercase">{coin.symbol}</div>
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-slate-200 tabular-nums">
                  {coin.price_usd !== null ? formatPrice(coin.price_usd) : '—'}
                </span>
                <DeltaValue value={coin.price_change_24h} className="text-xs" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 24h Momentum Distribution Chart */}
      {barChartData.length > 0 && (
        <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Solana Memecoin 24h Performance Spread
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Comparing top daily advancers against steepest pullbacks across tracked Solana memecoins.
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(148, 163, 184, 0.08)"
                />
                <XAxis
                  dataKey="symbol"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const item = payload[0].payload as { name: string; symbol: string; change: number };
                    return (
                      <div className="bg-[#090E18] border border-slate-700/80 rounded-lg px-3 py-2 shadow-xl">
                        <div className="text-xs font-medium text-slate-200">
                          {item.name} ({item.symbol})
                        </div>
                        <div
                          className={`text-sm font-mono font-semibold tabular-nums ${
                            item.change >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {item.change >= 0 ? '+' : ''}
                          {item.change}%
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="change" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {barChartData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.change >= 0 ? '#10B981' : '#F43F5E'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Top Gainers & Top Losers Split */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">Top 24h Gainers</h3>
            </div>
            <span className="text-xs text-slate-400">Solana Memes</span>
          </div>
          {gainers.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">
              No positive 24h gainers in the current market window.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/60">
              {gainers.map((token) => (
                <button
                  key={token.id}
                  type="button"
                  onClick={() => onSelectToken(token.id)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#131B2B]/70 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{token.name}</div>
                      <div className="text-xs font-mono text-slate-400">
                        <span className="uppercase">{token.symbol}</span> · Vol{' '}
                        {formatCompactUsd(token.total_volume)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono text-slate-100 tabular-nums">
                      {formatPrice(token.current_price)}
                    </div>
                    <DeltaValue value={token.price_change_percentage_24h} className="text-xs" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-rose-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">Top 24h Losers</h3>
            </div>
            <span className="text-xs text-slate-400">Solana Memes</span>
          </div>
          {losers.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">
              No negative 24h movers in the current market window.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/60">
              {losers.map((token) => (
                <button
                  key={token.id}
                  type="button"
                  onClick={() => onSelectToken(token.id)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#131B2B]/70 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{token.name}</div>
                      <div className="text-xs font-mono text-slate-400">
                        <span className="uppercase">{token.symbol}</span> · Vol{' '}
                        {formatCompactUsd(token.total_volume)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono text-slate-100 tabular-nums">
                      {formatPrice(token.current_price)}
                    </div>
                    <DeltaValue value={token.price_change_percentage_24h} className="text-xs" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
