export interface SwapTokenAudit {
  mintAuthorityDisabled: boolean | null;
  freezeAuthorityDisabled: boolean | null;
  topHoldersPercentage: number | null;
}

export interface SolanaSwapToken {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  icon?: string | null;
  isVerified: boolean;
  verificationSource: 'jupiter' | 'coingecko' | 'onchain' | 'unverified';
  tags: string[];
  tokenProgram?: string;
  usdPrice?: number | null;
  liquidity?: number | null;
  coingeckoId?: string | null;
  audit?: SwapTokenAudit;
}

export interface SwapTokensResponse {
  tokens: SolanaSwapToken[];
  source: 'jupiter-v2' | 'core-verified';
  fetchedAt: string;
  notice?: string;
}

export interface SwapRouteLeg {
  percent: number;
  bps: number;
  usdValue: number | null;
  ammKey: string;
  label: string;
  inputMint: string;
  inputSymbol: string;
  outputMint: string;
  outputSymbol: string;
  inAmount: string;
  outAmount: string;
}

export interface JupiterSwapQuoteResponse {
  mode: 'quote-only';
  status: 'quoted' | 'unavailable';
  unavailableReason?: string;
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: 'ExactIn' | 'ExactOut';
  slippageBps: number;
  priceImpactPct: number | null;
  inUsdValue: number | null;
  outUsdValue: number | null;
  swapUsdValue: number | null;
  feeBps: number | null;
  feeMint: string | null;
  feeMintSymbol: string | null;
  signatureFeeLamports: number;
  prioritizationFeeLamports: number;
  rentFeeLamports: number;
  gasless: boolean;
  router: string | null;
  swapType: string | null;
  guaranteedPrice: boolean;
  routePlan: SwapRouteLeg[];
  fetchedAt: string;
  inputTokenMeta?: SolanaSwapToken | null;
  outputTokenMeta?: SolanaSwapToken | null;
}

export interface JupiterSwapOrderResponse {
  quote: JupiterSwapQuoteResponse;
  transaction: string | null;
  requestId: string | null;
  lastValidBlockHeight: string | null;
  taker: string;
  errorCode?: number;
  errorMessage?: string;
}

export interface SwapExecuteRequest {
  signedTransaction: string;
  requestId: string;
  lastValidBlockHeight?: string | null;
}

export interface SwapExecuteResponse {
  status: 'confirmed' | 'pending' | 'failed';
  signature: string | null;
  slot: string | null;
  confirmationStatus: 'processed' | 'confirmed' | 'finalized' | null;
  error: string | null;
  code: number | null;
  inputAmountResult: string | null;
  outputAmountResult: string | null;
  explorerUrl: string | null;
}

export interface SwapTxStatusResponse {
  signature: string;
  status: 'confirmed' | 'pending' | 'failed';
  confirmationStatus: 'processed' | 'confirmed' | 'finalized' | null;
  slot: string | null;
  error: string | null;
  explorerUrl: string;
}

