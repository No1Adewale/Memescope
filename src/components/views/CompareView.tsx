import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, X } from 'lucide-react';
import type { MarketToken, TokenChartResponse } from '../../types/market';
import {
  formatCompactUsd,
  formatFullTimestamp,
  formatPrice,
  formatSupply,
  formatTimeLabel,
} from '../../utils/formatters';
import { DeltaValue } from '../DeltaValue';
import { TokenAvatar } from '../TokenAvatar';

interface CompareViewProps {
  allTokens: MarketToken[];
  compareIds: string[];
  onSetCompareIds: (ids: string[]) => void;
  onSelectToken: (id: string) => void;
}

const LINE_COLORS = ['#10B981', '#38BDF8', '#F59E0B'];

export function CompareView({
  allTokens,
  compareIds,
  onSetCompareIds,
  onSelectToken,
}: CompareViewProps) {
  const [days, setDays] = useState<number>(7);
  const [addTokenId, setAddTokenId] = useState<string>('');
  const [seriesMap, setSeriesMap] = useState<Record<string, TokenChartResponse>>({});
  const [loadingCharts, setLoadingCharts] = useState<boolean>(false);

  const selectedTokens = useMemo(
    () =>
      compareIds
        .map((id) => allTokens.find((t) => t.id === id))
        .filter((t): t is MarketToken => Boolean(t)),
    [compareIds, allTokens]
  );

  const availableToAdd = useMemo(
    () => allTokens.filter((t) => !compareIds.includes(t.id)),
    [allTokens, compareIds]
  );

  useEffect(() => {
    if (selectedTokens.length === 0) return;
    let cancelled = false;
    setLoadingCharts(true);

    Promise.all(
      selectedTokens.map((t) =>
        fetch(`/api/coins/${encodeURIComponent(t.id)}/chart?days=${days}`)
          .then(async (res) => {
            if (!res.ok) {
              throw new Error(`Chart endpoint returned HTTP ${res.status}`);
            }
            return (await res.json()) as TokenChartResponse;
          })
          .catch(() => null)
      )
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, TokenChartResponse> = {};
      results.forEach((res) => {
        if (res && res.id) {
          next[res.id] = res;
        }
      });
      setSeriesMap(next);
      setLoadingCharts(false);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedTokens, days]);

  // Normalize all selected curves to % change from start of window so micro-prices and $100+ coins share one axis
  const normalizedData = useMemo(() => {
    const valid = selectedTokens.filter((t) => (seriesMap[t.id]?.prices?.length ?? 0) >= 2);
    if (valid.length === 0) return [];

    const sampleCount = 60;
    const rows: Array<Record<string, number>> = [];

    for (let i = 0; i < sampleCount; i++) {
      const progress = i / (sampleCount - 1);
      const row: Record<string, number> = {};
      let refTs = 0;

      valid.forEach((token) => {
        const pts = seriesMap[token.id].prices;
        const basePrice = pts[0].price || 1;
        const idx = Math.min(pts.length - 1, Math.round(progress * (pts.length - 1)));
        const pt = pts[idx];
        if (!refTs) refTs = pt.timestamp;
        row[token.id] = Number((((pt.price - basePrice) / basePrice) * 100).toFixed(2));
      });

      row.timestamp = refTs;
      rows.push(row);
    }
    return rows;
  }, [selectedTokens, seriesMap]);

  const handleAdd = () => {
    if (!addTokenId || compareIds.length >= 3 || compareIds.includes(addTokenId)) return;
    onSetCompareIds([...compareIds, addTokenId]);
    setAddTokenId('');
  };

  const handleRemove = (id: string) => {
    onSetCompareIds(compareIds.filter((item) => item !== id));
  };

  return (
    <div className="space-y-6">
      {/* Token Picker Header */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Side-by-Side Cryptocurrency Comparison
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare up to 3 tokens on normalized percentage performance, liquidity, and valuation
            metrics · Data by CoinGecko API
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {compareIds.length < 3 && (
            <div className="flex items-center gap-2">
              <select
                value={addTokenId}
                onChange={(e) => setAddTokenId(e.target.value)}
                aria-label="Select token to add to comparison"
                className="bg-[#070B12] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/60 cursor-pointer"
              >
                <option value="">Select token to compare...</option>
                {availableToAdd.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.symbol.toUpperCase()})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAdd}
                disabled={!addTokenId}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="Comparison chart timeframe"
            className="flex items-center gap-1 p-1 bg-[#070B12] border border-slate-800 rounded-lg"
          >
            {[
              { label: '24H', value: 1 },
              { label: '7D', value: 7 },
              { label: '30D', value: 30 },
            ].map((tf) => (
              <button
                key={tf.value}
                type="button"
                onClick={() => setDays(tf.value)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                  days === tf.value
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Active Selected Token Strip */}
      {selectedTokens.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {selectedTokens.map((token, idx) => (
            <div
              key={token.id}
              className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => onSelectToken(token.id)}
                className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                  aria-hidden="true"
                />
                <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100 truncate">{token.name}</div>
                  <div className="text-xs font-mono text-slate-400">
                    <span className="uppercase">{token.symbol}</span> ·{' '}
                    <span className="tabular-nums">{formatPrice(token.current_price)}</span>
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleRemove(token.id)}
                aria-label={`Remove ${token.name} from comparison`}
                className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Normalized Comparison Chart */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-100">
            Normalized Return Comparison (% Change over {days === 1 ? '24 Hours' : `${days} Days`})
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            All assets start at 0.00% so low-unit-price memecoins and high-price tokens can be compared directly.
          </p>
        </div>

        <div className="h-80 w-full">
          {selectedTokens.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400">
              Select at least one token above to compare performance.
            </div>
          ) : loadingCharts ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-slate-400">
              Loading comparison curves...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={normalizedData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(148, 163, 184, 0.08)"
                />
                <XAxis
                  dataKey="timestamp"
                  tickFormatter={(ts: number) => formatTimeLabel(ts, days)}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={36}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${v}%`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const ts = payload[0]?.payload?.timestamp as number;
                    return (
                      <div className="bg-[#090E18] border border-slate-700/80 rounded-lg px-3 py-2.5 shadow-xl space-y-1">
                        <div className="text-[11px] font-mono text-slate-400">
                          {ts ? formatFullTimestamp(ts) : ''}
                        </div>
                        {payload.map((entry) => {
                          const val = Number(entry.value ?? 0);
                          return (
                            <div
                              key={String(entry.dataKey)}
                              className="flex items-center justify-between gap-4 text-xs font-mono tabular-nums"
                            >
                              <span style={{ color: entry.color }}>{entry.name}</span>
                              <span className={val >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {val >= 0 ? '+' : ''}
                                {val.toFixed(2)}%
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono', paddingTop: '8px' }}
                />
                {selectedTokens.map((token, idx) => (
                  <Line
                    key={token.id}
                    type="monotone"
                    dataKey={token.id}
                    name={token.symbol.toUpperCase()}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Side-by-Side Comparison Matrix */}
      {selectedTokens.length > 0 && (
        <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-100">Fundamental Metrics Matrix</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 pl-5 pr-4">Metric</th>
                  {selectedTokens.map((t) => (
                    <th key={t.id} className="py-3 px-4 text-right font-mono uppercase text-slate-200">
                      {t.name} ({t.symbol})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">Current Price</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right font-mono text-slate-100 tabular-nums">
                      {formatPrice(t.current_price)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">Market Cap</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right font-mono text-slate-100 tabular-nums">
                      {formatCompactUsd(t.market_cap)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">24h Trading Volume</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right font-mono text-slate-200 tabular-nums">
                      {formatCompactUsd(t.total_volume)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">Vol / MCap Liquidity</td>
                  {selectedTokens.map((t) => {
                    const ratio = t.market_cap > 0 ? (t.total_volume / t.market_cap) * 100 : 0;
                    return (
                      <td key={t.id} className="py-3 px-4 text-right font-mono text-emerald-300 tabular-nums">
                        {ratio.toFixed(1)}%
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">24h Change</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right">
                      <DeltaValue value={t.price_change_percentage_24h} className="text-xs" />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">7d Change</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right">
                      <DeltaValue value={t.price_change_percentage_7d_in_currency} className="text-xs" />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">Circulating Supply</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                      {formatSupply(t.circulating_supply)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">Fully Diluted Valuation</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                      {formatCompactUsd(t.fully_diluted_valuation)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pl-5 pr-4 text-xs text-slate-400">Distance from ATH</td>
                  {selectedTokens.map((t) => (
                    <td key={t.id} className="py-3 px-4 text-right font-mono text-rose-400 tabular-nums">
                      {t.ath_change_percentage !== null
                        ? `${t.ath_change_percentage.toFixed(1)}%`
                        : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
