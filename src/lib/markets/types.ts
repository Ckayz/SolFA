// src/lib/markets/types.ts

// --------------------
// Unified Search Types (The Aggregator Contract)
// --------------------

export type UnifiedMarketSource =
  | "matched"
  | "polymarket"
  | "kalshi"
  | "opinion"
  | "gemini"
  | "predictfun"
  | "limitless"
  | "myriad"
  | "hydromancer";

export type UnifiedMarketProviderId =
  | "polymarket"
  | "kalshi"
  | "opinion"
  | "gemini"
  | "predictfun"
  | "limitless"
  | "myriad"
  | "sxbet"
  | "hydromancer";

export interface UnifiedMarket {
  // Unique ID to prevent React key duplications
  // Format: "match:123" or "poly:0x..." or "kalshi:ticker"
  uniqueId: string;

  // Display Information
  title: string;
  subTitle?: string;
  outcomeTitle?: string; // e.g., "Yes/No" or "Trump/Harris"
  displayOutcomeLabel?: string | null;

  // Data for Sorting & Badges
  volumeUsd: number; // Normalized 24h volume
  volume24hUsd?: number; // Explicit 24h volume for richer UIs
  totalVolumeUsd?: number | null; // Lifetime total volume when available
  priceProbability?: number | null; // Representative yes price (0..1)
  liquidityUsd: number; // Normalized liquidity
  closesAtIso?: string; // ISO Date string
  resolutionAtIso?: string; // ISO Date string (resolution/close)
  spark7d?: number[]; // lightweight sparkline data for compact charts
  imageUrl?: string | null;
  providerIds?: UnifiedMarketProviderId[];

  // The crucial discriminator
  source: UnifiedMarketSource;

  // Navigation slugs (so the UI knows where to click)
  slug: string; // e.g. "polymarket/donald-trump"
  eventKey?: string; // Specific ID for the provider
  // Optional provider-specific market identifiers used for chart fallbacks.
  polyMarketKey?: string;
  kalshiTicker?: string;
  geminiTicker?: string;
  predictfunId?: string;
  limitlessId?: string;
  myriadId?: string;
  hydromancerId?: string;
}

// --------------------
// JSON helpers
// --------------------
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type JsonObject = { [key: string]: JsonValue };

// --------------------
// UI / app types
// --------------------
export type Venue = {
  id?: string;
  provider: string;

  // display
  title?: string;
  imageUrl?: string | null;

  // prices (usually probability 0..1)
  yes?: number | null;
  no?: number | null;
  yesPriceSource?: string | null;
  noPriceSource?: string | null;

  // USD
  liquidity?: number | null;
  volume24h?: number | null;
  volumeTotal?: number | null; // Lifetime total volume

  // Polymarket token ids (if available)
  yesTokenId?: string | null;
  noTokenId?: string | null;
  priceToBeat?: number | null;
  priceToBeatSource?: string | null;

  // Helpful IDs for downstream metrics / details
  kalshiTicker?: string | null;
  geminiTicker?: string | null;
  polyMarketKey?: string | null;
  polySlug?: string | null;
  polyConditionId?: string | null;
  polyEventId?: string | null; // Polymarket event ID for navigation
  opinionMarketKey?: string | null;
  opinionEventId?: string | null;
  predictfunId?: string | null;
  limitlessId?: string | null;
  myriadId?: string | null;
  hydromancerId?: string | null;
  myriadSlug?: string | null;
  myriadOutcomeLabel?: string | null;
  volume24hContracts?: number | null;
  hasRewards?: boolean | null;
  rewardsDailyRate?: number | null;
  rewardsNativeDailyRate?: number | null;
  rewardsEarnings?: number | null;
  rewardsMaxSpread?: number | null;
  rewardsMinSize?: number | null;
  rewardsCompetition?: number | null;
  rewardsSpread?: number | null;
  rewardsConfigJson?: JsonValue | null;
};

export type MarketCluster = {
  id: string;
  title: string;
  topic?: string;
  subcategoryKey?: string;
  streamUrl?: string | null;
  confidence?: number; // 0..1
  resolver?: string;
  closesAtISO?: string | null;
  startTimeISO?: string | null;
  venues: Venue[];
  watchlistKey?: string; // <- store market_groups.group_key here
  eventKey?: string;
  displayOutcomeLabel?: string | null;
  display_outcome_label?: string | null;
  displayOutcomeMarketKey?: string | null;
  display_outcome_market_key?: string | null;
  marketCompareKey?: string | null;
  market_compare_key?: string | null;
  outcomeTitle?: string | null;
  outcome?: string | null;
  marketTitle?: string | null;
  subtitle?: string | null;
  label?: string | null;
  venue?: string | null;
  expandEventKey?: string | null;
  expandKey?: string | null;
  watchKey?: string | null;
  metricsSourceId?: string;
  selectedOutcomeId?: string | null;
  /** Raw outcome labels from API (preserved for client-side flattening) */
  outcomesJson?: string[];
  /** Raw outcome prices (0..1) from API (preserved for client-side flattening) */
  outcomePricesJson?: number[];
  /**
   * Polymarket YES token id per outcome, aligned 1:1 with `outcomesJson`.
   * Used to stream live odds for multi-outcome (e.g. soccer 1X2) markets where
   * each outcome is its own binary child market. See `src/lib/markets/worldCup.ts`.
   */
  outcomeTokenIds?: string[];
  agg_liquidity?: number | null;
  agg_vol24h?: number | null;
  agg_vol_total?: number | null; // Aggregated lifetime total volume
  price_change_24h?: number | null;
  price_change_7d?: number | null;
  price_change_30d?: number | null;
  computed_rep_price?: number | null;
  quoteYesPrice?: number | null;
  quote_yes_price?: number | null;
  quoteNoPrice?: number | null;
  quote_no_price?: number | null;
  computed_rep_close_time?: string | null;
  computed_is_closed?: boolean | null;
  spark_7d?: number[] | null;

  // Number of outcomes/markets in the event (for "+N" badge)
  agg_markets_count?: number;

  // Live sports game state (from Gamma Events API)
  gameScore?: string | null; // e.g. "3-16"
  gamePeriod?: string | null; // e.g. "Q4", "2H"
  gameElapsed?: string | null; // e.g. "5:18"
  gameStatus?: string | null; // e.g. "InProgress", "HalfTime"

  // Allow additional fields from API
  [key: string]: unknown;
};

// --------------------
// Legacy / existing API shapes (keep for compatibility)
// --------------------
export type ApiMember = {
  market_pk: number | string;
  venue: string;
  display?: string | null;
  question?: string | null;
  image_url?: string | null;
  resolution_ts?: string | null;
  volume_24h?: number | null;
  liquidity?: number | null;
  yes?: { bid?: number | null; ask?: number | null } | null;
  no?: { bid?: number | null; ask?: number | null } | null;
};

export type ApiRow = {
  cluster_id: number | string;
  cluster_title: string | null;
  size?: number;
  members: ApiMember[];
};

export type ApiResponse = {
  count: number;
  rows: ApiRow[];
};

// --------------------
// New feed API shapes (Supabase-backed)
// --------------------
export type MatchGroup = {
  key: string;
  count: number;
  rows: JsonObject[];
};

export type MarketsFeedResponse = {
  totalGroups: number;
  groups: MatchGroup[];
};

export type ArbFeedResponse = {
  totalRows: number;
  rows: JsonObject[];
};

// --------------------
// Minimal DB row types (manual typing, no supabase CLI needed)
// --------------------
export type MarketMatchesRow = {
  id: string;
  platform_a_key: string;
  market_a_key: string;
  platform_b_key: string;
  market_b_key: string;
  match_key: string;
  row_json: JsonObject;
  created_at: string;
  updated_at: string;
};

export type UserWatchlistRow = {
  id: string;
  user_id: string;
  match_id: string;
  note: string | null;
  created_at: string;
};
