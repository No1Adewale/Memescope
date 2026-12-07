import { useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Coins,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { shortenSolanaAddress, type UsePhantomWalletResult } from '../hooks/usePhantomWallet';
import { formatPrice } from '../utils/formatters';
import { DeltaValue } from './DeltaValue';

interface WalletHoldingsSectionProps {
  wallet: UsePhantomWalletResult;
  onSelectToken?: (coingeckoId: string) => void;
  compactOnOverview?: boolean;
}

const ALLOCATION_COLORS = [
  '#10B981', // Emerald 500
  '#38BDF8', // Sky 400
  '#34D399', // Emerald 400
  '#A78BFA', // Violet 400
  '#F59E0B', // Amber 500
  '#2DD4BF', // Teal 400
  '#64748B', // Slate 500 (Other)
];

function formatSolAmount(balance: number | null): string {
  if (balance === null || Number.isNaN(balance)) return '—';
  if (balance > 0 && balance < 0.0001) return '<0.0001';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(balance);
}

function formatUsdValue(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Price unavailable';
  if (value > 0 && value < 0.01) return '<$0.01';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatSplQuantity(uiAmountString: string, decimals: number): string {
  const numeric = Number(uiAmountString);
  if (Number.isNaN(numeric)) return uiAmountString;
  if (numeric === 0) return '0';
  if (numeric >= 1000) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: Math.min(4, decimals),
    }).format(numeric);
  }
  if (numeric >= 1) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: Math.min(6, decimals),
    }).format(numeric);
  }
  return uiAmountString;
}

export function WalletHoldingsSection({
  wallet,
  onSelectToken,
  compactOnOverview = false,
}: WalletHoldingsSectionProps) {
  const [hideZero, setHideZero] = useState(true);
  const [copiedMint, setCopiedMint] = useState<string | null>(null);
  const [copiedWallet, setCopiedWallet] = useState(false);

  const handleCopy = async (value: string, kind: 'wallet' | 'mint') => {
    try {
      await navigator.clipboard.writeText(value);
      if (kind === 'wallet') {
        setCopiedWallet(true);
        window.setTimeout(() => setCopiedWallet(false), 1800);
      } else {
        setCopiedMint(value);
        window.setTimeout(() => setCopiedMint(null), 1800);
      }
    } catch {
      // ignore clipboard permission blocks
    }
  };

  // Group allocation chart slices cleanly (top 6 priced assets + aggregated Other if needed)
  const chartSlices = useMemo(() => {
    const alloc = wallet.allocation;
    if (alloc.length === 0) return [];
    if (alloc.length <= 6) {
      return alloc.map((item, idx) => ({
        ...item,
        color: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
      }));
    }
    const top = alloc.slice(0, 6).map((item, idx) => ({
      ...item,
      color: ALLOCATION_COLORS[idx],
    }));
    const rest = alloc.slice(6);
    const restValue = rest.reduce((acc, item) => acc + item.valueUsd, 0);
    const restPct = rest.reduce((acc, item) => acc + item.percentage, 0);
    top.push({
      id: 'other-priced',
      name: `Other (${rest.length} assets)`,
      symbol: 'OTHER',
      mint: null,
      coingeckoId: null,
      valueUsd: restValue,
      percentage: restPct,
      priceUsd: 0,
      priceChange24h: null,
      quantityDisplay: `${rest.length} tokens`,
      color: ALLOCATION_COLORS[6],
    });
    return top;
  }, [wallet.allocation]);

  if (!wallet.isConnected) {
    return (
      <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-10 text-center max-w-2xl mx-auto">
        <div className="w-11 h-11 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto mb-4">
          <Wallet className="w-5 h-5 text-emerald-400" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold text-slate-100">
          Connect Phantom Wallet for Solana Portfolio Intelligence
        </h2>
        <p className="text-sm text-slate-400 mt-2 max-w-md mx-auto">
          MemeScope reads your public Solana address over RPC and values verified holdings using
          live market data. Data by CoinGecko API. No transactions or signatures are ever
          requested.
        </p>
        <button
          type="button"
          onClick={() => {
            void wallet.connect();
          }}
          disabled={wallet.isConnecting}
          className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
        >
          <Wallet className="w-4 h-4" aria-hidden="true" />
          <span>{wallet.isConnecting ? 'Connecting...' : 'Connect Phantom Wallet'}</span>
        </button>
      </section>
    );
  }

  const zeroHoldings = wallet.holdings.filter((h) => h.isZero);
  const nonZeroHoldings = wallet.holdings.filter((h) => !h.isZero);
  const pricedSplHoldings = nonZeroHoldings.filter((h) => h.priceUsd !== null && h.valueUsd !== null);
  const unpricedSplHoldings = nonZeroHoldings.filter((h) => h.priceUsd === null || h.valueUsd === null);

  const splTotalValueUsd = pricedSplHoldings.reduce((acc, h) => acc + (h.valueUsd ?? 0), 0);

  const updatedLabel = wallet.holdingsUpdatedAt
    ? new Date(wallet.holdingsUpdatedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const displayedPricedSpl = compactOnOverview
    ? pricedSplHoldings.slice(0, 10)
    : pricedSplHoldings;
  const displayedUnpricedSpl = compactOnOverview
    ? unpricedSplHoldings.slice(0, 8)
    : unpricedSplHoldings;

  return (
    <section
      aria-label="Solana Portfolio Intelligence"
      className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="px-5 py-4 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-100">
              Solana Portfolio Intelligence
            </h2>
            {wallet.publicKey && (
              <button
                type="button"
                onClick={() => {
                  void handleCopy(wallet.publicKey!, 'wallet');
                }}
                title="Copy connected wallet address"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <span>{wallet.shortAddress}</span>
                {copiedWallet ? (
                  <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3 text-slate-400" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">
            On-chain Solana balances valued via verified mint addresses · Data by CoinGecko API
            {updatedLabel ? ` · Updated ${updatedLabel}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zeroHoldings.length > 0 && (
            <button
              type="button"
              onClick={() => setHideZero((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#070B12] border border-slate-800 hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {hideZero ? (
                <Eye className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              )}
              <span>
                {hideZero
                  ? `Show zero-balance (${zeroHoldings.length})`
                  : `Hide zero-balance (${zeroHoldings.length})`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void wallet.refreshHoldings(true);
            }}
            disabled={wallet.isHoldingsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/20 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${wallet.isHoldingsLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{wallet.isHoldingsLoading ? 'Refreshing...' : 'Refresh Portfolio'}</span>
          </button>
        </div>
      </div>

      {/* 4-Column Portfolio KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80 border-b border-slate-800/80 bg-[#0A101B]">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Est. Total Wallet Value</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-100 tabular-nums">
            {wallet.isHoldingsLoading && wallet.totalPortfolioValueUsd === null
              ? 'Loading...'
              : formatUsdValue(wallet.totalPortfolioValueUsd)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {wallet.pricedAssetsCount} priced · {wallet.unpricedAssetsCount} unpriced · Data by
            CoinGecko API
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Native SOL Holding</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-mono font-semibold text-slate-100 tabular-nums">
              {wallet.isBalanceLoading && wallet.solBalance === null
                ? 'Loading...'
                : `${formatSolAmount(wallet.solBalance)} SOL`}
            </span>
            <DeltaValue value={wallet.solPriceChange24h} className="text-xs" />
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums">
            {wallet.solValueUsd !== null
              ? `${formatUsdValue(wallet.solValueUsd)} @ ${formatPrice(wallet.solPriceUsd)}`
              : 'Price unavailable'}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Priced SPL Tokens Value</div>
          <div className="mt-1.5 text-lg font-mono font-semibold text-slate-100 tabular-nums">
            {wallet.isHoldingsLoading && wallet.holdings.length === 0
              ? '—'
              : pricedSplHoldings.length > 0
                ? formatUsdValue(splTotalValueUsd)
                : wallet.priceSource === 'unavailable'
                  ? 'Price unavailable'
                  : '$0.00'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {pricedSplHoldings.length} verified CoinGecko-priced SPL token
            {pricedSplHoldings.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Unpriced SPL Holdings</div>
          <div className="mt-1.5 text-lg font-mono font-semibold text-slate-200 tabular-nums">
            {wallet.isHoldingsLoading && wallet.holdings.length === 0
              ? '—'
              : unpricedSplHoldings.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Excluded from USD total · Marked &ldquo;Price unavailable&rdquo;
          </div>
        </div>
      </div>

      {/* Partial Warning / CoinGecko Price Notice */}
      {(wallet.holdingsWarning || wallet.priceNotice) && !wallet.holdingsError && (
        <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-200 space-y-1">
          {wallet.holdingsWarning && <div>{wallet.holdingsWarning}</div>}
          {wallet.priceNotice && <div>{wallet.priceNotice}</div>}
        </div>
      )}

      {/* Body: Loading / RPC Error / Populated Portfolio */}
      {wallet.isHoldingsLoading && wallet.holdings.length === 0 && wallet.solBalance === null ? (
        <div className="p-8 space-y-3">
          <div className="text-xs font-mono text-slate-400">
            Querying Solana balances and CoinGecko market prices for {wallet.shortAddress}...
          </div>
          <div className="space-y-2">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-11 rounded-lg bg-[#070B12] border border-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : wallet.holdingsError ? (
        <div className="p-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/25 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-100">
              {wallet.holdingsRateLimited
                ? 'Solana RPC Rate Limit Reached'
                : 'Unable to Load Solana Portfolio'}
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{wallet.holdingsError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void wallet.refreshHoldings(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Portfolio Load</span>
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80">
          {/* Portfolio Allocation Chart & Breakdown */}
          <div className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Portfolio Allocation (Priced Assets)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Share of estimated USD value across SOL and verified SPL tokens · Data by
                  CoinGecko API
                </p>
              </div>
              {wallet.totalPortfolioValueUsd !== null && (
                <span className="text-xs font-mono text-emerald-300 tabular-nums">
                  100% = {formatUsdValue(wallet.totalPortfolioValueUsd)}
                </span>
              )}
            </div>

            {chartSlices.length === 0 ? (
              <div className="p-6 rounded-lg bg-[#070B12] border border-slate-800/80 text-center text-xs text-slate-400">
                No priced assets with a positive USD value are currently available for allocation
                charting.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-5 h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartSlices}
                        dataKey="valueUsd"
                        nameKey="symbol"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={86}
                        paddingAngle={2}
                        stroke="#0D131F"
                        strokeWidth={2}
                        isAnimationActive={false}
                      >
                        {chartSlices.map((entry) => (
                          <Cell key={entry.id} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const item = payload[0].payload as (typeof chartSlices)[number];
                          return (
                            <div className="bg-[#090E18] border border-slate-700/80 rounded-lg px-3 py-2 shadow-xl space-y-0.5">
                              <div className="text-xs font-medium text-slate-100">
                                {item.name} ({item.symbol})
                              </div>
                              <div className="text-xs font-mono text-emerald-300 tabular-nums">
                                {formatUsdValue(item.valueUsd)} · {item.percentage.toFixed(1)}%
                              </div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="lg:col-span-7 divide-y divide-slate-800/60 border border-slate-800/80 rounded-lg bg-[#070B12]">
                  {chartSlices.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span className="font-medium text-slate-100 truncate">{item.name}</span>
                        <span className="font-mono text-slate-400 uppercase shrink-0">
                          {item.symbol}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                        <span className="text-slate-300">{formatUsdValue(item.valueUsd)}</span>
                        <span className="text-emerald-300 w-14 text-right">
                          {item.percentage.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 1: Priced Holdings Table (SOL + CoinGecko-verified priced SPL tokens) */}
          <div>
            <div className="px-5 py-3.5 bg-[#0A101B] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-100">Priced Holdings</h3>
                <span className="text-xs text-slate-400">
                  Verified assets with live USD pricing · Data by CoinGecko API
                </span>
              </div>
              <span className="text-xs font-mono text-emerald-400 tabular-nums">
                {wallet.pricedAssetsCount} asset{wallet.pricedAssetsCount === 1 ? '' : 's'}
              </span>
            </div>

            {wallet.solValueUsd === null && pricedSplHoldings.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                CoinGecko pricing is currently unavailable for this wallet&rsquo;s holdings. See
                unpriced on-chain holdings below.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                      <th className="py-3 pl-5 pr-3">Asset</th>
                      <th className="py-3 px-3 hidden md:table-cell">Mint / Network</th>
                      <th className="py-3 px-3 text-right">Quantity</th>
                      <th className="py-3 px-3 text-right">USD Price</th>
                      <th className="py-3 px-3 text-right hidden sm:table-cell">24h</th>
                      <th className="py-3 pl-3 pr-5 text-right">Est. Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm">
                    {/* Native SOL Row */}
                    {wallet.solBalance !== null && wallet.solPriceUsd !== null && (
                      <tr className="hover:bg-[#131B2B]/60 transition-colors">
                        <td className="py-3 pl-5 pr-3">
                          <button
                            type="button"
                            onClick={() => onSelectToken?.('solana')}
                            className="inline-flex items-center gap-1.5 font-medium text-slate-100 hover:text-emerald-300 transition-colors cursor-pointer text-left"
                          >
                            <span>Solana</span>
                            <span className="text-xs font-mono text-emerald-300 uppercase">SOL</span>
                            {onSelectToken && (
                              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                          </button>
                          <div className="text-xs text-slate-400">Native Asset · 9 decimals</div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-slate-400 hidden md:table-cell">
                          Native SOL
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-100 tabular-nums whitespace-nowrap">
                          {formatSolAmount(wallet.solBalance)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-200 tabular-nums whitespace-nowrap">
                          {formatPrice(wallet.solPriceUsd)}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">
                          <DeltaValue value={wallet.solPriceChange24h} className="text-xs" />
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right font-mono font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                          {formatUsdValue(wallet.solValueUsd)}
                        </td>
                      </tr>
                    )}

                    {/* Priced SPL Token Rows */}
                    {displayedPricedSpl.map((item) => {
                      const meta = item.verifiedMetadata;
                      const canInspect = Boolean(meta?.coingeckoId && onSelectToken);
                      return (
                        <tr
                          key={item.tokenAccount}
                          className="hover:bg-[#131B2B]/60 transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3">
                            <div className="min-w-[140px]">
                              {canInspect ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectToken?.(meta!.coingeckoId!)}
                                  className="inline-flex items-center gap-1.5 font-medium text-slate-100 hover:text-emerald-300 transition-colors cursor-pointer text-left"
                                >
                                  <span>{meta?.name}</span>
                                  <span className="text-xs font-mono text-emerald-300 uppercase">
                                    {meta?.symbol}
                                  </span>
                                  <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                </button>
                              ) : (
                                <div className="flex items-center gap-1.5 font-medium text-slate-100">
                                  <span>{meta?.name}</span>
                                  <span className="text-xs font-mono text-emerald-300 uppercase">
                                    {meta?.symbol}
                                  </span>
                                </div>
                              )}
                              <div className="text-xs text-slate-400">
                                Verified · {item.decimals} decimals
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 hidden md:table-cell">
                            <div className="flex items-center gap-1.5">
                              <span
                                title={item.mint}
                                className="font-mono text-xs text-slate-400 tabular-nums"
                              >
                                {shortenSolanaAddress(item.mint, 5)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void handleCopy(item.mint, 'mint');
                                }}
                                aria-label={`Copy mint address ${item.mint}`}
                                className="p-1 rounded text-slate-500 hover:text-emerald-300 cursor-pointer"
                              >
                                {copiedMint === item.mint ? (
                                  <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right font-mono text-slate-100 tabular-nums whitespace-nowrap">
                            {formatSplQuantity(item.uiAmountString, item.decimals)}
                          </td>

                          <td className="py-3 px-3 text-right font-mono text-slate-200 tabular-nums whitespace-nowrap">
                            {formatPrice(item.priceUsd)}
                          </td>

                          <td className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">
                            <DeltaValue value={item.priceChange24h} className="text-xs" />
                          </td>

                          <td className="py-3 pl-3 pr-5 text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                            {formatUsdValue(item.valueUsd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 2: Unpriced Holdings Table (strictly no invented names or prices) */}
          {unpricedSplHoldings.length > 0 && (
            <div>
              <div className="px-5 py-3.5 bg-[#0A101B] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-200">Unpriced Holdings</h3>
                  <p className="text-xs text-slate-400">
                    On-chain SPL accounts where CoinGecko could not verify a market price
                  </p>
                </div>
                <span className="text-xs font-mono text-amber-300 tabular-nums">
                  {unpricedSplHoldings.length} token{unpricedSplHoldings.length === 1 ? '' : 's'} ·
                  Price unavailable
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                      <th className="py-3 pl-5 pr-3">Token / Verification</th>
                      <th className="py-3 px-3">Mint Address</th>
                      <th className="py-3 px-3 text-right">Quantity</th>
                      <th className="py-3 px-3 text-right">Decimals</th>
                      <th className="py-3 pl-3 pr-5 text-right">USD Price / Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm">
                    {displayedUnpricedSpl.map((item) => {
                      const meta = item.verifiedMetadata;
                      return (
                        <tr
                          key={item.tokenAccount}
                          className="hover:bg-[#131B2B]/60 transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3">
                            {meta ? (
                              <div>
                                <div className="font-medium text-slate-200">
                                  {meta.name ?? meta.symbol}{' '}
                                  {meta.symbol ? (
                                    <span className="text-xs font-mono text-slate-400 uppercase">
                                      {meta.symbol}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {meta.source === 'coingecko'
                                    ? 'CoinGecko mint matched · No USD quote'
                                    : 'On-chain Token-2022 metadata'}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="font-medium text-slate-300">Unverified SPL Mint</div>
                                <div className="text-xs text-slate-500">
                                  {item.program === 'spl-token-2022' ? 'Token-2022' : 'SPL Token'}
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span
                                title={item.mint}
                                className="font-mono text-xs text-slate-300 tabular-nums"
                              >
                                <span className="hidden md:inline">
                                  {shortenSolanaAddress(item.mint, 6)}
                                </span>
                                <span className="md:hidden">
                                  {shortenSolanaAddress(item.mint, 4)}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void handleCopy(item.mint, 'mint');
                                }}
                                aria-label={`Copy mint address ${item.mint}`}
                                className="p-1 rounded text-slate-500 hover:text-emerald-300 cursor-pointer"
                              >
                                {copiedMint === item.mint ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right font-mono text-slate-100 tabular-nums whitespace-nowrap">
                            {formatSplQuantity(item.uiAmountString, item.decimals)}
                          </td>

                          <td className="py-3 px-3 text-right font-mono text-xs text-slate-400 tabular-nums">
                            {item.decimals}
                          </td>

                          <td className="py-3 pl-3 pr-5 text-right text-xs font-mono text-slate-400 whitespace-nowrap">
                            Price unavailable
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Optional Zero-Balance Accounts Section when toggled visible */}
          {!hideZero && zeroHoldings.length > 0 && (
            <div>
              <div className="px-5 py-3 bg-[#0A101B] border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                <span>Zero-Balance Token Accounts ({zeroHoldings.length})</span>
                <span>0 quantity</span>
              </div>
              <div className="divide-y divide-slate-800/60">
                {zeroHoldings.slice(0, compactOnOverview ? 6 : 30).map((item) => (
                  <div
                    key={item.tokenAccount}
                    className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs text-slate-500"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate">
                        {item.verifiedMetadata?.name ?? 'SPL Mint'}
                      </span>
                      <span className="font-mono text-slate-400">
                        {shortenSolanaAddress(item.mint, 5)}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums">0 ({item.decimals} dec)</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty SPL state when wallet has 0 non-zero SPL accounts */}
          {nonZeroHoldings.length === 0 && (
            <div className="p-6 text-center space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                <Coins className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>No Non-Zero SPL Token Holdings Found</span>
              </div>
              <p className="text-xs text-slate-500">
                {zeroHoldings.length > 0
                  ? `${zeroHoldings.length} zero-balance SPL account${zeroHoldings.length === 1 ? ' is' : 's are'} hidden by default.`
                  : 'Only native SOL was found in this wallet.'}
              </p>
            </div>
          )}

          {compactOnOverview &&
            (pricedSplHoldings.length > 10 || unpricedSplHoldings.length > 8) && (
              <div className="px-5 py-3 bg-[#0A101B] text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Showing top holdings preview on Overview ({nonZeroHoldings.length} total non-zero
                  SPL accounts).
                </span>
                <span className="text-slate-500">
                  Open Wallet Holdings in the sidebar for the complete list.
                </span>
              </div>
            )}
        </div>
      )}
    </section>
  );
}
