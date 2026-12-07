import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { shortenSolanaAddress } from '../hooks/usePhantomWallet';
import type { SolanaSwapToken, SwapTokensResponse } from '../types/swap';
import { formatPrice } from '../utils/formatters';
import { TokenAvatar } from './TokenAvatar';

interface SwapTokenModalProps {
  open: boolean;
  title: string;
  selectedMint: string;
  otherSideMint: string;
  directoryTokens: SolanaSwapToken[];
  balanceByMint: Map<string, number>;
  onSelect: (token: SolanaSwapToken) => void;
  onClose: () => void;
}

const POPULAR_MINTS = [
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
];

function formatTokenBalance(amount: number | undefined): string | null {
  if (amount === undefined || Number.isNaN(amount)) return null;
  if (amount === 0) return '0';
  if (amount > 0 && amount < 0.0001) return '<0.0001';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: amount >= 1000 ? 2 : 4,
  }).format(amount);
}

export function SwapTokenModal({
  open,
  title,
  selectedMint,
  otherSideMint,
  directoryTokens,
  balanceByMint,
  onSelect,
  onClose,
}: SwapTokenModalProps) {
  const [query, setQuery] = useState('');
  const [remoteTokens, setRemoteTokens] = useState<SolanaSwapToken[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [copiedMint, setCopiedMint] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setRemoteTokens([]);
      setSearching(false);
      setSearchNotice(null);
      return;
    }
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteTokens([]);
      setSearching(false);
      setSearchNotice(null);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchNotice(null);

    const timer = window.setTimeout(() => {
      fetch(`/api/swap/tokens?q=${encodeURIComponent(trimmed)}`)
        .then(async (res) => {
          if (!res.ok) throw new Error('Search unavailable');
          return (await res.json()) as SwapTokensResponse;
        })
        .then((data) => {
          if (cancelled) return;
          setRemoteTokens(data.tokens ?? []);
          setSearchNotice(data.notice ?? null);
          setSearching(false);
        })
        .catch(() => {
          if (cancelled) return;
          setSearching(false);
          setSearchNotice('Unable to query Jupiter token directory right now.');
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const popularTokens = useMemo(
    () =>
      POPULAR_MINTS.map((m) => directoryTokens.find((t) => t.mint === m)).filter(
        (t): t is SolanaSwapToken => Boolean(t)
      ),
    [directoryTokens]
  );

  const displayedTokens = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const byMint = new Map<string, SolanaSwapToken>();

    if (!trimmed) {
      for (const t of directoryTokens) {
        byMint.set(t.mint, t);
      }
    } else {
      for (const t of directoryTokens) {
        if (
          t.symbol.toLowerCase().includes(trimmed) ||
          t.name.toLowerCase().includes(trimmed) ||
          t.mint.toLowerCase().includes(trimmed)
        ) {
          byMint.set(t.mint, t);
        }
      }
      for (const r of remoteTokens) {
        if (!byMint.has(r.mint)) {
          byMint.set(r.mint, r);
        }
      }
    }

    const list = Array.from(byMint.values());
    list.sort((a, b) => {
      const aBal = balanceByMint.get(a.mint) ?? 0;
      const bBal = balanceByMint.get(b.mint) ?? 0;
      if ((aBal > 0) !== (bBal > 0)) return bBal > 0 ? 1 : -1;
      if (a.isVerified !== b.isVerified) return b.isVerified ? 1 : -1;
      const aPopular = POPULAR_MINTS.indexOf(a.mint);
      const bPopular = POPULAR_MINTS.indexOf(b.mint);
      if (aPopular !== -1 || bPopular !== -1) {
        if (aPopular === -1) return 1;
        if (bPopular === -1) return -1;
        return aPopular - bPopular;
      }
      return (b.liquidity ?? 0) - (a.liquidity ?? 0);
    });

    return list;
  }, [directoryTokens, remoteTokens, query, balanceByMint]);

  const handleCopyMint = async (mint: string) => {
    try {
      await navigator.clipboard.writeText(mint);
      setCopiedMint(mint);
      window.setTimeout(() => setCopiedMint(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="swap-token-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#0D131F] border border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div>
            <h2 id="swap-token-modal-title" className="text-base font-semibold text-slate-100">
              {title}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Always verify genuine Solana mint addresses before swapping.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close token selector"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Quick Picks */}
        <div className="p-4 border-b border-slate-800/80 space-y-3 bg-[#0A101B]">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symbol, name, or paste Solana mint address..."
              aria-label="Search Solana token by symbol, name, or mint address"
              className="w-full pl-10 pr-4 py-2.5 bg-[#070B12] border border-slate-800 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
            />
          </div>

          {popularTokens.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {popularTokens.map((token) => {
                const isSelected = token.mint === selectedMint;
                return (
                  <button
                    key={token.mint}
                    type="button"
                    onClick={() => {
                      onSelect(token);
                      onClose();
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#070B12] border-slate-800 text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono uppercase">{token.symbol}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Token List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
          {searching && (
            <div className="px-5 py-3 text-xs font-mono text-slate-400 border-b border-slate-800/60">
              Verifying token mints on Jupiter Tokens API v2...
            </div>
          )}

          {searchNotice && (
            <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-200">
              {searchNotice}
            </div>
          )}

          {displayedTokens.length === 0 && !searching ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm text-slate-300">No matching Solana tokens found</p>
              <p className="text-xs text-slate-500">
                Try searching by ticker (BONK, WIF, JUP) or paste a full SPL mint address.
              </p>
            </div>
          ) : (
            displayedTokens.map((token) => {
              const isSelected = token.mint === selectedMint;
              const isOtherSide = token.mint === otherSideMint;
              const bal = balanceByMint.get(token.mint);
              const balFormatted = formatTokenBalance(bal);

              return (
                <div
                  key={token.mint}
                  className={`px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-emerald-500/8' : 'hover:bg-[#131B2B]/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(token);
                      onClose();
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <TokenAvatar
                      src={token.icon ?? undefined}
                      name={token.name}
                      symbol={token.symbol}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {token.symbol}
                        </span>
                        <span className="text-xs text-slate-400 truncate">{token.name}</span>
                        {token.isVerified ? (
                          <ShieldCheck
                            className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                            aria-label="Verified Solana mint"
                          />
                        ) : (
                          <AlertTriangle
                            className="w-3.5 h-3.5 text-amber-400 shrink-0"
                            aria-label="Unverified Solana mint"
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-slate-500">
                        <span>{shortenSolanaAddress(token.mint, 6)}</span>
                        <span>·</span>
                        <span className={token.isVerified ? 'text-emerald-400/90' : 'text-amber-300'}>
                          {token.isVerified ? 'Verified' : 'Unverified'}
                        </span>
                        {isOtherSide && (
                          <>
                            <span>·</span>
                            <span className="text-slate-400">On opposite side (flips pair)</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      {balFormatted !== null ? (
                        <div className="text-xs font-mono font-medium text-slate-100 tabular-nums">
                          {balFormatted}
                        </div>
                      ) : token.usdPrice != null ? (
                        <div className="text-xs font-mono text-slate-400 tabular-nums">
                          {formatPrice(token.usdPrice)}
                        </div>
                      ) : null}
                      {isSelected && (
                        <div className="text-[10px] font-mono text-emerald-400">Selected</div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyMint(token.mint);
                      }}
                      title={`Copy mint address: ${token.mint}`}
                      aria-label={`Copy mint address for ${token.symbol}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-emerald-300 hover:bg-slate-800/80 cursor-pointer"
                    >
                      {copiedMint === token.mint ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
