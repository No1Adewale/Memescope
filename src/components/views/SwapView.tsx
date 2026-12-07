import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { shortenSolanaAddress, type UsePhantomWalletResult } from '../../hooks/usePhantomWallet';
import type {
  JupiterSwapQuoteResponse,
  SolanaSwapToken,
  SwapTokensResponse,
} from '../../types/swap';
import { formatCompactUsd, formatPrice } from '../../utils/formatters';
import { SwapConfirmationModal } from '../SwapConfirmationModal';
import { SwapTokenModal } from '../SwapTokenModal';
import { TokenAvatar } from '../TokenAvatar';

const QUOTE_TTL_MS = 30_000;

interface SwapViewProps {
  wallet: UsePhantomWalletResult;
  onSelectToken?: (coingeckoId: string) => void;
}

const WSOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const DEFAULT_SOL_TOKEN: SolanaSwapToken = {
  mint: WSOL_MINT,
  symbol: 'SOL',
  name: 'Solana',
  decimals: 9,
  isVerified: true,
  verificationSource: 'jupiter',
  tags: ['verified', 'native'],
  coingeckoId: 'solana',
};

const DEFAULT_USDC_TOKEN: SolanaSwapToken = {
  mint: USDC_MINT,
  symbol: 'USDC',
  name: 'USD Coin',
  decimals: 6,
  isVerified: true,
  verificationSource: 'jupiter',
  tags: ['verified', 'strict'],
  coingeckoId: 'usd-coin',
};

const SLIPPAGE_PRESETS_BPS = [
  { label: '0.1%', bps: 10 },
  { label: '0.5%', bps: 50 },
  { label: '1.0%', bps: 100 },
  { label: '2.0%', bps: 200 },
];

function decimalToRawUnits(
  amountStr: string,
  decimals: number
): { raw: string | null; error?: string } {
  const trimmed = amountStr.trim();
  if (!trimmed) return { raw: null };
  if (!/^\d*(\.\d*)?$/.test(trimmed) || trimmed === '.') {
    return { raw: null, error: 'Enter a valid numeric token amount.' };
  }

  const [wholeRaw = '0', fracRaw = ''] = trimmed.split('.');
  if (fracRaw.length > decimals) {
    return {
      raw: null,
      error: `Maximum ${decimals} decimal places supported for this token.`,
    };
  }

  const paddedFrac = fracRaw.padEnd(decimals, '0');
  const combined = `${wholeRaw || '0'}${paddedFrac}`.replace(/^0+/, '');
  if (!combined) {
    return { raw: null, error: 'Amount must be greater than zero.' };
  }

  return { raw: combined };
}

function rawUnitsToDecimalNumber(raw: string, decimals: number): number {
  if (!/^\d+$/.test(raw)) return 0;
  const padded = raw.padStart(decimals + 1, '0');
  const splitIdx = padded.length - decimals;
  const whole = padded.slice(0, splitIdx);
  const frac = padded.slice(splitIdx);
  return Number(`${whole}.${frac}`);
}

function formatRawTokenUnits(raw: string, decimals: number): string {
  const num = rawUnitsToDecimalNumber(raw, decimals);
  if (!Number.isFinite(num) || num === 0) return '0';
  if (num < 0.000001) return num.toExponential(3);
  if (num < 0.01) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(num);
  }
  if (num < 1000) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(num);
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(num);
}

function formatWalletBalance(amount: number | undefined): string {
  if (amount === undefined || Number.isNaN(amount)) return '0';
  if (amount > 0 && amount < 0.0001) return '<0.0001';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: amount >= 100 ? 2 : 4,
  }).format(amount);
}

function formatUsdDisplay(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unavailable';
  if (value > 0 && value < 0.01) return '<$0.01';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatInputPreset(amount: number, decimals: number): string {
  const cappedDecimals = Math.min(decimals, 6);
  const fixed = amount.toFixed(cappedDecimals);
  return fixed.replace(/\.?0+$/, '');
}

export function SwapView({ wallet, onSelectToken }: SwapViewProps) {
  const [directoryTokens, setDirectoryTokens] = useState<SolanaSwapToken[]>([
    DEFAULT_SOL_TOKEN,
    DEFAULT_USDC_TOKEN,
  ]);
  const [directoryNotice, setDirectoryNotice] = useState<string | null>(null);

  const [inputToken, setInputToken] = useState<SolanaSwapToken>(DEFAULT_SOL_TOKEN);
  const [outputToken, setOutputToken] = useState<SolanaSwapToken>(DEFAULT_USDC_TOKEN);
  const [amountText, setAmountText] = useState<string>('1');
  const [slippageBps, setSlippageBps] = useState<number>(50);
  const [invertRate, setInvertRate] = useState<boolean>(false);

  const [selectorSide, setSelectorSide] = useState<'input' | 'output' | null>(null);
  const [copiedMint, setCopiedMint] = useState<string | null>(null);

  const [quote, setQuote] = useState<JupiterSwapQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [confirmModalOpen, setConfirmModalOpen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Connected wallet balance lookup keyed by genuine mint address
  const balanceByMint = useMemo(() => {
    const map = new Map<string, number>();
    if (!wallet.isConnected) return map;
    if (wallet.solBalance !== null) {
      map.set(WSOL_MINT, wallet.solBalance);
    }
    for (const h of wallet.holdings) {
      if (!h.isZero) {
        const prev = map.get(h.mint) ?? 0;
        map.set(h.mint, prev + h.uiAmount);
      }
    }
    return map;
  }, [wallet.isConnected, wallet.solBalance, wallet.holdings]);

  // Load verified Jupiter Solana token directory (+ resolve connected wallet SPL mints)
  const walletMintsParam = useMemo(() => {
    if (!wallet.isConnected) return '';
    return Array.from(
      new Set(wallet.holdings.filter((h) => !h.isZero).map((h) => h.mint))
    )
      .slice(0, 30)
      .join(',');
  }, [wallet.isConnected, wallet.holdings]);

  useEffect(() => {
    let cancelled = false;
    const qs = walletMintsParam ? `?mints=${encodeURIComponent(walletMintsParam)}` : '';

    fetch(`/api/swap/tokens${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Token directory unavailable');
        return (await res.json()) as SwapTokensResponse;
      })
      .then((data) => {
        if (cancelled) return;
        const list = data.tokens ?? [];
        if (list.length > 0) {
          setDirectoryTokens(list);
          setDirectoryNotice(data.notice ?? null);

          // Enrich default selected tokens with live Jupiter icons/prices/audit if available
          setInputToken((prev) => list.find((t) => t.mint === prev.mint) ?? prev);
          setOutputToken((prev) => list.find((t) => t.mint === prev.mint) ?? prev);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setDirectoryNotice('Using core verified Solana token mints.');
      });

    return () => {
      cancelled = true;
    };
  }, [walletMintsParam]);

  // Validate input state
  const sameMintError =
    inputToken.mint === outputToken.mint
      ? 'Input and output tokens cannot use the same Solana mint address.'
      : null;

  const parsedAmount = useMemo(
    () => decimalToRawUnits(amountText, inputToken.decimals),
    [amountText, inputToken.decimals]
  );

  const numericInputAmount = useMemo(() => {
    const n = Number(amountText);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountText]);

  const inputBalance = wallet.isConnected ? balanceByMint.get(inputToken.mint) ?? 0 : undefined;
  const outputBalance = wallet.isConnected ? balanceByMint.get(outputToken.mint) ?? 0 : undefined;

  const hasInsufficientBalance =
    wallet.isConnected &&
    inputBalance !== undefined &&
    numericInputAmount > 0 &&
    numericInputAmount > inputBalance + 1e-12;

  const isSolGasReserveTight =
    wallet.isConnected &&
    inputToken.mint === WSOL_MINT &&
    inputBalance !== undefined &&
    !hasInsufficientBalance &&
    numericInputAmount > 0 &&
    inputBalance - numericInputAmount < 0.005;

  const canFetchQuote = Boolean(parsedAmount.raw) && !sameMintError;

  // Fetch real Jupiter Swap API V2 quote (omits `taker` — quote-only preview)
  useEffect(() => {
    if (!canFetchQuote || !parsedAmount.raw) {
      setQuote(null);
      setQuoteError(null);
      setQuoteLoading(false);
      return;
    }

    const controller = new AbortController();
    setQuoteLoading(true);
    setQuoteError(null);

    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        inputMint: inputToken.mint,
        outputMint: outputToken.mint,
        amount: parsedAmount.raw!,
        slippageBps: String(slippageBps),
        swapMode: 'ExactIn',
      });

      fetch(`/api/swap/quote?${qs.toString()}`, { signal: controller.signal })
        .then(async (res) => {
          const body = await res.json();
          if (!res.ok) {
            throw new Error(body?.error || `Quote failed (HTTP ${res.status})`);
          }
          return body as JupiterSwapQuoteResponse;
        })
        .then((data) => {
          if (controller.signal.aborted) return;
          setQuote(data);
          setQuoteLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setQuote(null);
          setQuoteLoading(false);
          setQuoteError(
            err instanceof Error ? err.message : 'Unable to reach Jupiter Swap API v2.'
          );
        });
    }, refreshTick === 0 ? 320 : 0);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    canFetchQuote,
    parsedAmount.raw,
    inputToken.mint,
    outputToken.mint,
    slippageBps,
    refreshTick,
  ]);

  // Track 1s clock while a quote is displayed so expiration is enforced accurately
  useEffect(() => {
    if (quote?.status !== 'quoted') return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(interval);
    };
  }, [quote?.status, quote?.fetchedAt]);

  const handleFlipDirection = useCallback(() => {
    setInputToken(outputToken);
    setOutputToken(inputToken);
    setInvertRate(false);
    setRefreshTick((t) => t + 1);
  }, [inputToken, outputToken]);

  const handleSelectSideToken = useCallback(
    (selected: SolanaSwapToken) => {
      if (selectorSide === 'input') {
        if (selected.mint === outputToken.mint) {
          setOutputToken(inputToken);
        }
        setInputToken(selected);
      } else if (selectorSide === 'output') {
        if (selected.mint === inputToken.mint) {
          setInputToken(outputToken);
        }
        setOutputToken(selected);
      }
      setDirectoryTokens((prev) =>
        prev.some((t) => t.mint === selected.mint) ? prev : [selected, ...prev]
      );
      setRefreshTick((t) => t + 1);
    },
    [selectorSide, inputToken, outputToken]
  );

  const handleApplyBalanceFraction = (fraction: number) => {
    if (inputBalance === undefined || inputBalance <= 0) return;
    let target = inputBalance * fraction;
    // Leave small SOL gas buffer on MAX if SOL > 0.01
    if (fraction === 1 && inputToken.mint === WSOL_MINT && inputBalance > 0.01) {
      target = Math.max(0, inputBalance - 0.005);
    }
    setAmountText(formatInputPreset(target, inputToken.decimals));
  };

  const handleCopyMint = async (mint: string) => {
    try {
      await navigator.clipboard.writeText(mint);
      setCopiedMint(mint);
      window.setTimeout(() => setCopiedMint(null), 1600);
    } catch {
      // ignore
    }
  };

  // Compute exchange rate & impact severity
  const inUiNum =
    quote && quote.status === 'quoted'
      ? rawUnitsToDecimalNumber(quote.inAmount, inputToken.decimals)
      : 0;
  const outUiNum =
    quote && quote.status === 'quoted'
      ? rawUnitsToDecimalNumber(quote.outAmount, outputToken.decimals)
      : 0;

  const forwardRate = inUiNum > 0 && outUiNum > 0 ? outUiNum / inUiNum : 0;
  const inverseRate = outUiNum > 0 && inUiNum > 0 ? inUiNum / outUiNum : 0;

  const absImpact =
    quote?.priceImpactPct != null ? Math.abs(quote.priceImpactPct) : null;
  const impactSeverity: 'nominal' | 'moderate' | 'high' | 'critical' =
    absImpact === null
      ? 'nominal'
      : absImpact >= 15
        ? 'critical'
        : absImpact >= 3
          ? 'high'
          : absImpact >= 1
            ? 'moderate'
            : 'nominal';

  const hasUnverifiedSelection = !inputToken.isVerified || !outputToken.isVerified;
  const totalNetworkLamports =
    (quote?.signatureFeeLamports ?? 0) +
    (quote?.prioritizationFeeLamports ?? 0) +
    (quote?.rentFeeLamports ?? 0);

  const quoteFetchedMs = quote?.fetchedAt ? new Date(quote.fetchedAt).getTime() : 0;
  const quoteAgeMs = quoteFetchedMs > 0 ? Math.max(0, nowMs - quoteFetchedMs) : 0;
  const isQuoteExpired = quote?.status === 'quoted' && quoteFetchedMs > 0 && quoteAgeMs >= QUOTE_TTL_MS;
  const secondsRemaining =
    quote?.status === 'quoted' && quoteFetchedMs > 0
      ? Math.max(0, Math.ceil((QUOTE_TTL_MS - quoteAgeMs) / 1000))
      : 0;

  const canConfirmSwap =
    quote?.status === 'quoted' &&
    !quoteLoading &&
    !sameMintError &&
    !parsedAmount.error &&
    wallet.isConnected &&
    !hasInsufficientBalance &&
    !isQuoteExpired;

  const quoteTimeLabel = quote?.fetchedAt
    ? new Date(quote.fetchedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Non-Custodial Safety & Attribution Strip */}
      <div className="px-4 py-3 rounded-xl bg-[#0D131F] border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-slate-100">Non-Custodial Phantom Swap:</strong>{' '}
            Quotes sourced via Jupiter Swap API v2. No transaction is ever signed or submitted until
            you review the quote and approve explicitly in Phantom.
          </span>
        </div>
        <span className="font-mono text-slate-400 whitespace-nowrap">
          Jupiter Swap API v2 · Data by CoinGecko API
        </span>
      </div>

      {directoryNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
          {directoryNotice}
        </div>
      )}

      {/* Main Two-Column Swap Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Interactive Swap Ticket */}
        <section
          aria-label="MemeScope Swap Quote Form"
          className="xl:col-span-7 bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden"
        >
          {/* Card Header */}
          <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Solana Swap Quote</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Verify mint addresses and inspect expected execution before any trade.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Slippage tolerance"
                className="flex items-center gap-1 p-1 bg-[#070B12] border border-slate-800 rounded-lg"
              >
                <span className="px-2 text-[11px] text-slate-400 hidden sm:inline">Slippage</span>
                {SLIPPAGE_PRESETS_BPS.map((preset) => {
                  const active = slippageBps === preset.bps;
                  return (
                    <button
                      key={preset.bps}
                      type="button"
                      onClick={() => setSlippageBps(preset.bps)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setRefreshTick((t) => t + 1)}
                disabled={!canFetchQuote || quoteLoading}
                aria-label="Refresh swap quote"
                title="Refresh quote"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/20 disabled:opacity-45 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${quoteLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Refresh Quote</span>
              </button>
            </div>
          </div>

          <div className="p-5 space-y-3">
            {/* Input Token Box */}
            <div className="p-4 rounded-xl bg-[#070B12] border border-slate-800/90 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-400">You Pay (Input)</span>
                <div className="flex items-center gap-2">
                  {wallet.isConnected ? (
                    <>
                      <span className="text-slate-400 font-mono tabular-nums">
                        Balance: {formatWalletBalance(inputBalance)} {inputToken.symbol}
                      </span>
                      {inputBalance !== undefined && inputBalance > 0 && (
                        <div className="flex items-center gap-1">
                          {[0.25, 0.5, 1].map((frac) => (
                            <button
                              key={frac}
                              type="button"
                              onClick={() => handleApplyBalanceFraction(frac)}
                              className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 rounded transition-colors cursor-pointer"
                            >
                              {frac === 1 ? 'MAX' : `${frac * 100}%`}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        void wallet.connect();
                      }}
                      className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                    >
                      <Wallet className="w-3 h-3" aria-hidden="true" />
                      <span>Connect Phantom for balance</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectorSide('input')}
                  aria-label={`Select input token (currently ${inputToken.symbol})`}
                  className="inline-flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#0D131F] border border-slate-800 hover:border-emerald-500/45 transition-colors cursor-pointer shrink-0"
                >
                  <TokenAvatar
                    src={inputToken.icon ?? undefined}
                    name={inputToken.name}
                    symbol={inputToken.symbol}
                    size="sm"
                  />
                  <div className="text-left">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-100">
                        {inputToken.symbol}
                      </span>
                      {inputToken.isVerified ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </button>

                <input
                  type="text"
                  inputMode="decimal"
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value)}
                  placeholder="0.00"
                  aria-label="Swap input amount"
                  className="w-full min-w-0 bg-transparent text-right text-2xl sm:text-3xl font-mono font-semibold text-slate-100 placeholder:text-slate-600 focus:outline-none tabular-nums"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <div className="flex items-center gap-1.5 font-mono">
                  <span>{inputToken.name}</span>
                  <span>·</span>
                  <span>{shortenSolanaAddress(inputToken.mint, 5)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyMint(inputToken.mint);
                    }}
                    aria-label="Copy input mint address"
                    className="p-0.5 text-slate-500 hover:text-emerald-300 cursor-pointer"
                  >
                    {copiedMint === inputToken.mint ? (
                      <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <span className="font-mono tabular-nums text-slate-400">
                  {quote?.status === 'quoted' && quote.inUsdValue != null
                    ? `≈ ${formatUsdDisplay(quote.inUsdValue)}`
                    : inputToken.usdPrice != null && numericInputAmount > 0
                      ? `≈ ${formatUsdDisplay(numericInputAmount * inputToken.usdPrice)}`
                      : '—'}
                </span>
              </div>
            </div>

            {/* Swap Direction Flip Button */}
            <div className="flex justify-center -my-1.5 relative z-10">
              <button
                type="button"
                onClick={handleFlipDirection}
                aria-label="Flip swap direction"
                title="Swap input and output tokens"
                className="p-2.5 rounded-lg bg-[#0D131F] border border-slate-700 hover:border-emerald-500/60 text-slate-300 hover:text-emerald-300 shadow-lg transition-all cursor-pointer"
              >
                <ArrowUpDown className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Output Token Box */}
            <div className="p-4 rounded-xl bg-[#070B12] border border-slate-800/90 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-400">You Receive (Estimated)</span>
                {wallet.isConnected && (
                  <span className="text-slate-400 font-mono tabular-nums">
                    Balance: {formatWalletBalance(outputBalance)} {outputToken.symbol}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectorSide('output')}
                  aria-label={`Select output token (currently ${outputToken.symbol})`}
                  className="inline-flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#0D131F] border border-slate-800 hover:border-emerald-500/45 transition-colors cursor-pointer shrink-0"
                >
                  <TokenAvatar
                    src={outputToken.icon ?? undefined}
                    name={outputToken.name}
                    symbol={outputToken.symbol}
                    size="sm"
                  />
                  <div className="text-left">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-100">
                        {outputToken.symbol}
                      </span>
                      {outputToken.isVerified ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </button>

                <div className="w-full min-w-0 text-right text-2xl sm:text-3xl font-mono font-semibold tabular-nums truncate">
                  {quoteLoading ? (
                    <span className="text-slate-400 text-lg">Quoting Jupiter...</span>
                  ) : quote?.status === 'quoted' ? (
                    <span className="text-emerald-300">
                      {formatRawTokenUnits(quote.outAmount, outputToken.decimals)}
                    </span>
                  ) : (
                    <span className="text-slate-600">0.00</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <div className="flex items-center gap-1.5 font-mono">
                  <span>{outputToken.name}</span>
                  <span>·</span>
                  <span>{shortenSolanaAddress(outputToken.mint, 5)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyMint(outputToken.mint);
                    }}
                    aria-label="Copy output mint address"
                    className="p-0.5 text-slate-500 hover:text-emerald-300 cursor-pointer"
                  >
                    {copiedMint === outputToken.mint ? (
                      <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <span className="font-mono tabular-nums text-slate-400">
                  {quote?.status === 'quoted' && quote.outUsdValue != null
                    ? `≈ ${formatUsdDisplay(quote.outUsdValue)}`
                    : '—'}
                </span>
              </div>
            </div>

            {/* Validation, Unavailable Route, & Risk Alerts */}
            <div className="space-y-2 pt-1">
              {sameMintError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{sameMintError}</span>
                </div>
              )}

              {parsedAmount.error && amountText.trim().length > 0 && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{parsedAmount.error}</span>
                </div>
              )}

              {hasInsufficientBalance && !sameMintError && !parsedAmount.error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Insufficient {inputToken.symbol} balance:</strong> Requested{' '}
                    <span className="font-mono">{amountText}</span> {inputToken.symbol}, but your
                    connected Phantom wallet holds{' '}
                    <span className="font-mono">{formatWalletBalance(inputBalance)}</span>{' '}
                    {inputToken.symbol}.
                  </span>
                </div>
              )}

              {isSolGasReserveTight && (
                <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    This swap uses nearly your entire native SOL balance. In live execution, keep at
                    least ~0.005 SOL reserved to pay Solana network &amp; priority fees.
                  </span>
                </div>
              )}

              {hasUnverifiedSelection && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2"
                >
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Unverified Token Warning:</strong> One or more selected tokens could not
                    be verified in Jupiter&rsquo;s verified registry. Always cross-check the exact
                    mint address — tickers and names can be spoofed.
                  </span>
                </div>
              )}

              {quote?.status === 'quoted' &&
                (impactSeverity === 'high' || impactSeverity === 'critical') && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 rounded-lg bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>
                        {impactSeverity === 'critical'
                          ? 'Severe Price Impact Warning:'
                          : 'High Price Impact Warning:'}
                      </strong>{' '}
                      Estimated price impact is{' '}
                      <span className="font-mono font-semibold">
                        {quote.priceImpactPct?.toFixed(2)}%
                      </span>
                      . Liquidity may be thin for this size — check output value before ever
                      trading.
                    </span>
                  </div>
                )}

              {quoteError && (
                <div
                  role="alert"
                  className="px-3.5 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{quoteError}</span>
                  <button
                    type="button"
                    onClick={() => setRefreshTick((t) => t + 1)}
                    className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium cursor-pointer"
                  >
                    Retry Quote
                  </button>
                </div>
              )}

              {quote?.status === 'unavailable' && (
                <div
                  role="status"
                  className="px-3.5 py-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1"
                >
                  <div className="font-semibold text-amber-300">Route Unavailable</div>
                  <div>{quote.unavailableReason}</div>
                </div>
              )}
              {isQuoteExpired && !quoteLoading && (
                <div
                  role="status"
                  className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    This Jupiter quote is older than 30 seconds and may have shifted. Refresh the
                    quote before confirming.
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefreshTick((t) => t + 1)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh Quote</span>
                  </button>
                </div>
              )}
            </div>

            {/* Confirm Swap Call-To-Action */}
            <div className="pt-2 space-y-2">
              {quote?.status === 'quoted' ? (
                <>
                  <button
                    type="button"
                    disabled={!canConfirmSwap}
                    onClick={() => setConfirmModalOpen(true)}
                    className="w-full px-4 py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors bg-emerald-400 hover:bg-emerald-300 text-[#04120B] disabled:bg-slate-800 disabled:text-slate-400 disabled:border disabled:border-slate-700 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {quoteLoading
                        ? 'Updating Quote...'
                        : !wallet.isConnected
                          ? 'Connect Phantom Wallet to Confirm Swap'
                          : hasInsufficientBalance
                            ? `Insufficient ${inputToken.symbol} Balance`
                            : isQuoteExpired
                              ? 'Quote Expired — Refresh to Confirm'
                              : 'Confirm Swap'}
                    </span>
                  </button>

                  {!wallet.isConnected && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#070B12] border border-slate-800 text-xs text-slate-400">
                      <span>Connect your Phantom wallet to review and approve this swap.</span>
                      <button
                        type="button"
                        onClick={() => {
                          void wallet.connect();
                        }}
                        className="inline-flex items-center gap-1.5 font-medium text-emerald-400 hover:text-emerald-300 shrink-0 cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Connect Phantom</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full px-4 py-3 rounded-xl bg-[#070B12] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-300">
                    {!canFetchQuote
                      ? 'Enter a valid amount to retrieve a Jupiter quote'
                      : quoteLoading
                        ? 'Fetching live Jupiter Swap API v2 quote...'
                        : quote?.status === 'unavailable'
                          ? 'No executable Jupiter route available'
                          : 'Waiting for live Jupiter quote'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    Confirm Swap unlocks once quoted
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right Column (5 cols): Quote Details, Route Breakdown, & Risk Checks */}
        <aside className="xl:col-span-5 space-y-5">
          {/* Quote Metrics Breakdown */}
          <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">Quote &amp; Fee Breakdown</h2>
              {quoteTimeLabel && (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    isQuoteExpired ? 'text-amber-400' : 'text-slate-500'
                  }`}
                >
                  {isQuoteExpired
                    ? `Expired (${quoteTimeLabel})`
                    : `Quoted ${quoteTimeLabel} · ${secondsRemaining}s`}
                </span>
              )}
            </div>

            {quoteLoading && !quote ? (
              <div className="p-5 space-y-2.5">
                {[1, 2, 3, 4].map((row) => (
                  <div
                    key={row}
                    className="h-8 rounded-lg bg-[#070B12] border border-slate-800/60 animate-pulse"
                  />
                ))}
              </div>
            ) : quote?.status === 'quoted' ? (
              <dl className="divide-y divide-slate-800/70 text-xs px-5">
                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Exchange Rate</dt>
                  <dd className="text-right">
                    <button
                      type="button"
                      onClick={() => setInvertRate((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 font-mono text-slate-100 hover:text-emerald-300 tabular-nums cursor-pointer"
                    >
                      <span>
                        {!invertRate
                          ? `1 ${inputToken.symbol} ≈ ${formatPrice(forwardRate).replace('$', '')} ${outputToken.symbol}`
                          : `1 ${outputToken.symbol} ≈ ${formatPrice(inverseRate).replace('$', '')} ${inputToken.symbol}`}
                      </span>
                      <ArrowLeftRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    </button>
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">
                    Minimum Received ({(quote.slippageBps / 100).toFixed(2)}% slippage)
                  </dt>
                  <dd className="font-mono font-medium text-slate-100 tabular-nums">
                    {formatRawTokenUnits(quote.otherAmountThreshold, outputToken.decimals)}{' '}
                    {outputToken.symbol}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Estimated Price Impact</dt>
                  <dd
                    className={`font-mono font-semibold tabular-nums ${
                      impactSeverity === 'critical' || impactSeverity === 'high'
                        ? 'text-rose-400'
                        : impactSeverity === 'moderate'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {quote.priceImpactPct !== null
                      ? `${quote.priceImpactPct > 0 ? '+' : ''}${quote.priceImpactPct.toFixed(4)}%`
                      : 'Unavailable'}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Jupiter Swap / Router Fee</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">
                    {quote.feeBps !== null
                      ? `${(quote.feeBps / 100).toFixed(2)}% (${quote.feeBps} bps)${
                          quote.feeMintSymbol ? ` · ${quote.feeMintSymbol}` : ''
                        }`
                      : 'None reported'}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Est. Solana Network Fees</dt>
                  <dd className="text-right font-mono text-slate-200 tabular-nums">
                    {quote.gasless ? (
                      <span className="text-emerald-400">Gasless RFQ (0 SOL)</span>
                    ) : totalNetworkLamports > 0 ? (
                      <span>{(totalNetworkLamports / 1_000_000_000).toFixed(6)} SOL</span>
                    ) : (
                      <span>~0.000005 SOL base</span>
                    )}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Routing Engine</dt>
                  <dd className="font-mono text-slate-200 capitalize">
                    {quote.router || 'Metis'} ({quote.swapType || 'aggregator'})
                    {quote.guaranteedPrice ? ' · Quoted' : ''}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="p-5 text-xs text-slate-400">
                Enter an amount and select two different Solana tokens to inspect Jupiter Swap API
                v2 rates, price impact, and fee estimates.
              </div>
            )}
          </section>

          {/* Route Plan Visualizer */}
          <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Route Information</h2>
              {quote?.status === 'quoted' && (
                <span className="text-xs font-mono text-emerald-400 tabular-nums">
                  {quote.routePlan.length} hop{quote.routePlan.length === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {quote?.status === 'quoted' && quote.routePlan.length > 0 ? (
              <div className="divide-y divide-slate-800/70">
                {quote.routePlan.map((leg, index) => (
                  <div
                    key={`${leg.ammKey}-${index}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{leg.label}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                        {leg.inputSymbol} &rarr; {leg.outputSymbol}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold text-emerald-300 tabular-nums">
                        {leg.percent.toFixed(1)}%
                      </div>
                      {leg.usdValue != null && (
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {formatCompactUsd(leg.usdValue)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-5 text-xs text-slate-400">
                Liquidity pool splits and intermediate hops will appear here once a valid quote is
                retrieved.
              </div>
            )}
          </section>

          {/* Token Mint Verification & Safety Guidance */}
          <section className="bg-[#0D131F] border border-slate-800/80 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Token Mint Verification &amp; Swap Safeguards
            </h2>

            <div className="divide-y divide-slate-800/70 text-xs">
              {[
                { label: 'Input Mint', token: inputToken },
                { label: 'Output Mint', token: outputToken },
              ].map(({ label, token }) => (
                <div key={`${label}-${token.mint}`} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">
                      {label}: <strong className="text-slate-100">{token.symbol}</strong>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        token.isVerified ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {token.isVerified ? (
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {token.isVerified
                          ? `Verified (${token.verificationSource})`
                          : 'Unverified Mint'}
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                    <span className="truncate">{token.mint}</span>
                    {token.coingeckoId && onSelectToken && (
                      <button
                        type="button"
                        onClick={() => onSelectToken(token.coingeckoId!)}
                        className="inline-flex items-center gap-1 font-sans text-emerald-400 hover:text-emerald-300 shrink-0 cursor-pointer"
                      >
                        <span>Analytics</span>
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {token.audit && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400 pt-0.5">
                      <span>
                        Mint Auth:{' '}
                        <strong
                          className={
                            token.audit.mintAuthorityDisabled === true
                              ? 'text-emerald-400'
                              : token.audit.mintAuthorityDisabled === false
                                ? 'text-amber-300'
                                : 'text-slate-300'
                          }
                        >
                          {token.audit.mintAuthorityDisabled === true
                            ? 'Disabled'
                            : token.audit.mintAuthorityDisabled === false
                              ? 'Enabled'
                              : 'Unknown'}
                        </strong>
                      </span>
                      <span>
                        Freeze Auth:{' '}
                        <strong
                          className={
                            token.audit.freezeAuthorityDisabled === true
                              ? 'text-emerald-400'
                              : token.audit.freezeAuthorityDisabled === false
                                ? 'text-amber-300'
                                : 'text-slate-300'
                          }
                        >
                          {token.audit.freezeAuthorityDisabled === true
                            ? 'Disabled'
                            : token.audit.freezeAuthorityDisabled === false
                              ? 'Enabled'
                              : 'Unknown'}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800/80">
              Slippage controls maximum adverse price movement between quoting and settlement. High
              price impact reduces realized output in shallow pools. Never trade solely by ticker
              name — always confirm the Solana mint address above.
            </p>
          </section>
        </aside>
      </div>

      {/* Token Picker Modal */}
      <SwapTokenModal
        open={selectorSide !== null}
        title={selectorSide === 'input' ? 'Select Input Token' : 'Select Output Token'}
        selectedMint={selectorSide === 'input' ? inputToken.mint : outputToken.mint}
        otherSideMint={selectorSide === 'input' ? outputToken.mint : inputToken.mint}
        directoryTokens={directoryTokens}
        balanceByMint={balanceByMint}
        onSelect={handleSelectSideToken}
        onClose={() => setSelectorSide(null)}
      />

      {/* Swap Confirmation & Phantom Approval Modal */}
      <SwapConfirmationModal
        open={confirmModalOpen}
        quote={quote}
        inputToken={inputToken}
        outputToken={outputToken}
        wallet={wallet}
        isQuoteExpired={isQuoteExpired}
        secondsRemaining={secondsRemaining}
        hasInsufficientBalance={hasInsufficientBalance}
        onRefreshQuote={() => setRefreshTick((t) => t + 1)}
        onQuoteRefreshed={(updatedQuote) => setQuote(updatedQuote)}
        onClose={() => setConfirmModalOpen(false)}
      />
    </div>
  );
}
