export type PnlPoint = { t: number; pnl: number };

export type PortfolioTableRow = Record<string, unknown>;

export type CashBreakdown = {
  polymarket: number;
  kalshi: number;
  opinion: number;
  predictfun: number;
  hyperliquid: number;
  limitless: number;
  sxbet: number;
};

export const PORTFOLIO_SECTION_VALUES = [
  "profile",
  "cards",
  "pnl",
  "active_positions",
  "closed_positions",
  "activity",
] as const;

export type PortfolioSection = (typeof PORTFOLIO_SECTION_VALUES)[number];

export type PortfolioMetrics = {
  loadedSections: PortfolioSection[];
  requestedAddress: string;
  userAddress: string;
  profile: {
    name?: string;
    username?: string;
    pseudonym?: string;
    bio?: string;
    profileImage?: string;
    profileImageOptimized?: string;
    createdAt?: string;
    proxyWallet?: string;
  } | null;

  cards: {
    cashBalance: number;
    cashBreakdown: CashBreakdown;
    cashBalanceFormatted: string;
    positionsValue: number;
    positionsValueFormatted: string;
    predictionsCount: number;
    activePositionsCount: number;
    biggestWin: number | null;
    biggestWinFormatted: string;
    totalPnl: number;
    totalPnlFormatted: string;
    realizedPnl: number;
    realizedPnlFormatted: string;
    unrealizedPnl: number;
    unrealizedPnlFormatted: string;
    totalRoi: number;
    totalRoiFormatted: string;
    winRate: number;
    winRateFormatted: string;
    biggestLoss: number | null;
    biggestLossFormatted: string;
  };

  pnl: Record<
    "DAY" | "WEEK" | "MONTH" | "THREE_MONTH" | "ALL",
    { points: PnlPoint[]; delta: number; deltaFormatted: string }
  >;

  venueTimeseries: Partial<
    Record<
      | "polymarket"
      | "predictfun"
      | "kalshi"
      | "opinion"
      | "hyperliquid"
      | "limitless"
      | "sxbet",
      Record<"DAY" | "WEEK" | "MONTH" | "THREE_MONTH" | "ALL", PnlPoint[]>
    >
  >;
  venueStats: Partial<
    Record<
      | "polymarket"
      | "predictfun"
      | "kalshi"
      | "opinion"
      | "hyperliquid"
      | "limitless"
      | "sxbet",
      {
        positionsValue: number;
        totalPnl: number;
        unrealizedPnl: number;
        realizedPnl: number;
        predictionsCount: number;
        biggestWin: number | null;
        biggestLoss: number | null;
      }
    >
  >;

  tables: {
    activePositions: PortfolioTableRow[];
    claimablePositions: PortfolioTableRow[];
    closedPositions: PortfolioTableRow[];
    activity: PortfolioTableRow[];
  };
  activityDebug?: {
    requestedAddress: string;
    requestedCandidates: string[];
    profileExtractedCandidates: string[];
    resolvedAddress: string;
    primaryAddress: string;
    activityChosenDirectionByAddress: Record<string, "DESC" | "ASC" | null>;
    activityProbeDescMaxTsByAddress: Record<string, number | null>;
    activityProbeAscMaxTsByAddress: Record<string, number | null>;
    fetchedAddresses: string[];
    activityFetchedAddresses: string[];
    activityScopeUsed: "all" | "displayed";
    activityInferenceAddresses: string[];
    activityPrimaryAddress: string;
    activityResolvedAddress: string;
    latestActivityTs: number | null;
    staleRowsSuppressed: boolean;
    perAddressCounts: Record<string, number>;
    recentPrimaryCount: number;
    recentSecondaryCount: number;
    staleFeedDetected: boolean;
    oldRowCutoffApplied: boolean;
    rowsDroppedByOldCutoff: number;
    secondaryRedeemSuppressedCount: number;
    inferenceFailed: boolean;
    inferenceError: string | null;
    finalSelectionBreakdown: Record<string, number>;
    feedCount: number;
    inferredTransferCount: number;
    mergedCount: number;
    dedupedCount: number;
    scanStartBlock: number | null;
    scanEndBlock: number | null;
    chunksScanned: number;
    fullHistoryReached: boolean;
    inferenceStoppedBy: "target" | "budget" | "genesis" | null;
    rawLogsMatched: number;
    rowsAfterCounterpartyFilter: number;
    freshMode: boolean;
    inferenceSource: "rpc" | "polygonscan" | "blockscout" | "none";
    inferenceFallbackError: string | null;
  };

  partialErrors: Record<string, string | null>;
  fetchedAt: string;
};
