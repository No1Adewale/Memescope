import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, GitCompareArrows, Search, Star, X } from 'lucide-react';
import type { MarketToken, SearchResultToken } from '../../types/market';
import { formatCompactUsd, formatPrice } from '../../utils/formatters';
import { DeltaValue } from '../DeltaValue';
import { SparklineSvg } from '../SparklineSvg';
import { TokenAvatar } from '../TokenAvatar';

interface TokenExplorerViewProps {
  tokens: MarketToken[];
  watchlistIds: string[];
  compareIds: string[];
  onToggleWatchlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onSelectToken: (id: string) => void;
}

type CategoryFilter = 'all' | 'solana-meme' | 'major';
type SortKey = 'market_cap' | 'price_change_24h' | 'total_volume' | 'current_price';

export function TokenExplorerView({
  tokens,
  watchlistIds,
  compareIds,
  onToggleWatchlist,
  onToggleCompare,
  onSelectToken,
}: TokenExplorerViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('market_cap');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [remoteResults, setRemoteResults] = useState<SearchResultToken[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteResults([]);
      setSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);
    const timer = setTimeout(() => {
      fetch(`/api/market/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => res.json() as Promise<{ results?: SearchResultToken[] }>)
        .then((data) => {
          if (cancelled) return;
          setRemoteResults(data.results ?? []);
          setSearchingRemote(false);
        })
        .catch(() => {
          if (cancelled) return;
          setSearchingRemote(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const filteredTokens = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tokens.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.symbol.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      let aVal = 0;
      let bVal = 0;
      if (sortBy === 'market_cap') {
        aVal = a.market_cap ?? 0;
        bVal = b.market_cap ?? 0;
      } else if (sortBy === 'price_change_24h') {
        aVal = a.price_change_percentage_24h ?? 0;
        bVal = b.price_change_percentage_24h ?? 0;
      } else if (sortBy === 'total_volume') {
        aVal = a.total_volume ?? 0;
        bVal = b.total_volume ?? 0;
      } else {
        aVal = a.current_price ?? 0;
        bVal = b.current_price ?? 0;
      }
      return sortDir === 'desc' ? bVal - aVal : aVal - bVal;
    });

    return list;
  }, [tokens, category, query, sortBy, sortDir]);

  const loadedIds = useMemo(() => new Set(tokens.map((t) => t.id)), [tokens]);
  const extraRemoteResults = useMemo(
    () => remoteResults.filter((r) => !loadedIds.has(r.id)),
    [remoteResults, loadedIds]
  );

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-xl">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Solana memecoins or any CoinGecko asset (e.g., BONK, WIF, PEPE)..."
            aria-label="Search cryptocurrency tokens"
            className="w-full pl-10 pr-9 py-2.5 bg-[#070B12] border border-slate-800 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Token category filter"
            className="flex items-center gap-1 p-1 bg-[#070B12] border border-slate-800 rounded-lg"
          >
            {(
              [
                { key: 'all', label: 'All Assets' },
                { key: 'solana-meme', label: 'Solana Memes' },
                { key: 'major', label: 'Benchmarks' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setCategory(item.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === item.key
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="explorer-sort" className="text-xs text-slate-400 whitespace-nowrap">
              Sort by
            </label>
            <select
              id="explorer-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="bg-[#070B12] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/60 cursor-pointer"
            >
              <option value="market_cap">Market Cap</option>
              <option value="price_change_24h">24h Performance</option>
              <option value="total_volume">24h Volume</option>
              <option value="current_price">Unit Price</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              title={sortDir === 'desc' ? 'Descending order' : 'Ascending order'}
              aria-label="Toggle sort direction"
              className="p-2 bg-[#070B12] border border-slate-800 rounded-lg text-slate-300 hover:text-emerald-300 hover:border-slate-700 transition-colors cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Loaded Tokens Table */}
      <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <span>
            Showing <strong className="text-slate-200 font-mono">{filteredTokens.length}</strong>{' '}
            tracked markets
          </span>
          <span>Data by CoinGecko API · Click any row for analytics</span>
        </div>

        {filteredTokens.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-300">
              No tracked Solana memecoins matched &ldquo;{query}&rdquo;.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Check the global CoinGecko directory matches below or clear your filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 pl-5 pr-3">Token</th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('current_price')}
                      className="hover:text-slate-200 cursor-pointer"
                    >
                      Price
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('price_change_24h')}
                      className="hover:text-slate-200 cursor-pointer"
                    >
                      24h %
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">7d %</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort('total_volume')}
                      className="hover:text-slate-200 cursor-pointer"
                    >
                      24h Volume
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('market_cap')}
                      className="hover:text-slate-200 cursor-pointer"
                    >
                      Market Cap
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right hidden lg:table-cell">7d Trend</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {filteredTokens.map((token) => {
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
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-3 min-w-[165px]">
                          <TokenAvatar src={token.image} name={token.name} symbol={token.symbol} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-100 group-hover:text-emerald-300 transition-colors truncate">
                              {token.name}
                            </div>
                            <div className="text-xs font-mono text-slate-400">
                              <span className="uppercase">{token.symbol}</span>
                              {token.market_cap_rank ? ` · #${token.market_cap_rank}` : ''}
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
                            aria-label={isCompared ? `Remove ${token.name} from compare` : `Compare ${token.name}`}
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
        )}
      </div>

      {/* Global CoinGecko Search Directory Results */}
      {query.trim().length >= 2 && (
        <div className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-100">
              Global CoinGecko Directory Matches
            </h3>
            {searchingRemote && (
              <span className="text-xs font-mono text-slate-400">Searching CoinGecko...</span>
            )}
          </div>
          {extraRemoteResults.length === 0 && !searchingRemote ? (
            <p className="text-xs text-slate-500">
              No additional global CoinGecko assets outside the tracked Solana list.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {extraRemoteResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectToken(item.id)}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#070B12] border border-slate-800/80 hover:border-emerald-500/40 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TokenAvatar src={item.thumb} name={item.name} symbol={item.symbol} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{item.name}</div>
                      <div className="text-xs font-mono text-slate-400 uppercase">
                        {item.symbol}
                        {item.market_cap_rank ? ` · Rank #${item.market_cap_rank}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs text-emerald-400 font-medium shrink-0">Inspect</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
