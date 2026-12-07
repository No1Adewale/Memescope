import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Compass,
  Flame,
  GitCompareArrows,
  LayoutDashboard,
  Lightbulb,
  Menu,
  RefreshCw,
  Search,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { DashboardOverview } from './components/views/DashboardOverview';
import { TokenExplorerView } from './components/views/TokenExplorerView';
import { MoversAndTrendingView } from './components/views/MoversAndTrendingView';
import { TokenDetailView } from './components/views/TokenDetailView';
import { WatchlistView } from './components/views/WatchlistView';
import { CompareView } from './components/views/CompareView';
import { MarketInsightsView } from './components/views/MarketInsightsView';
import { SwapView } from './components/views/SwapView';
import { PhantomWalletButton } from './components/PhantomWalletButton';
import { WalletHoldingsSection } from './components/WalletHoldingsSection';
import { usePhantomWallet } from './hooks/usePhantomWallet';
import type { MarketOverviewResponse, MarketToken } from './types/market';

type NavTab =
  | 'overview'
  | 'explorer'
  | 'movers'
  | 'watchlist'
  | 'compare'
  | 'wallet'
  | 'swap'
  | 'insights';

const WATCHLIST_STORAGE_KEY = 'memescope_watchlist_v1';
const COMPARE_STORAGE_KEY = 'memescope_compare_v1';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Explorer', icon: Search },
  { id: 'movers', label: 'Trending & Movers', icon: Flame },
  { id: 'watchlist', label: 'Watchlist', icon: Star },
  { id: 'compare', label: 'Compare', icon: GitCompareArrows },
  { id: 'wallet', label: 'Wallet Holdings', icon: Wallet },
  { id: 'swap', label: 'MemeScope Swap', icon: ArrowLeftRight },
  { id: 'insights', label: 'Market Insights', icon: Lightbulb },
];

const TAB_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  overview: {
    title: 'Solana Memecoin Market Overview',
    subtitle: 'Market capitalization, trading volume, and live Solana ecosystem benchmarks.',
  },
  explorer: {
    title: 'Token Explorer',
    subtitle: 'Search, filter, and sort Solana memecoins and global CoinGecko assets.',
  },
  movers: {
    title: 'Trending & Top Movers',
    subtitle: '24-hour search momentum, leading gainers, and steepest pullbacks.',
  },
  watchlist: {
    title: 'Personal Watchlist',
    subtitle: 'Track your saved tokens and monitor combined liquidity metrics.',
  },
  compare: {
    title: 'Cryptocurrency Comparison',
    subtitle: 'Normalize price action and compare fundamentals across up to three tokens.',
  },
  wallet: {
    title: 'Solana Portfolio Intelligence',
    subtitle: 'Connected Phantom SOL balance, SPL token holdings, and CoinGecko USD valuation.',
  },
  swap: {
    title: 'MemeScope Swap',
    subtitle: 'Explore token routes, preview live quotes and execute swaps securely with Phantom using Jupiter Swap API v2.',
  },
  insights: {
    title: 'Beginner-Friendly Market Insights',
    subtitle: 'Plain-English valuation guides and real-time market breadth context.',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const wallet = usePhantomWallet();

  const [overview, setOverview] = useState<MarketOverviewResponse | null>(null);
  const [extraTokens, setExtraTokens] = useState<Record<string, MarketToken>>({});
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [watchlistIds, setWatchlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.map(String);
      }
    } catch {
      // ignore storage failure
    }
    return ['bonk', 'dogwifcoin', 'solana'];
  });

  const [compareIds, setCompareIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(COMPARE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 3).map(String);
      }
    } catch {
      // ignore storage failure
    }
    return ['bonk', 'dogwifcoin'];
  });

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlistIds));
    } catch {
      // ignore
    }
  }, [watchlistIds]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(compareIds));
    } catch {
      // ignore
    }
  }, [compareIds]);

  const fetchOverview = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoadingOverview(true);
    }
    setLoadError(null);

    try {
      const res = await fetch(
        isManualRefresh ? '/api/market/refresh' : '/api/market/overview',
        { method: isManualRefresh ? 'POST' : 'GET' }
      );
      if (!res.ok) {
        throw new Error(`Market service returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as MarketOverviewResponse;
      setOverview(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to fetch market data.');
    } finally {
      setLoadingOverview(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview(false);
  }, [fetchOverview]);

  const allTokens = useMemo(() => {
    const seen = new Set<string>();
    const combined = [
      ...(overview?.solanaMemes ?? []),
      ...(overview?.benchmarks ?? []),
      ...Object.values(extraTokens),
    ];
    return combined.filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [overview, extraTokens]);

  const handleTokenLoaded = useCallback((token: MarketToken) => {
    setExtraTokens((prev) => ({ ...prev, [token.id]: token }));
  }, []);

  const toggleWatchlist = useCallback((id: string) => {
    setWatchlistIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const toggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }, []);

  const handleSelectToken = useCallback((id: string) => {
    setSelectedTokenId(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavClick = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    setSelectedTokenId(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const selectedCachedToken = useMemo(
    () => allTokens.find((t) => t.id === selectedTokenId),
    [allTokens, selectedTokenId]
  );

  const fetchedTimeLabel = overview?.fetchedAt
    ? new Date(overview.fetchedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0A0F1A] border-r border-slate-800/80 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-800/80">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 28 28"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="1"
                y="1"
                width="26"
                height="26"
                rx="7"
                fill="#0D1626"
                stroke="#10B981"
                strokeOpacity="0.45"
                strokeWidth="1.5"
              />
              <circle cx="14" cy="14" r="6.5" stroke="#10B981" strokeWidth="1.6" />
              <path
                d="M14 5.5V8.5M14 19.5V22.5M5.5 14H8.5M19.5 14H22.5"
                stroke="#34D399"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="14" cy="14" r="2" fill="#34D399" />
            </svg>
            <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
              MemeScope
            </span>
          </button>
        </div>

        <nav aria-label="Primary Sidebar" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id && !selectedTokenId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-[#11192A] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'watchlist' && (
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {watchlistIds.length}
                  </span>
                )}
                {item.id === 'compare' && (
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {compareIds.length}/3
                  </span>
                )}
                {item.id === 'wallet' && wallet.isConnected && (
                  <span className="text-xs font-mono text-emerald-400 tabular-nums">
                    {wallet.nonZeroTokenCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
          <div className="font-medium text-slate-300">Market Data</div>
          <div className="flex items-center justify-between gap-2">
            <span>
              {overview?.source === 'sample' ? 'Sample Snapshot' : 'Data by CoinGecko API'}
            </span>
            {fetchedTimeLabel && (
              <span className="font-mono text-slate-500 tabular-nums">{fetchedTimeLabel}</span>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0A0F1A] border-r border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
              <span className="font-display text-lg font-bold text-slate-100">MemeScope</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Sidebar" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id && !selectedTokenId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                        : 'text-slate-300 hover:bg-[#11192A] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'watchlist' && (
                      <span className="text-xs font-mono text-slate-400">{watchlistIds.length}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/80 bg-[#070B12]/95 sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-400 truncate">
                MemeScope <span aria-hidden="true">/</span>{' '}
                <span className="text-slate-200">
                  {selectedTokenId ? 'Token Details' : NAV_ITEMS.find((i) => i.id === activeTab)?.label}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span
              title={
                overview?.source === 'sample'
                  ? 'Sample Snapshot · Offline Mode'
                  : `Live Data by CoinGecko API${fetchedTimeLabel ? ` · Updated ${fetchedTimeLabel}` : ''}`
              }
              aria-label={
                overview?.source === 'sample'
                  ? 'Data source: Sample Snapshot (Offline Mode)'
                  : `Data source: Live CoinGecko API${fetchedTimeLabel ? `, updated ${fetchedTimeLabel}` : ''}`
              }
              className={`inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap ${
                overview?.source === 'sample' ? 'text-amber-400' : 'text-slate-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  overview?.source === 'sample' ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
                aria-hidden="true"
              />
              <span className="md:hidden text-[11px]">
                {overview?.source === 'sample' ? 'Sample' : 'CoinGecko'}
              </span>
              <span className="hidden md:inline">
                {overview?.source === 'sample'
                  ? 'Sample Snapshot · Offline Mode'
                  : `Data by CoinGecko API${fetchedTimeLabel ? ` · ${fetchedTimeLabel}` : ''}`}
              </span>
            </span>

            <button
              type="button"
              onClick={() => fetchOverview(true)}
              disabled={refreshing}
              aria-label="Refresh market data"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0D131F] border border-slate-800 rounded-lg hover:border-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('compare')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0D131F] border border-slate-800 hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Compare ({compareIds.length})</span>
            </button>

            <PhantomWalletButton
              wallet={wallet}
              onOpenHoldings={() => handleNavClick('wallet')}
            />
          </div>
        </header>

        {/* Viewport Container */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto space-y-6">
          {/* Non-blocking manual refresh error banner when previous overview data is preserved */}
          {loadError && overview && (
            <div
              role="alert"
              className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-200"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong className="font-semibold text-rose-300">Refresh Failed: </strong>
                  <span>{loadError} Showing previously loaded market data.</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fetchOverview(true)}
                  disabled={refreshing}
                  className="px-3 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 text-rose-100 font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  {refreshing ? 'Retrying...' : 'Retry'}
                </button>
                <button
                  type="button"
                  onClick={() => setLoadError(null)}
                  aria-label="Dismiss refresh error"
                  className="p-1 text-rose-300/80 hover:text-rose-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Transparent Data Provenance / Partial Failure Notice */}
          {overview && (overview.source === 'sample' || Boolean(overview.sampleNotice)) && (
            <div
              role="status"
              className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200"
            >
              <div>
                <strong className="font-semibold text-amber-300">
                  {overview.source === 'sample' ? 'Sample Data Active: ' : 'Partial CoinGecko Notice: '}
                </strong>
                <span>{overview.sampleNotice ?? 'Some market metrics are temporarily unavailable.'}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchOverview(true)}
                disabled={refreshing}
                className="px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 text-amber-100 font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {overview.source === 'sample' ? 'Retry Live CoinGecko' : 'Retry Refresh'}
              </button>
            </div>
          )}

          {/* Page Heading when not inside a Token Detail view */}
          {!selectedTokenId && (
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100 text-balance">
                  {TAB_TITLES[activeTab].title}
                </h1>
                <p className="text-sm text-slate-400 mt-1">{TAB_TITLES[activeTab].subtitle}</p>
              </div>
              {activeTab === 'overview' && (
                <button
                  type="button"
                  onClick={() => handleNavClick('insights')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 self-start sm:self-auto cursor-pointer whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>New to memecoin metrics? Read Insights</span>
                </button>
              )}
            </div>
          )}

          {/* Loading / Error / Active View */}
          {loadingOverview && !overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 bg-[#0D131F] border border-slate-800/80 rounded-xl p-4 animate-pulse"
                />
              ))}
            </div>
          ) : loadError && !overview ? (
            <div className="bg-[#0D131F] border border-rose-500/30 rounded-xl p-8 text-center">
              <h2 className="text-base font-semibold text-slate-100">Market Data Unavailable</h2>
              <p className="text-xs text-slate-400 mt-1">{loadError}</p>
              <button
                type="button"
                onClick={() => fetchOverview(false)}
                className="mt-4 px-4 py-2 text-xs font-semibold bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 cursor-pointer"
              >
                Try Again
              </button>
            </div>
          ) : overview ? (
            selectedTokenId ? (
              <TokenDetailView
                tokenId={selectedTokenId}
                cachedToken={selectedCachedToken}
                isWatched={watchlistIds.includes(selectedTokenId)}
                isCompared={compareIds.includes(selectedTokenId)}
                onToggleWatchlist={toggleWatchlist}
                onToggleCompare={toggleCompare}
                onTokenLoaded={handleTokenLoaded}
                onBack={() => setSelectedTokenId(null)}
              />
            ) : activeTab === 'overview' ? (
              <div className="space-y-6">
                {wallet.isConnected && (
                  <WalletHoldingsSection
                    wallet={wallet}
                    onSelectToken={handleSelectToken}
                    compactOnOverview
                  />
                )}
                <DashboardOverview
                  overview={overview}
                  watchlistIds={watchlistIds}
                  compareIds={compareIds}
                  onToggleWatchlist={toggleWatchlist}
                  onToggleCompare={toggleCompare}
                  onSelectToken={handleSelectToken}
                  onNavigate={handleNavClick}
                />
              </div>
            ) : activeTab === 'explorer' ? (
              <TokenExplorerView
                tokens={allTokens}
                watchlistIds={watchlistIds}
                compareIds={compareIds}
                onToggleWatchlist={toggleWatchlist}
                onToggleCompare={toggleCompare}
                onSelectToken={handleSelectToken}
              />
            ) : activeTab === 'movers' ? (
              <MoversAndTrendingView
                solanaMemes={overview.solanaMemes}
                trending={overview.trending}
                onSelectToken={handleSelectToken}
              />
            ) : activeTab === 'watchlist' ? (
              <WatchlistView
                watchlistIds={watchlistIds}
                allTokens={allTokens}
                compareIds={compareIds}
                onToggleWatchlist={toggleWatchlist}
                onToggleCompare={toggleCompare}
                onSelectToken={handleSelectToken}
                onExplore={() => handleNavClick('explorer')}
              />
            ) : activeTab === 'compare' ? (
              <CompareView
                allTokens={allTokens}
                compareIds={compareIds}
                onSetCompareIds={setCompareIds}
                onSelectToken={handleSelectToken}
              />
            ) : activeTab === 'wallet' ? (
              <WalletHoldingsSection wallet={wallet} onSelectToken={handleSelectToken} />
            ) : activeTab === 'swap' ? (
              <SwapView wallet={wallet} onSelectToken={handleSelectToken} />
            ) : (
              <MarketInsightsView
                solanaMemes={overview.solanaMemes}
                benchmarks={overview.benchmarks}
                onSelectToken={handleSelectToken}
              />
            )
          ) : null}
        </main>

        {/* Quiet Minimal Footer */}
        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-800/60 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 max-w-[1400px] w-full mx-auto">
          <span>MemeScope · Solana Memecoin &amp; Portfolio Intelligence</span>
          <span>
            Data by CoinGecko API · Informational use only, not financial advice
          </span>
        </footer>
      </div>
    </div>
  );
}
