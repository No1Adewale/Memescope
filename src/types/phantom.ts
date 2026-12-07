import type { VersionedTransaction } from '@solana/web3.js';

export interface PhantomPublicKey {
  toBase58: () => string;
  toString: () => string;
}

export type PhantomEventName = 'connect' | 'disconnect' | 'accountChanged';

export type PhantomEventHandler = (publicKey?: PhantomPublicKey | null) => void;

export interface PhantomConnectOptions {
  onlyIfTrusted?: boolean;
}

export interface PhantomSolanaProvider {
  isPhantom?: boolean;
  isConnected?: boolean;
  publicKey?: PhantomPublicKey | null;
  connect: (options?: PhantomConnectOptions) => Promise<{ publicKey: PhantomPublicKey }>;
  disconnect: () => Promise<void>;
  signTransaction?: (transaction: VersionedTransaction) => Promise<VersionedTransaction>;
  on: (event: PhantomEventName, handler: PhantomEventHandler) => void;
  off?: (event: PhantomEventName, handler: PhantomEventHandler) => void;
  removeListener?: (event: PhantomEventName, handler: PhantomEventHandler) => void;
}

export interface SplTokenHolding {
  tokenAccount: string;
  mint: string;
  rawAmount: string;
  uiAmountString: string;
  uiAmount: number;
  decimals: number;
  program: 'spl-token' | 'spl-token-2022';
  isZero: boolean;
  verifiedMetadata?: {
    source: 'coingecko' | 'onchain';
    coingeckoId?: string;
    name?: string;
    symbol?: string;
  };
  priceUsd: number | null;
  priceChange24h: number | null;
  valueUsd: number | null;
}

export interface PortfolioAllocationItem {
  id: string;
  name: string;
  symbol: string;
  mint: string | null;
  coingeckoId: string | null;
  valueUsd: number;
  percentage: number;
  priceUsd: number;
  priceChange24h: number | null;
  quantityDisplay: string;
}

export interface SolanaHoldingsResponse {
  address: string;
  lamports: number;
  solBalance: number;
  solPriceUsd: number | null;
  solPriceChange24h: number | null;
  solValueUsd: number | null;
  totalPortfolioValueUsd: number | null;
  pricedAssetsCount: number;
  unpricedAssetsCount: number;
  priceSource: 'live-coingecko' | 'unavailable';
  priceNotice?: string;
  allocation: PortfolioAllocationItem[];
  slot: number | null;
  holdings: SplTokenHolding[];
  totalAccounts: number;
  nonZeroCount: number;
  fetchedAt: string;
  warning?: string;
}

declare global {
  interface Window {
    phantom?: {
      solana?: PhantomSolanaProvider;
    };
    solana?: PhantomSolanaProvider;
  }
}
