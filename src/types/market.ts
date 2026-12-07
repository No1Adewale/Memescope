export type DataSourceKind = 'live' | 'sample';

export type TokenCategory = 'solana-meme' | 'major';

export interface MarketToken {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number;
  high_24h: number | null;
  low_24h: number | null;
  price_change_24h: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
  max_supply: number | null;
  ath: number | null;
  ath_change_percentage: number | null;
  ath_date: string | null;
  last_updated: string;
  sparkline_in_7d?: {
    price: number[];
  };
  category: TokenCategory;
}

export interface TrendingCoin {
  id: string;
  symbol: string;
  name: string;
  thumb: string;
  market_cap_rank: number | null;
  price_usd: number | null;
  price_change_24h: number | null;
  market_cap_str?: string;
  volume_str?: string;
}

export interface GlobalMarketSummary {
  total_market_cap_usd: number;
  total_volume_24h_usd: number;
  btc_dominance: number;
  market_cap_change_percentage_24h: number;
  active_cryptocurrencies: number;
}

export interface MarketOverviewResponse {
  source: DataSourceKind;
  provider: string;
  fetchedAt: string;
  sampleNotice?: string;
  solanaMemes: MarketToken[];
  benchmarks: MarketToken[];
  trending: TrendingCoin[];
  global: GlobalMarketSummary;
}

export interface ChartPoint {
  timestamp: number;
  price: number;
  volume?: number;
}

export interface TokenChartResponse {
  id: string;
  days: number;
  source: DataSourceKind;
  provider: string;
  fetchedAt: string;
  sampleNotice?: string;
  prices: ChartPoint[];
}

export interface TokenDetailResponse {
  source: DataSourceKind;
  provider: string;
  fetchedAt: string;
  sampleNotice?: string;
  token: MarketToken & {
    description?: string;
    homepage?: string;
    twitter_screen_name?: string;
    contract_address?: string;
    categories?: string[];
  };
}

export interface SearchResultToken {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number | null;
  thumb: string;
  source: DataSourceKind;
}
