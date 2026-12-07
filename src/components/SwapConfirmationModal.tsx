import { useCallback, useEffect, useRef, useState } from 'react';
import { VersionedTransaction } from '@solana/web3.js';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { shortenSolanaAddress, type UsePhantomWalletResult } from '../hooks/usePhantomWallet';
import type {
  JupiterSwapOrderResponse,
  JupiterSwapQuoteResponse,
  SolanaSwapToken,
  SwapExecuteResponse,
  SwapTxStatusResponse,
} from '../types/swap';
import { formatPrice } from '../utils/formatters';
import { TokenAvatar } from './TokenAvatar';

interface SwapConfirmationModalProps {
  open: boolean;
  quote: JupiterSwapQuoteResponse | null;
  inputToken: SolanaSwapToken;
  outputToken: SolanaSwapToken;
  wallet: UsePhantomWalletResult;
  isQuoteExpired: boolean;
  secondsRemaining: number;
  hasInsufficientBalance: boolean;
  onRefreshQuote: () => void;
  onQuoteRefreshed: (updatedQuote: JupiterSwapQuoteResponse) => void;
  onClose: () => void;
}

type SwapModalPhase =
  | 'review'
  | 'fetching-order'
  | 'awaiting-signature'
  | 'submitting'
  | 'pending'
  | 'confirmed'
  | 'failed';

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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

export function SwapConfirmationModal({
  open,
  quote,
  inputToken,
  outputToken,
  wallet,
  isQuoteExpired,
  secondsRemaining,
  hasInsufficientBalance,
  onRefreshQuote,
  onQuoteRefreshed,
  onClose,
}: SwapConfirmationModalProps) {
  const [phase, setPhase] = useState<SwapModalPhase>('review');
  const [activeQuote, setActiveQuote] = useState<JupiterSwapQuoteResponse | null>(quote);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [explorerUrl, setExplorerUrl] = useState<string | null>(null);
  const [confirmationStatus, setConfirmationStatus] = useState<
    'processed' | 'confirmed' | 'finalized' | null
  >(null);
  const [txSlot, setTxSlot] = useState<string | null>(null);
  const [realizedOutputRaw, setRealizedOutputRaw] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedSig, setCopiedSig] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const pollAttemptsRef = useRef<number>(0);

  const clearPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  // Reset modal internal execution state whenever modal opens
  useEffect(() => {
    if (open) {
      setPhase('review');
      setActiveQuote(quote);
      setTxSignature(null);
      setExplorerUrl(null);
      setConfirmationStatus(null);
      setTxSlot(null);
      setRealizedOutputRaw(null);
      setErrorMessage(null);
      setCopiedSig(false);
      setCheckingStatus(false);
      pollAttemptsRef.current = 0;
    } else {
      clearPolling();
    }
    return () => {
      clearPolling();
    };
  }, [open, clearPolling]); // intentionally omit `quote` so refreshing quote in review syncs separately

  useEffect(() => {
    if (open && phase === 'review') {
      setActiveQuote(quote);
    }
  }, [open, phase, quote]);

  const isBusyPhase =
    phase === 'fetching-order' || phase === 'awaiting-signature' || phase === 'submitting';

  // Close with Escape only when not actively waiting on signing or broadcast
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusyPhase) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isBusyPhase, onClose]);

  const pollTransactionStatus = useCallback(
    async (signature: string, isManualCheck = false) => {
      if (isManualCheck) {
        setCheckingStatus(true);
      }
      try {
        const res = await fetch(`/api/swap/status/${encodeURIComponent(signature)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const statusData = (await res.json()) as SwapTxStatusResponse;
        setConfirmationStatus(statusData.confirmationStatus);
        if (statusData.slot) setTxSlot(statusData.slot);
        if (statusData.explorerUrl) setExplorerUrl(statusData.explorerUrl);

        if (statusData.status === 'confirmed') {
          clearPolling();
          setPhase('confirmed');
          void wallet.refreshHoldings(true);
          return;
        }

        if (statusData.status === 'failed') {
          clearPolling();
          setErrorMessage(statusData.error || 'Transaction failed on-chain.');
          setPhase('failed');
          return;
        }
      } catch {
        // Keep pending state and let user retry or inspect Explorer
      } finally {
        if (isManualCheck) {
          setCheckingStatus(false);
        }
      }
    },
    [clearPolling, wallet]
  );

  // Automatic bounded polling while in `pending` state
  useEffect(() => {
    if (!open || phase !== 'pending' || !txSignature) return;

    let cancelled = false;
    const scheduleNext = () => {
      if (cancelled || pollAttemptsRef.current >= 8) return;
      pollTimerRef.current = window.setTimeout(async () => {
        if (cancelled) return;
        pollAttemptsRef.current += 1;
        await pollTransactionStatus(txSignature, false);
        if (!cancelled && pollAttemptsRef.current < 8) {
          scheduleNext();
        }
      }, 2500);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      clearPolling();
    };
  }, [open, phase, txSignature, pollTransactionStatus, clearPolling]);

  const handleCopySignature = async (sig: string) => {
    try {
      await navigator.clipboard.writeText(sig);
      setCopiedSig(true);
      window.setTimeout(() => setCopiedSig(false), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleApproveWithPhantom = async () => {
    if (!activeQuote || activeQuote.status !== 'quoted') return;
    if (!wallet.isConnected || !wallet.publicKey) {
      setErrorMessage('Phantom wallet must remain connected to approve a swap.');
      setPhase('failed');
      return;
    }
    if (isQuoteExpired) {
      setErrorMessage('This swap quote has expired. Refresh the quote before approving.');
      setPhase('failed');
      return;
    }
    if (hasInsufficientBalance) {
      setErrorMessage(`Insufficient ${inputToken.symbol} balance in connected Phantom wallet.`);
      setPhase('failed');
      return;
    }

    setErrorMessage(null);
    setTxSignature(null);
    setExplorerUrl(null);
    setConfirmationStatus(null);
    setTxSlot(null);
    setRealizedOutputRaw(null);

    try {
      // Step 1: Re-fetch / validate latest quote & request swap transaction with `taker`
      setPhase('fetching-order');
      const orderRes = await fetch('/api/swap/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputMint: activeQuote.inputMint,
          outputMint: activeQuote.outputMint,
          amount: activeQuote.inAmount,
          slippageBps: activeQuote.slippageBps,
          swapMode: activeQuote.swapMode,
          taker: wallet.publicKey,
        }),
      });

      const orderBody = (await orderRes.json()) as Partial<JupiterSwapOrderResponse> & {
        error?: string;
      };

      if (!orderRes.ok) {
        throw new Error(
          orderBody.error || `Failed to prepare Jupiter swap order (HTTP ${orderRes.status}).`
        );
      }

      if (orderBody.quote) {
        setActiveQuote(orderBody.quote);
        onQuoteRefreshed(orderBody.quote);
      }

      if (
        !orderBody.quote ||
        orderBody.quote.status !== 'quoted' ||
        !orderBody.transaction ||
        !orderBody.requestId
      ) {
        throw new Error(
          orderBody.errorMessage ||
            orderBody.quote?.unavailableReason ||
            'Jupiter could not generate an executable swap transaction for your wallet (check token balance & SOL fees).'
        );
      }

      // Step 2: Deserialize transaction and ask Phantom to explicitly sign (NO submission prior to signature)
      setPhase('awaiting-signature');
      const txBytes = base64ToUint8Array(orderBody.transaction);
      const unsignedTx = VersionedTransaction.deserialize(txBytes);
      const signedTx = await wallet.signTransaction(unsignedTx);
      const signedBase64 = uint8ArrayToBase64(signedTx.serialize());

      // Step 3: Submit ONLY after explicit wallet signature approval
      setPhase('submitting');
      const execRes = await fetch('/api/swap/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signedTransaction: signedBase64,
          requestId: orderBody.requestId,
          lastValidBlockHeight: orderBody.lastValidBlockHeight,
        }),
      });

      const execBody = (await execRes.json()) as Partial<SwapExecuteResponse> & {
        error?: string;
      };

      if (!execRes.ok) {
        throw new Error(
          execBody.error || `Failed to submit signed transaction (HTTP ${execRes.status}).`
        );
      }

      if (execBody.signature) {
        setTxSignature(execBody.signature);
        setExplorerUrl(
          execBody.explorerUrl ?? `https://explorer.solana.com/tx/${execBody.signature}`
        );
      }
      if (execBody.slot) setTxSlot(execBody.slot);
      if (execBody.confirmationStatus) setConfirmationStatus(execBody.confirmationStatus);
      if (execBody.outputAmountResult) setRealizedOutputRaw(execBody.outputAmountResult);

      if (execBody.status === 'confirmed') {
        setPhase('confirmed');
        void wallet.refreshHoldings(true);
      } else if (execBody.status === 'pending' && execBody.signature) {
        pollAttemptsRef.current = 0;
        setPhase('pending');
      } else {
        throw new Error(
          execBody.error || 'Swap transaction failed during execution or on-chain settlement.'
        );
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete swap transaction.';
      setErrorMessage(message);
      setPhase('failed');
    }
  };

  if (!open || !activeQuote) return null;

  const displayQuote = activeQuote;
  const inUiNum = rawUnitsToDecimalNumber(displayQuote.inAmount, inputToken.decimals);
  const outUiNum = rawUnitsToDecimalNumber(displayQuote.outAmount, outputToken.decimals);
  const forwardRate = inUiNum > 0 && outUiNum > 0 ? outUiNum / inUiNum : 0;

  const absImpact =
    displayQuote.priceImpactPct != null ? Math.abs(displayQuote.priceImpactPct) : null;
  const impactTone =
    absImpact === null
      ? 'text-slate-300'
      : absImpact >= 3
        ? 'text-rose-400'
        : absImpact >= 1
          ? 'text-amber-300'
          : 'text-emerald-400';

  const totalNetworkLamports =
    (displayQuote.signatureFeeLamports ?? 0) +
    (displayQuote.prioritizationFeeLamports ?? 0) +
    (displayQuote.rentFeeLamports ?? 0);

  const canSubmit =
    wallet.isConnected &&
    !isQuoteExpired &&
    !hasInsufficientBalance &&
    displayQuote.status === 'quoted';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="swap-confirm-modal-title"
      onClick={() => {
        if (!isBusyPhase) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-[#0D131F] border border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div>
            <h2 id="swap-confirm-modal-title" className="text-base font-semibold text-slate-100">
              {phase === 'review' && 'Confirm Swap'}
              {phase === 'fetching-order' && 'Validating Live Quote'}
              {phase === 'awaiting-signature' && 'Approve in Phantom'}
              {phase === 'submitting' && 'Submitting Transaction'}
              {phase === 'pending' && 'Pending On-Chain Confirmation'}
              {phase === 'confirmed' && 'Swap Confirmed'}
              {phase === 'failed' && 'Swap Failed'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {wallet.shortAddress
                ? `Connected wallet: ${wallet.shortAddress}`
                : 'Wallet disconnected'}
            </p>
          </div>
          {!isBusyPhase && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close confirmation modal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Token Pair Summary Card */}
          <div className="p-4 rounded-xl bg-[#070B12] border border-slate-800/90 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <TokenAvatar
                  src={inputToken.icon ?? undefined}
                  name={inputToken.name}
                  symbol={inputToken.symbol}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-xs text-slate-400">You Pay</div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {inputToken.symbol}{' '}
                    <span className="font-normal text-slate-400">({inputToken.name})</span>
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-mono font-semibold text-slate-100 tabular-nums">
                  {formatRawTokenUnits(displayQuote.inAmount, inputToken.decimals)}{' '}
                  {inputToken.symbol}
                </div>
                {displayQuote.inUsdValue != null && (
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    ≈ {formatUsdDisplay(displayQuote.inUsdValue)}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 text-slate-600">
              <div className="h-px flex-1 bg-slate-800" />
              <ArrowRight className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <div className="h-px flex-1 bg-slate-800" />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <TokenAvatar
                  src={outputToken.icon ?? undefined}
                  name={outputToken.name}
                  symbol={outputToken.symbol}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-xs text-slate-400">
                    {phase === 'confirmed' && realizedOutputRaw
                      ? 'Received'
                      : 'You Receive (Estimated)'}
                  </div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {outputToken.symbol}{' '}
                    <span className="font-normal text-slate-400">({outputToken.name})</span>
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-mono font-semibold text-emerald-300 tabular-nums">
                  {formatRawTokenUnits(
                    realizedOutputRaw ?? displayQuote.outAmount,
                    outputToken.decimals
                  )}{' '}
                  {outputToken.symbol}
                </div>
                {displayQuote.outUsdValue != null && (
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    ≈ {formatUsdDisplay(displayQuote.outUsdValue)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quote Terms Breakdown */}
          {phase === 'review' && (
            <>
              <dl className="divide-y divide-slate-800/70 rounded-xl bg-[#070B12] border border-slate-800/90 px-4 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Exchange Rate</dt>
                  <dd className="font-mono text-slate-100 tabular-nums text-right">
                    1 {inputToken.symbol} ≈ {formatPrice(forwardRate).replace('$', '')}{' '}
                    {outputToken.symbol}
                  </dd>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">
                    Minimum Received ({(displayQuote.slippageBps / 100).toFixed(2)}% slippage)
                  </dt>
                  <dd className="font-mono font-medium text-slate-100 tabular-nums">
                    {formatRawTokenUnits(displayQuote.otherAmountThreshold, outputToken.decimals)}{' '}
                    {outputToken.symbol}
                  </dd>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Price Impact</dt>
                  <dd className={`font-mono font-semibold tabular-nums ${impactTone}`}>
                    {displayQuote.priceImpactPct !== null
                      ? `${displayQuote.priceImpactPct > 0 ? '+' : ''}${displayQuote.priceImpactPct.toFixed(4)}%`
                      : 'Unavailable'}
                  </dd>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Jupiter Swap / Router Fee</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">
                    {displayQuote.feeBps !== null
                      ? `${(displayQuote.feeBps / 100).toFixed(2)}% (${displayQuote.feeBps} bps)${
                          displayQuote.feeMintSymbol ? ` · ${displayQuote.feeMintSymbol}` : ''
                        }`
                      : 'None reported'}
                  </dd>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Est. Solana Network Fees</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">
                    {displayQuote.gasless ? (
                      <span className="text-emerald-400">Gasless RFQ (0 SOL)</span>
                    ) : totalNetworkLamports > 0 ? (
                      <span>{(totalNetworkLamports / 1_000_000_000).toFixed(6)} SOL</span>
                    ) : (
                      <span>~0.000005 SOL base</span>
                    )}
                  </dd>
                </div>
              </dl>

              {/* Dynamic Quote Change Warning */}
              <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>
                    <strong>Quote Notice:</strong> Live liquidity and prices can change before your
                    transaction confirms on Solana. Your final received amount may differ, bounded
                    by your {(displayQuote.slippageBps / 100).toFixed(2)}% slippage tolerance.
                  </p>
                  {!isQuoteExpired && (
                    <p className="text-[11px] font-mono text-amber-300/90 tabular-nums">
                      Preview quote freshness window: {secondsRemaining}s remaining (quote is
                      re-validated before signing).
                    </p>
                  )}
                </div>
              </div>

              {(!inputToken.isVerified || !outputToken.isVerified) && (
                <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    One or more selected tokens are unverified. Double-check both Solana mint
                    addresses before signing in Phantom.
                  </span>
                </div>
              )}

              {isQuoteExpired && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-3"
                >
                  <span>
                    This quote expired. Refresh the quote to fetch current Jupiter pricing before
                    approving.
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshQuote}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>
              )}

              {hasInsufficientBalance && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200"
                >
                  Insufficient {inputToken.symbol} balance in connected Phantom wallet.
                </div>
              )}

              {!wallet.isConnected && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200"
                >
                  Phantom wallet is disconnected. Reconnect your wallet to approve this swap.
                </div>
              )}
            </>
          )}

          {/* Active Signing / Submitting States */}
          {isBusyPhase && (
            <div className="p-4 rounded-xl bg-[#070B12] border border-slate-800 flex items-start gap-3">
              <Loader2 className="w-5 h-5 text-emerald-400 animate-spin shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-slate-100">
                  {phase === 'fetching-order' &&
                    'Re-validating latest quote & requesting transaction from Jupiter Swap API v2...'}
                  {phase === 'awaiting-signature' &&
                    'Waiting for your explicit signature approval in Phantom wallet...'}
                  {phase === 'submitting' &&
                    'Submitting signed transaction via Jupiter & checking Solana on-chain status...'}
                </div>
                <p className="text-slate-400">
                  {phase === 'awaiting-signature'
                    ? 'Inspect the exact balance changes inside the Phantom popup before clicking Approve.'
                    : 'Do not close this dialog until the request finishes.'}
                </p>
              </div>
            </div>
          )}

          {/* Pending On-Chain Confirmation State */}
          {phase === 'pending' && txSignature && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-amber-200">
                    Transaction Submitted — Waiting for On-Chain Confirmation
                  </div>
                  <p className="text-amber-100/80">
                    Your signed swap transaction was broadcast, and Solana RPC is still confirming
                    finality ({confirmationStatus ?? 'broadcast'}).
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-500/20 font-mono">
                <span className="text-amber-100">Sig: {shortenSolanaAddress(txSignature, 8)}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void pollTransactionStatus(txSignature, true);
                    }}
                    disabled={checkingStatus}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${checkingStatus ? 'animate-spin' : ''}`} />
                    <span>Check Status</span>
                  </button>
                  {explorerUrl && (
                    <a
                      href={explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#070B12] border border-amber-500/30 text-amber-200 hover:text-white"
                    >
                      <span>Solana Explorer</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Confirmed On-Chain State */}
          {phase === 'confirmed' && txSignature && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-200">
                    Swap Confirmed on Solana Mainnet
                  </div>
                  <p className="text-emerald-100/85">
                    Transaction verified on-chain (
                    <span className="font-mono">{confirmationStatus ?? 'confirmed'}</span>
                    {txSlot ? ` · slot ${txSlot}` : ''}). Your Phantom balances are refreshing.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20 font-mono">
                <div className="flex items-center gap-1.5 text-emerald-100">
                  <span>{shortenSolanaAddress(txSignature, 8)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopySignature(txSignature);
                    }}
                    aria-label="Copy transaction signature"
                    className="p-1 rounded hover:bg-emerald-500/20 text-emerald-300 cursor-pointer"
                  >
                    {copiedSig ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {explorerUrl && (
                  <a
                    href={explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 font-sans font-medium"
                  >
                    <span>View on Solana Explorer</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Failed State */}
          {phase === 'failed' && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-rose-200">Swap Did Not Complete</div>
                  <p className="text-rose-100/90 leading-relaxed">
                    {errorMessage || 'An unexpected error prevented the swap from completing.'}
                  </p>
                </div>
              </div>

              {explorerUrl && txSignature && (
                <div className="pt-2 border-t border-rose-500/20 flex items-center justify-between gap-2 font-mono">
                  <span className="text-rose-200">{shortenSolanaAddress(txSignature, 8)}</span>
                  <a
                    href={explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-rose-200 hover:text-white underline"
                  >
                    <span>Inspect on Solana Explorer</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Security Guarantee */}
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>
              Non-custodial: Phantom signs locally inside your extension. MemeScope never accesses
              seed phrases or private keys.
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-slate-800/80 bg-[#0A101B] flex flex-wrap items-center justify-end gap-2.5">
          {phase === 'review' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 bg-[#070B12] border border-slate-700 hover:border-slate-500 hover:text-slate-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => {
                  void handleApproveWithPhantom();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#04120B] bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Approve with Phantom</span>
              </button>
            </>
          )}

          {phase === 'failed' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 bg-[#070B12] border border-slate-700 hover:text-slate-100 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setPhase('review');
                  onRefreshQuote();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-[#04120B] bg-emerald-400 hover:bg-emerald-300 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Review Fresh Quote</span>
              </button>
            </>
          )}

          {(phase === 'confirmed' || phase === 'pending') && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
