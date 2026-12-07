import { useCallback, useEffect, useRef, useState } from 'react';
import type { VersionedTransaction } from '@solana/web3.js';
import type {
  PhantomPublicKey,
  PhantomSolanaProvider,
  PortfolioAllocationItem,
  SolanaHoldingsResponse,
  SplTokenHolding,
} from '../types/phantom';

const DISCONNECTED_FLAG_KEY = 'memescope_phantom_user_disconnected';

function getPhantomProvider(): PhantomSolanaProvider | null {
  if (typeof window === 'undefined') return null;

  const phantomProvider = window.phantom?.solana;
  if (phantomProvider?.isPhantom) {
    return phantomProvider;
  }

  const legacyProvider = window.solana;
  if (legacyProvider?.isPhantom) {
    return legacyProvider;
  }

  return null;
}

export function shortenSolanaAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

function getFriendlyWalletError(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const record = err as { code?: unknown; message?: unknown };
    const code = typeof record.code === 'number' ? record.code : undefined;
    const message = typeof record.message === 'string' ? record.message : '';

    if (code === 4001 || /user rejected|rejected the request|cancelled/i.test(message)) {
      return 'Connection request was cancelled in Phantom.';
    }
    if (code === -32002 || /already pending/i.test(message)) {
      return 'A connection prompt is already open in your Phantom extension.';
    }
    if (message.trim().length > 0) {
      return message;
    }
  }
  return 'Unable to connect to Phantom wallet. Please try again.';
}

interface SolanaBalanceApiResponse {
  address: string;
  lamports: number;
  solBalance: number;
  slot: number | null;
  fetchedAt: string;
}

export interface UsePhantomWalletResult {
  isInstalled: boolean;
  isConnecting: boolean;
  isConnected: boolean;
  publicKey: string | null;
  shortAddress: string | null;
  solBalance: number | null;
  solPriceUsd: number | null;
  solPriceChange24h: number | null;
  solValueUsd: number | null;
  totalPortfolioValueUsd: number | null;
  pricedAssetsCount: number;
  unpricedAssetsCount: number;
  priceSource: 'live-coingecko' | 'unavailable';
  priceNotice: string | null;
  allocation: PortfolioAllocationItem[];
  isBalanceLoading: boolean;
  balanceError: string | null;
  balanceUpdatedAt: string | null;
  holdings: SplTokenHolding[];
  totalTokenAccounts: number;
  nonZeroTokenCount: number;
  isHoldingsLoading: boolean;
  holdingsError: string | null;
  holdingsRateLimited: boolean;
  holdingsWarning: string | null;
  holdingsUpdatedAt: string | null;
  error: string | null;
  walletNotFound: boolean;
  clearError: () => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  refreshBalance: () => Promise<void>;
  refreshHoldings: (force?: boolean) => Promise<void>;
  signTransaction: (transaction: VersionedTransaction) => Promise<VersionedTransaction>;
}

export function usePhantomWallet(): UsePhantomWalletResult {
  const [provider, setProvider] = useState<PhantomSolanaProvider | null>(() =>
    getPhantomProvider()
  );
  const [publicKey, setPublicKey] = useState<string | null>(null);

  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [solPriceUsd, setSolPriceUsd] = useState<number | null>(null);
  const [solPriceChange24h, setSolPriceChange24h] = useState<number | null>(null);
  const [solValueUsd, setSolValueUsd] = useState<number | null>(null);
  const [totalPortfolioValueUsd, setTotalPortfolioValueUsd] = useState<number | null>(null);
  const [pricedAssetsCount, setPricedAssetsCount] = useState(0);
  const [unpricedAssetsCount, setUnpricedAssetsCount] = useState(0);
  const [priceSource, setPriceSource] = useState<'live-coingecko' | 'unavailable'>('unavailable');
  const [priceNotice, setPriceNotice] = useState<string | null>(null);
  const [allocation, setAllocation] = useState<PortfolioAllocationItem[]>([]);

  const [isBalanceLoading, setIsBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [balanceUpdatedAt, setBalanceUpdatedAt] = useState<string | null>(null);

  const [holdings, setHoldings] = useState<SplTokenHolding[]>([]);
  const [totalTokenAccounts, setTotalTokenAccounts] = useState(0);
  const [nonZeroTokenCount, setNonZeroTokenCount] = useState(0);
  const [isHoldingsLoading, setIsHoldingsLoading] = useState(false);
  const [holdingsError, setHoldingsError] = useState<string | null>(null);
  const [holdingsRateLimited, setHoldingsRateLimited] = useState(false);
  const [holdingsWarning, setHoldingsWarning] = useState<string | null>(null);
  const [holdingsUpdatedAt, setHoldingsUpdatedAt] = useState<string | null>(null);

  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [walletNotFound, setWalletNotFound] = useState(false);

  const activeAddressRef = useRef<string | null>(null);
  activeAddressRef.current = publicKey;

  const clearWalletTelemetry = useCallback(() => {
    setSolBalance(null);
    setSolPriceUsd(null);
    setSolPriceChange24h(null);
    setSolValueUsd(null);
    setTotalPortfolioValueUsd(null);
    setPricedAssetsCount(0);
    setUnpricedAssetsCount(0);
    setPriceSource('unavailable');
    setPriceNotice(null);
    setAllocation([]);
    setBalanceError(null);
    setBalanceUpdatedAt(null);
    setIsBalanceLoading(false);

    setHoldings([]);
    setTotalTokenAccounts(0);
    setNonZeroTokenCount(0);
    setHoldingsError(null);
    setHoldingsRateLimited(false);
    setHoldingsWarning(null);
    setHoldingsUpdatedAt(null);
    setIsHoldingsLoading(false);
  }, []);

  const loadHoldingsAndBalance = useCallback(
    async (address: string, signal?: AbortSignal, forceRefresh = false) => {
      setIsBalanceLoading(true);
      setIsHoldingsLoading(true);
      setBalanceError(null);
      setHoldingsError(null);
      setHoldingsRateLimited(false);
      setHoldingsWarning(null);

      try {
        const query = forceRefresh ? '?refresh=true' : '';
        const response = await fetch(
          `/api/solana/holdings/${encodeURIComponent(address)}${query}`,
          {
            signal,
            cache: 'no-store',
          }
        );

        const data = (await response.json()) as Partial<SolanaHoldingsResponse> & {
          error?: string;
        };

        if (!response.ok || typeof data.solBalance !== 'number') {
          const isRateLimit = response.status === 429;
          const errMessage =
            data.error ||
            (isRateLimit
              ? 'Solana RPC rate limit reached. Please wait a few seconds and click Refresh.'
              : `Solana RPC returned HTTP ${response.status}`);

          // Fallback: attempt standalone SOL balance lookup if token account query was rate-limited
          try {
            const balRes = await fetch(`/api/solana/balance/${encodeURIComponent(address)}`, {
              signal,
              cache: 'no-store',
            });
            const balData = (await balRes.json()) as Partial<SolanaBalanceApiResponse>;
            if (
              balRes.ok &&
              typeof balData.solBalance === 'number' &&
              !signal?.aborted &&
              activeAddressRef.current === address
            ) {
              setSolBalance(balData.solBalance);
              setBalanceUpdatedAt(balData.fetchedAt ?? new Date().toISOString());
              setBalanceError(null);
            } else if (!signal?.aborted && activeAddressRef.current === address) {
              setBalanceError(errMessage);
            }
          } catch {
            if (!signal?.aborted && activeAddressRef.current === address) {
              setBalanceError(errMessage);
            }
          }

          if (!signal?.aborted && activeAddressRef.current === address) {
            setHoldingsRateLimited(isRateLimit);
            setHoldingsError(errMessage);
          }
          return;
        }

        if (signal?.aborted || activeAddressRef.current !== address) {
          return;
        }

        const fetchedAt = data.fetchedAt ?? new Date().toISOString();
        setSolBalance(data.solBalance);
        setSolPriceUsd(typeof data.solPriceUsd === 'number' ? data.solPriceUsd : null);
        setSolPriceChange24h(
          typeof data.solPriceChange24h === 'number' ? data.solPriceChange24h : null
        );
        setSolValueUsd(typeof data.solValueUsd === 'number' ? data.solValueUsd : null);
        setTotalPortfolioValueUsd(
          typeof data.totalPortfolioValueUsd === 'number' ? data.totalPortfolioValueUsd : null
        );
        setPricedAssetsCount(Number(data.pricedAssetsCount ?? 0));
        setUnpricedAssetsCount(Number(data.unpricedAssetsCount ?? 0));
        setPriceSource(data.priceSource === 'live-coingecko' ? 'live-coingecko' : 'unavailable');
        setPriceNotice(data.priceNotice ?? null);
        setAllocation(Array.isArray(data.allocation) ? data.allocation : []);
        setBalanceUpdatedAt(fetchedAt);
        setBalanceError(null);

        setHoldings(Array.isArray(data.holdings) ? data.holdings : []);
        setTotalTokenAccounts(Number(data.totalAccounts ?? 0));
        setNonZeroTokenCount(Number(data.nonZeroCount ?? 0));
        setHoldingsUpdatedAt(fetchedAt);
        setHoldingsWarning(data.warning ?? null);
        setHoldingsError(null);
        setHoldingsRateLimited(false);
      } catch (err) {
        if (signal?.aborted) return;
        if (activeAddressRef.current !== address) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to fetch Solana holdings from RPC.';
        setBalanceError(message);
        setHoldingsError(message);
      } finally {
        if (!signal?.aborted && activeAddressRef.current === address) {
          setIsBalanceLoading(false);
          setIsHoldingsLoading(false);
        }
      }
    },
    []
  );

  // Automatically fetch SOL balance and SPL token holdings when connected publicKey changes
  useEffect(() => {
    if (!publicKey) {
      clearWalletTelemetry();
      return;
    }

    setSolBalance(null);
    setSolPriceUsd(null);
    setSolPriceChange24h(null);
    setSolValueUsd(null);
    setTotalPortfolioValueUsd(null);
    setPricedAssetsCount(0);
    setUnpricedAssetsCount(0);
    setPriceSource('unavailable');
    setPriceNotice(null);
    setAllocation([]);
    setHoldings([]);
    setTotalTokenAccounts(0);
    setNonZeroTokenCount(0);

    const controller = new AbortController();
    void loadHoldingsAndBalance(publicKey, controller.signal, false);

    return () => {
      controller.abort();
    };
  }, [publicKey, loadHoldingsAndBalance, clearWalletTelemetry]);

  // Detect Phantom provider on mount and when extension finishes injecting
  useEffect(() => {
    const syncProvider = () => {
      const detected = getPhantomProvider();
      if (detected) {
        setProvider(detected);
        setWalletNotFound(false);
      }
    };

    syncProvider();

    const timer = window.setTimeout(syncProvider, 400);
    window.addEventListener('phantom#initialized', syncProvider);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('phantom#initialized', syncProvider);
    };
  }, []);

  // Subscribe to Phantom connect, disconnect, and accountChanged events + trusted reconnect
  useEffect(() => {
    if (!provider) return;

    const handleConnect = (pk?: PhantomPublicKey | null) => {
      const resolved = pk?.toBase58() ?? provider.publicKey?.toBase58() ?? null;
      if (resolved) {
        setPublicKey(resolved);
        setError(null);
        setWalletNotFound(false);
      }
    };

    const handleDisconnect = () => {
      setPublicKey(null);
      clearWalletTelemetry();
    };

    const handleAccountChanged = (nextPk?: PhantomPublicKey | null) => {
      if (nextPk) {
        setPublicKey(nextPk.toBase58());
        setError(null);
      } else {
        setPublicKey(null);
        clearWalletTelemetry();
        setError(
          'Phantom switched to an unconnected account or locked. Click Connect Wallet to reconnect.'
        );
      }
    };

    provider.on('connect', handleConnect);
    provider.on('disconnect', handleDisconnect);
    provider.on('accountChanged', handleAccountChanged);

    if (provider.isConnected && provider.publicKey) {
      setPublicKey(provider.publicKey.toBase58());
    } else {
      let userDisconnected = false;
      try {
        userDisconnected = localStorage.getItem(DISCONNECTED_FLAG_KEY) === 'true';
      } catch {
        userDisconnected = false;
      }
      if (!userDisconnected) {
        provider
          .connect({ onlyIfTrusted: true })
          .then((res) => {
            if (res?.publicKey) {
              setPublicKey(res.publicKey.toBase58());
            }
          })
          .catch(() => {
            // Silent ignore for eager trusted check when site is not yet approved
          });
      }
    }

    return () => {
      const remove = provider.removeListener ?? provider.off;
      if (remove) {
        remove.call(provider, 'connect', handleConnect);
        remove.call(provider, 'disconnect', handleDisconnect);
        remove.call(provider, 'accountChanged', handleAccountChanged);
      }
    };
  }, [provider, clearWalletTelemetry]);

  const clearError = useCallback(() => {
    setError(null);
    setWalletNotFound(false);
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    setWalletNotFound(false);

    const activeProvider = getPhantomProvider() ?? provider;
    if (!activeProvider) {
      setProvider(null);
      setWalletNotFound(true);
      setError('Phantom wallet extension was not detected in this browser.');
      return;
    }

    setProvider(activeProvider);
    setIsConnecting(true);

    try {
      const response = await activeProvider.connect();
      const address = response?.publicKey?.toBase58() ?? activeProvider.publicKey?.toBase58();
      if (!address) {
        throw new Error('Phantom did not return a public wallet address.');
      }
      try {
        localStorage.removeItem(DISCONNECTED_FLAG_KEY);
      } catch {
        // ignore storage errors
      }
      setPublicKey(address);
      setError(null);
    } catch (err) {
      setError(getFriendlyWalletError(err));
    } finally {
      setIsConnecting(false);
    }
  }, [provider]);

  const disconnect = useCallback(async () => {
    setError(null);
    try {
      localStorage.setItem(DISCONNECTED_FLAG_KEY, 'true');
    } catch {
      // ignore storage errors
    }

    const activeProvider = getPhantomProvider() ?? provider;
    try {
      if (activeProvider) {
        await activeProvider.disconnect();
      }
    } catch {
      // Even if provider disconnect throws, clear local connected state
    } finally {
      setPublicKey(null);
      clearWalletTelemetry();
    }
  }, [provider, clearWalletTelemetry]);

  const refreshHoldings = useCallback(
    async (force = true) => {
      if (!publicKey) return;
      await loadHoldingsAndBalance(publicKey, undefined, force);
    },
    [publicKey, loadHoldingsAndBalance]
  );

  const refreshBalance = useCallback(async () => {
    await refreshHoldings(true);
  }, [refreshHoldings]);

  const signTransaction = useCallback(
    async (transaction: VersionedTransaction): Promise<VersionedTransaction> => {
      const activeProvider = getPhantomProvider() ?? provider;
      if (!activeProvider || !publicKey) {
        throw new Error('Phantom wallet must be connected to sign this swap transaction.');
      }
      if (typeof activeProvider.signTransaction !== 'function') {
        throw new Error(
          'Your Phantom wallet provider does not support signTransaction in this browser.'
        );
      }

      try {
        return await activeProvider.signTransaction(transaction);
      } catch (err) {
        if (typeof err === 'object' && err !== null) {
          const rec = err as { code?: unknown; message?: unknown };
          const code = typeof rec.code === 'number' ? rec.code : undefined;
          const msg = typeof rec.message === 'string' ? rec.message : '';
          if (code === 4001 || /user rejected|rejected the request|cancelled|declined/i.test(msg)) {
            throw new Error('Transaction signature was cancelled in Phantom.');
          }
          if (msg.trim().length > 0) {
            throw new Error(msg);
          }
        }
        throw new Error('Phantom failed to sign the transaction.');
      }
    },
    [provider, publicKey]
  );

  return {
    isInstalled: Boolean(provider),
    isConnecting,
    isConnected: Boolean(publicKey),
    publicKey,
    shortAddress: publicKey ? shortenSolanaAddress(publicKey) : null,
    solBalance,
    solPriceUsd,
    solPriceChange24h,
    solValueUsd,
    totalPortfolioValueUsd,
    pricedAssetsCount,
    unpricedAssetsCount,
    priceSource,
    priceNotice,
    allocation,
    isBalanceLoading,
    balanceError,
    balanceUpdatedAt,
    holdings,
    totalTokenAccounts,
    nonZeroTokenCount,
    isHoldingsLoading,
    holdingsError,
    holdingsRateLimited,
    holdingsWarning,
    holdingsUpdatedAt,
    error,
    walletNotFound,
    clearError,
    connect,
    disconnect,
    refreshBalance,
    refreshHoldings,
    signTransaction,
  };
}
