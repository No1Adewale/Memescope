import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  LogOut,
  RefreshCw,
  Wallet,
  X,
} from 'lucide-react';
import type { UsePhantomWalletResult } from '../hooks/usePhantomWallet';

interface PhantomWalletButtonProps {
  wallet: UsePhantomWalletResult;
  onOpenHoldings?: () => void;
}

function formatSolBalance(balance: number | null): string {
  if (balance === null || Number.isNaN(balance)) return '—';
  if (balance > 0 && balance < 0.0001) return '<0.0001';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(balance);
}

function formatUsdReadout(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Price unavailable';
  }
  if (value > 0 && value < 0.01) return '<$0.01';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function PhantomWalletButton({
  wallet,
  onOpenHoldings,
}: PhantomWalletButtonProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  // Close dropdown automatically if wallet disconnects externally
  useEffect(() => {
    if (!wallet.isConnected) {
      setMenuOpen(false);
      setCopied(false);
    }
  }, [wallet.isConnected]);

  const handleCopyAddress = async () => {
    if (!wallet.publicKey) return;
    try {
      await navigator.clipboard.writeText(wallet.publicKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked by browser permissions
    }
  };

  const handleDisconnect = async () => {
    setMenuOpen(false);
    await wallet.disconnect();
  };

  const formattedSol = formatSolBalance(wallet.solBalance);
  const updatedTimeLabel = wallet.balanceUpdatedAt
    ? new Date(wallet.balanceUpdatedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div ref={containerRef} className="relative shrink-0">
      {!wallet.isConnected ? (
        <button
          type="button"
          onClick={() => {
            void wallet.connect();
          }}
          disabled={wallet.isConnecting}
          aria-label="Connect Phantom Wallet"
          className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          <Wallet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="sm:hidden">
            {wallet.isConnecting ? 'Connecting...' : 'Connect'}
          </span>
          <span className="hidden sm:inline">
            {wallet.isConnecting ? 'Connecting...' : 'Connect Wallet'}
          </span>
        </button>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={`Connected Solana wallet ${wallet.shortAddress}${
              wallet.solBalance !== null ? `, balance ${formattedSol} SOL` : ''
            }`}
            className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 text-xs font-mono font-medium text-emerald-300 bg-[#0D131F] border border-emerald-500/35 hover:border-emerald-400/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline text-slate-100 tabular-nums">
              {wallet.isBalanceLoading && wallet.solBalance === null
                ? '...'
                : wallet.balanceError && wallet.solBalance === null
                  ? 'SOL —'
                  : `${formattedSol} SOL`}
            </span>
            <span className="hidden sm:inline text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="tabular-nums">{wallet.shortAddress}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                menuOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => {
              void wallet.refreshBalance();
            }}
            disabled={wallet.isBalanceLoading}
            title="Refresh SOL balance"
            aria-label="Refresh SOL balance"
            className="hidden sm:inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-emerald-300 bg-[#0D131F] border border-slate-800 hover:border-slate-700 disabled:opacity-50 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${wallet.isBalanceLoading ? 'animate-spin text-emerald-400' : ''}`}
              aria-hidden="true"
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Connected wallet options"
              className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-[#0D131F] border border-slate-800 rounded-xl shadow-2xl p-3.5 z-50 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Phantom Connected</div>
                  <div className="text-[11px] text-slate-400">Read-only Solana wallet</div>
                </div>
                <span className="text-[11px] font-mono text-emerald-400">Mainnet</span>
              </div>

              {/* SOL Balance & Portfolio Readout + Refresh */}
              <div className="p-2.5 rounded-lg bg-[#070B12] border border-slate-800/90 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">SOL Balance</span>
                  <button
                    type="button"
                    onClick={() => {
                      void wallet.refreshHoldings(true);
                    }}
                    disabled={wallet.isBalanceLoading || wallet.isHoldingsLoading}
                    aria-label="Refresh wallet SOL balance and portfolio"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${
                        wallet.isBalanceLoading || wallet.isHoldingsLoading ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {wallet.isBalanceLoading || wallet.isHoldingsLoading
                        ? 'Refreshing'
                        : 'Refresh'}
                    </span>
                  </button>
                </div>

                {wallet.isBalanceLoading && wallet.solBalance === null ? (
                  <div className="text-sm font-mono text-slate-400">Fetching SOL balance...</div>
                ) : wallet.balanceError ? (
                  <div className="space-y-1">
                    {wallet.solBalance !== null && (
                      <div className="text-base font-mono font-semibold text-slate-100 tabular-nums">
                        {formattedSol} SOL
                      </div>
                    )}
                    <div className="text-[11px] text-amber-300 leading-snug">
                      {wallet.balanceError}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-mono font-semibold text-slate-100 tabular-nums">
                        {formattedSol} SOL
                      </span>
                      <span className="text-xs font-mono text-emerald-300 tabular-nums">
                        {formatUsdReadout(wallet.solValueUsd)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span>Data by CoinGecko API</span>
                      {updatedTimeLabel && (
                        <span className="font-mono tabular-nums">Updated {updatedTimeLabel}</span>
                      )}
                    </div>
                  </div>
                )}

                {wallet.totalPortfolioValueUsd !== null && (
                  <div className="pt-1.5 mt-1 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">Est. Total Portfolio</span>
                    <span className="font-mono font-semibold text-slate-100 tabular-nums">
                      {formatUsdReadout(wallet.totalPortfolioValueUsd)}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] text-slate-400 mb-1">Public Address</div>
                <div className="px-2.5 py-2 rounded-lg bg-[#070B12] border border-slate-800 font-mono text-[11px] text-slate-200 break-all select-all">
                  {wallet.publicKey}
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pt-0.5">
                {onOpenHoldings && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenHoldings();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <span>View Portfolio Intelligence</span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {wallet.nonZeroTokenCount} SPL
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void handleCopyAddress();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#070B12] hover:bg-[#131B2B] border border-slate-800/80 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    )}
                    <span>{copied ? 'Address Copied' : 'Copy Public Address'}</span>
                  </span>
                  {copied && <span className="text-[11px] font-mono text-emerald-400">Done</span>}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void handleDisconnect();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/25 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Disconnect Wallet</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Friendly error / unavailable wallet notice */}
      {wallet.error && !wallet.isConnected && (
        <div
          role="alert"
          className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-[#0D131F] border border-amber-500/35 rounded-xl shadow-2xl p-3.5 z-50 text-xs"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1.5">
                <div className="font-medium text-slate-100">
                  {wallet.walletNotFound ? 'Phantom Not Installed' : 'Wallet Connection Notice'}
                </div>
                <p className="text-slate-300 leading-relaxed">{wallet.error}</p>
                {wallet.walletNotFound && (
                  <a
                    href="https://phantom.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
                  >
                    <span>Install Phantom Wallet</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={wallet.clearError}
              aria-label="Dismiss wallet notice"
              className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
