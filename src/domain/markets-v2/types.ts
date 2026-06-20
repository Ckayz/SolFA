export type MarketProvider =
  | "polymarket"
  | "kalshi"
  | "opinion"
  | "predictfun"
  | "probable"
  | "limitless"
  | "sxbet"
  | "gemini"
  | "alphaarcade"
  | "myriad"
  | "hydromancer";

export type TradeProvider = MarketProvider;

export type TradeMode = "single" | "compare";

export type TradeSurface = "page" | "popup";

export type MarketsFeedMode =
  | "all"
  | "compare"
  | "provider"
  | "movers"
  | "live"
  | "closesSoon"
  | "arbs";

export type CanonicalEventMode = TradeMode | MarketsFeedMode;

export type CanonicalCompleteness = "summary" | "full";

export type CanonicalSource =
  | "provider"
  | "matched-db"
  | "arbs-db"
  | "composite";

export type TradeSelectionSide = "YES" | "NO";

export type ProviderAvailabilityState = "open" | "closed" | "unknown";

export type ProviderAvailability = {
  state: ProviderAvailabilityState;
  reason?: string | null;
  asOfISO?: string | null;
};

export type ProviderInstrumentId = {
  instrumentKey: string;
  side?: TradeSelectionSide;
  tokenId?: string | null;
  ticker?: string | null;
  conditionId?: string | null;
  marketId?: string | null;
  settlementMint?: string | null;
};

// Price source label for compliance: tracks how each side's price was derived
export type PriceSource =
  | "best_ask"
  | "synthetic_ask"
  | "synthetic_complement"
  | "amm_buy_quote"
  | "last_trade"
  | "summary"
  | null;

export type ProviderQuoteModel = {
  bidCents: number | null;
  askCents: number | null;
  lastCents: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  asOfISO: string | null;
  priceSource: PriceSource;
};

export type ProviderChangeModel = {
  change1h: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
};

export type CanonicalOptionModel = {
  optionKey: string;
  label: string;
  order: number;
  providerIds: Partial<Record<MarketProvider, ProviderInstrumentId>>;
  providerQuotes: Partial<Record<MarketProvider, ProviderQuoteModel>>;
  changes: Partial<Record<MarketProvider, ProviderChangeModel>>;
};

export type CanonicalMarketStats = {
  volume24hUsd: number;
  liquidityUsd: number;
  volumeUsd?: number | null;
  openInterestUsd?: number | null;
  probability01?: number | null;
  spreadCents?: number | null;
};

export type ProviderMarketMetadata = {
  description?: string | null;
  resolutionRules?: string | null;
  eventId?: string | null;
  eventSlug?: string | null;
  marketSlug?: string | null;
  networkId?: string | null;
  // Myriad: "amm" (no order book) vs "ob" (CLOB with live depth). Drives the
  // trade page's live-orderbook stream + trade tape.
  tradingModel?: "amm" | "ob" | null;
  eventStartTime?: string | null;
  parentEventId?: string | null;
  parentEventSlug?: string | null;
  imageUrl?: string | null;
  tags?: string[] | null;
  marketType?: string | null;
  period?: string | null;
  outcomeId?: string | null;
  underlyingSymbols?: string[] | null;
  streamUrl?: string | null;
  priceToBeat?: number | null;
  priceToBeatHigh?: number | null;
  bucketLabel?: string | null;
  priceToBeatSource?: string | null;
  yesMint?: string | null;
  noMint?: string | null;
  settlementMint?: string | null;
  marketAddress?: string | null;
  fractionalTradingEnabled?: boolean | string | null;
  priceLevelStructure?: unknown;
  priceRanges?: unknown;
  /** True when per-market 24h volume is unavailable (e.g. Opinion child markets). */
  volume24hMissing?: boolean;
  hasRewards?: boolean | null;
  rewardsDailyRate?: number | null;
  rewardsMaxSpread?: number | null;
  rewardsMinSize?: number | null;
  rewardsCompetition?: number | null;
  rewardsSpread?: number | null;
};

export type CanonicalMarketModel = {
  marketKey: string;
  question: string;
  /** Provider-native full title from the source API. Preferred row label/title. */
  displayTitle?: string | null;
  /** Compact provider-native label (e.g., Polymarket groupItemTitle, Kalshi yes_sub_title). */
  shortLabel?: string | null;
  /** Provider-native section/group heading used to cluster related outcome rows. */
  groupTitle?: string | null;
  groupKey: string;
  providers: MarketProvider[];
  options: CanonicalOptionModel[];
  stats: CanonicalMarketStats;
  providerAvailability?: Partial<Record<MarketProvider, ProviderAvailability>>;
  providerMetadata?: Partial<Record<MarketProvider, ProviderMarketMetadata>>;
};

export type CanonicalEventModel = {
  eventKey: string;
  mode: CanonicalEventMode;
  title: string;
  category: string | null;
  closesAtISO: string | null;
  opensAtISO?: string | null;
  imageUrl: string | null;
  providers: MarketProvider[];
  markets: CanonicalMarketModel[];
  completeness: CanonicalCompleteness;
  source: CanonicalSource;
  sortScore: number | null;
  /**
   * Per-venue event keys resolved from a World Cup compare-cluster payload, used
   * to fetch a venue's own complete single-venue market when it is selected (the
   * compare model is Polymarket-keyed and lossily matched, so it can drop a
   * venue's outcomes). Optional; only populated for the WC compare-cluster source.
   */
  providerEventKeys?: Partial<Record<MarketProvider, string>>;
};

export type MarketsPopupEntity = "events" | "markets";

export type MarketsPopupFilters = {
  entity?: MarketsPopupEntity | null;
  probMin?: number | null;
  probMax?: number | null;
  volumeMin?: number | null;
  volumeMax?: number | null;
  volume24hMin?: number | null;
  volume24hMax?: number | null;
  liquidityMin?: number | null;
  liquidityMax?: number | null;
  closeInMaxHours?: number | null;
  ageMinHours?: number | null;
  ageMaxHours?: number | null;
  spreadMaxCents?: number | null;
  excludeCategories?: string[];
};

export type MarketsFeedRequest = {
  mode: MarketsFeedMode;
  provider?: MarketProvider;
  sort?: "new" | "trending";
  q?: string;
  filters?: MarketsPopupFilters;
  cursor?: string | null;
  limit?: number;
};

export type MarketsFeedResponse = {
  items: CanonicalEventModel[];
  nextCursor: string | null;
  hasMore: boolean;
  mode: MarketsFeedMode;
  unsupportedFilters?: string[];
  appliedFilters?: Record<string, unknown>;
};

export type TradeEventModel = CanonicalEventModel & {
  mode: TradeMode;
};

export type TradeMarketModel = CanonicalMarketModel;

export type TradeOptionModel = CanonicalOptionModel;

export type TradePopupPayload = {
  mode: TradeMode;
  provider?: TradeProvider;
  eventKey: string;
  marketKey?: string | null;
  optionKey?: string | null;
  side?: "BUY" | "SELL";
  /** Preselect YES/NO outcome when opening popup from sportsbook tiles */
  outcomeSide?: TradeSelectionSide;
};

export type QuoteInstrumentRequest = {
  instrumentKey: string;
  provider: TradeProvider;
  tokenId?: string | null;
  ticker?: string | null;
  conditionId?: string | null;
  side?: TradeSelectionSide;
};

export type QuoteInstrumentResponse = {
  instrumentKey: string;
  provider: TradeProvider;
  bidCents: number | null;
  askCents: number | null;
  lastCents: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  asOfISO: string | null;
};

export type QuoteResponse = {
  quotes: QuoteInstrumentResponse[];
  asOf: string;
};

export type ProviderTimeseriesRequest = {
  ids: string[];
  fidelity?: number;
  interval?: string;
};

export type ProviderTimeseriesPoint = {
  t: number;
  p: number;
};

export type ProviderTimeseriesResponse = {
  results: Array<{
    id: string;
    history: ProviderTimeseriesPoint[];
  }>;
};
