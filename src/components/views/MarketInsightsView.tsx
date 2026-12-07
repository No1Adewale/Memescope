import { useMemo, useState } from 'react';
import { BookOpen, Calculator, Compass, ShieldAlert } from 'lucide-react';
import type { MarketToken } from '../../types/market';
import { formatCompactUsd, formatPrice } from '../../utils/formatters';

interface MarketInsightsViewProps {
  solanaMemes: MarketToken[];
  benchmarks: MarketToken[];
  onSelectToken: (id: string) => void;
}

export function MarketInsightsView({
  solanaMemes,
  benchmarks,
  onSelectToken,
}: MarketInsightsViewProps) {
  const [tokenAId, setTokenAId] = useState<string>(solanaMemes[2]?.id ?? solanaMemes[0]?.id ?? '');
  const [tokenBId, setTokenBId] = useState<string>(solanaMemes[0]?.id ?? '');

  const greenCount = solanaMemes.filter((t) => (t.price_change_percentage_24h ?? 0) > 0).length;
  const redCount = solanaMemes.length - greenCount;
  const avg24h =
    solanaMemes.length > 0
      ? solanaMemes.reduce((acc, t) => acc + (t.price_change_percentage_24h ?? 0), 0) /
        solanaMemes.length
      : 0;

  const mostLiquid = useMemo(() => {
    return [...solanaMemes]
      .filter((t) => t.market_cap > 0)
      .sort((a, b) => b.total_volume / b.market_cap - a.total_volume / a.market_cap)[0];
  }, [solanaMemes]);

  const solToken = benchmarks.find((b) => b.id === 'solana');

  const tokenA = solanaMemes.find((t) => t.id === tokenAId) ?? solanaMemes[0];
  const tokenB = solanaMemes.find((t) => t.id === tokenBId) ?? solanaMemes[1] ?? solanaMemes[0];

  const projectedPrice =
    tokenA && tokenB && tokenA.market_cap > 0
      ? tokenA.current_price * (tokenB.market_cap / tokenA.market_cap)
      : null;
  const multiplier =
    tokenA && tokenB && tokenA.market_cap > 0 ? tokenB.market_cap / tokenA.market_cap : null;

  return (
    <div className="space-y-6">
      {/* Live Market Breadth Digest */}
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Compass className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-100">
            Today&rsquo;s Solana Memecoin Market Pulse
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-sm">
          <div className="p-4 rounded-lg bg-[#070B12] border border-slate-800/80">
            <div className="text-xs text-slate-400">24h Market Breadth</div>
            <div className="mt-1.5 text-lg font-mono font-semibold text-slate-100 tabular-nums">
              {greenCount} Advancing · {redCount} Declining
            </div>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              Average 24h move across tracked Solana memecoins is{' '}
              <span
                className={`font-mono ${avg24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}
              >
                {avg24h >= 0 ? '+' : ''}
                {avg24h.toFixed(2)}%
              </span>
              {solToken
                ? `, compared to Solana (SOL) at ${(solToken.price_change_percentage_24h ?? 0) >= 0 ? '+' : ''}${(solToken.price_change_percentage_24h ?? 0).toFixed(2)}%.`
                : '.'}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#070B12] border border-slate-800/80">
            <div className="text-xs text-slate-400">Highest Liquidity Turnover</div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <button
                type="button"
                onClick={() => mostLiquid && onSelectToken(mostLiquid.id)}
                className="text-lg font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer truncate"
              >
                {mostLiquid?.name ?? '—'}
              </button>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                {mostLiquid && mostLiquid.market_cap > 0
                  ? `${((mostLiquid.total_volume / mostLiquid.market_cap) * 100).toFixed(1)}% ratio`
                  : '—'}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              High 24h trading volume relative to market cap signals active order books and lower
              price slippage on decentralized and centralized venues.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#070B12] border border-slate-800/80">
            <div className="text-xs text-slate-400">Beta Sensitivity to SOL</div>
            <div className="mt-1.5 text-lg font-semibold text-slate-100">High Volatility Asset Class</div>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              Solana memecoins typically amplify SOL&rsquo;s daily percentage moves by 2× to 4× in
              both directions. Size positions accordingly and verify liquidity before trading.
            </p>
          </div>
        </div>
      </section>

      {/* Beginner Market Cap Equivalence Calculator */}
      {tokenA && tokenB && (
        <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <Calculator className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-100">
              Market Cap Perspective Calculator
            </h2>
          </div>
          <p className="text-xs text-slate-400 mb-4">
            Beginners often compare unit prices ($0.00003 vs $2.18), which is misleading because
            token supplies differ. Compare valuations by market cap instead.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div>
              <label htmlFor="calc-token-a" className="block text-xs text-slate-400 mb-1.5">
                If this token...
              </label>
              <select
                id="calc-token-a"
                value={tokenA.id}
                onChange={(e) => setTokenAId(e.target.value)}
                className="w-full bg-[#070B12] border border-slate-800 rounded-lg px-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500/60 cursor-pointer"
              >
                {solanaMemes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.symbol.toUpperCase()}) — {formatCompactUsd(t.market_cap)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="calc-token-b" className="block text-xs text-slate-400 mb-1.5">
                ...reached the market cap of
              </label>
              <select
                id="calc-token-b"
                value={tokenB.id}
                onChange={(e) => setTokenBId(e.target.value)}
                className="w-full bg-[#070B12] border border-slate-800 rounded-lg px-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500/60 cursor-pointer"
              >
                {[...solanaMemes, ...benchmarks].map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.symbol.toUpperCase()}) — {formatCompactUsd(t.market_cap)}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-4 rounded-lg bg-[#070B12] border border-emerald-500/25">
              <div className="text-xs text-slate-400">
                Implied {tokenA.symbol.toUpperCase()} Price
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-xl font-mono font-semibold text-emerald-300 tabular-nums">
                  {formatPrice(projectedPrice)}
                </span>
                {multiplier !== null && (
                  <span className="text-xs font-mono text-slate-300 tabular-nums">
                    {multiplier.toFixed(2)}× current
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Educational Concept Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <article className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <BookOpen className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              1. Market Cap vs. Unit Price
            </h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            A token trading at $0.00003 with 75 trillion coins in circulation has a larger market
            valuation than a token trading at $2.00 with 500 million coins. Always evaluate{' '}
            <strong className="text-slate-200">Market Cap = Price × Circulating Supply</strong>{' '}
            before assuming a coin looks &ldquo;cheap.&rdquo;
          </p>
        </article>

        <article className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <BookOpen className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              2. Volume / Market Cap Ratio (Liquidity)
            </h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            This ratio measures how much of a token&rsquo;s total value changes hands every 24 hours.
            Healthy, actively traded Solana memecoins often sit between 10% and 50%. Very low
            turnover (&lt;2%) can mean thin order books and higher slippage.
          </p>
        </article>

        <article className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <BookOpen className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              3. Fully Diluted Valuation (FDV)
            </h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            FDV calculates market value if every locked or unvested token were circulating today.
            Most established memecoins have 100% of supply circulating (Market Cap ≈ FDV). A wide
            gap between Market Cap and FDV signals future supply unlocks.
          </p>
        </article>

        <article className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              4. Managing Volatility &amp; Verification
            </h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Double-check the exact Solana mint address on token detail pages to avoid lookalike
            impersonation tokens. MemeScope surfaces market telemetry for research and education—never
            treat short-term momentum spikes as guaranteed trends.
          </p>
        </article>
      </section>
    </div>
  );
}
