import { GitCompareArrows, Star, Trash2 } from 'lucide-react';
import type { MarketToken } from '../../types/market';
import { formatCompactUsd, formatPrice } from '../../utils/formatters';
import { DeltaValue } from '../DeltaValue';
import { SparklineSvg } from '../SparklineSvg';
import { TokenAvatar } from '../TokenAvatar';

interface WatchlistViewProps {
  watchlistIds: string[];
  allTokens: MarketToken[];
  compareIds: string[];
  onToggleWatchlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onSelectToken: (id: string) => void;
  onExplore: () => void;
}

export function WatchlistView({
  watchlistIds,
  allTokens,
  compareIds,
  onToggleWatchlist,
  onToggleCompare,
  onSelectToken,
  onExplore,
}: WatchlistViewProps) {
  const watchedTokens = watchlistIds
    .map((id) => allTokens.find((t) => t.id === id))
    .filter((t): t is MarketToken => Boolean(t));

  if (watchedTokens.length === 0) {
    return (
      <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-12 text-center max-w-2xl mx-auto">
        <div className="w-11 h-11 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto mb-4">
          <Star className="w-5 h-5 text-emerald-400" />
        </div>
        <h2 className="text-lg font-semibold text-slate-100">Your Watchlist is Empty</h2>
        <p className="text-sm text-slate-400 mt-2 max-w-md mx-auto">
          Star any Solana memecoin or major benchmark across the dashboard or explorer to track its
          price, 24h performance, and liquidity in one place.
        </p>
        <button
          type="button"
          onClick={onExplore}
          className="mt-6 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg transition-colors cursor-pointer"
        >
          Explore Tokens
        </button>
      </div>
    );
  }

  const combinedCap = watchedTokens.reduce((acc, t) => acc + (t.market_cap || 0), 0);
  const combinedVol = watchedTokens.reduce((acc, t) => acc + (t.total_volume || 0), 0);
  const topPerformer = [...watchedTokens].sort(
    (a, b) => (b.price_change_percentage_24h ?? 0) - (a.price_change_percentage_24h ?? 0)
  )[0];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Watched Assets</div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-slate-100 tabular-nums">
            {watchedTokens.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Saved locally in your browser</div>
        </div>
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Combined Market Cap</div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-slate-100 tabular-nums">
            {formatCompactUsd(combinedCap)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            24h volume {formatCompactUsd(combinedVol)}
          </div>
        </div>
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Top 24h Watchlist Mover</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold text-slate-100 truncate">
              {topPerformer?.name ?? '—'}
            </span>
            <DeltaValue value={topPerformer?.price_change_percentage_24h} className="text-xs" />
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 uppercase">
            {topPerformer?.symbol ?? ''}
          </div>
        </div>
      </div>

      <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-100">Personal Watchlist</h2>
          <button
            type="button"
            onClick={onExplore}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
          >
            + Add more tokens
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                <th className="py-3 pl-5 pr-3">Token</th>
                <th className="py-3 px-3 text-right">Price</th>
                <th className="py-3 px-3 text-right">24h %</th>
                <th className="py-3 px-3 text-right hidden md:table-cell">24h Volume</th>
                <th className="py-3 px-3 text-right">Market Cap</th>
                <th className="py-3 px-3 text-right hidden lg:table-cell">7d Trend</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {watchedTokens.map((token) => {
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
                    <td className="py-3 pl-5 pr-3">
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
                          onClick={() => onToggleCompare(token.id)}
                          title="Compare token"
                          aria-label={`Compare ${token.name}`}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isCompared
                              ? 'text-emerald-400 bg-emerald-500/15'
                              : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                          }`}
                        >
                          <GitCompareArrows className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(token.id)}
                          title="Remove from watchlist"
                          aria-label={`Remove ${token.name} from watchlist`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
