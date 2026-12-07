import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartPoint, DataSourceKind } from '../types/market';
import {
  downsampleChartPoints,
  formatFullTimestamp,
  formatPrice,
  formatTimeLabel,
} from '../utils/formatters';

interface PriceChartProps {
  tokenName: string;
  tokenSymbol: string;
  points: ChartPoint[];
  days: number;
  onDaysChange: (days: number) => void;
  loading?: boolean;
  source: DataSourceKind;
  sampleNotice?: string;
  height?: number;
}

const TIMEFRAMES = [
  { label: '24H', value: 1 },
  { label: '7D', value: 7 },
  { label: '30D', value: 30 },
  { label: '90D', value: 90 },
];

export function PriceChart({
  tokenName,
  tokenSymbol,
  points,
  days,
  onDaysChange,
  loading = false,
  source,
  sampleNotice,
  height = 310,
}: PriceChartProps) {
  const chartData = downsampleChartPoints(points, 96);
  const firstPrice = chartData[0]?.price ?? 0;
  const lastPrice = chartData[chartData.length - 1]?.price ?? 0;
  const periodChange = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;
  const isUp = periodChange >= 0;
  const strokeColor = isUp ? '#10B981' : '#F43F5E';
  const gradientId = `priceGrad-${tokenSymbol.toLowerCase()}-${days}`;

  return (
    <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-slate-100">
              {tokenName} Price Action
            </h3>
            <span className="text-xs font-mono text-slate-400">
              {tokenSymbol.toUpperCase()} / USD
            </span>
          </div>
          <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
            <span>
              {days === 1 ? '24-hour' : `${days}-day`} window
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-mono tabular-nums font-medium ${
                isUp ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isUp ? '+' : ''}
              {periodChange.toFixed(2)}% in period
            </span>
            <span aria-hidden="true">·</span>
            <span className={source === 'sample' ? 'text-amber-400' : 'text-slate-400'}>
              {source === 'live' ? 'Data by CoinGecko API' : 'Sample Curve'}
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Chart timeframe"
          className="flex items-center gap-1 p-1 bg-[#070B12] border border-slate-800/80 rounded-lg"
        >
          {TIMEFRAMES.map((tf) => {
            const active = days === tf.value;
            return (
              <button
                key={tf.value}
                type="button"
                onClick={() => onDaysChange(tf.value)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>
      </div>

      {source === 'sample' && sampleNotice && (
        <div className="mb-4 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200/90">
          Sample Data Notice: {sampleNotice}
        </div>
      )}

      <div style={{ height }} className="w-full">
        {loading ? (
          <div className="w-full h-full rounded-lg bg-[#070B12]/70 border border-slate-800/50 flex items-center justify-center">
            <span className="text-xs font-mono text-slate-400">Loading chart history...</span>
          </div>
        ) : chartData.length === 0 ? (
          <div className="w-full h-full rounded-lg bg-[#070B12]/70 border border-slate-800/50 flex items-center justify-center">
            <span className="text-xs text-slate-400">No historical price points available.</span>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0.0} />
                </linearGradient>
              </defs>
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
                domain={['auto', 'auto']}
                tickFormatter={(val: number) => formatPrice(val)}
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
                width={82}
              />
              <Tooltip
                cursor={{ stroke: 'rgba(148, 163, 184, 0.25)', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0].payload as ChartPoint;
                  return (
                    <div className="bg-[#090E18] border border-slate-700/80 rounded-lg px-3 py-2 shadow-xl">
                      <div className="text-[11px] font-mono text-slate-400 mb-0.5">
                        {formatFullTimestamp(pt.timestamp)}
                      </div>
                      <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums">
                        {formatPrice(pt.price)}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="price"
                stroke={strokeColor}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
