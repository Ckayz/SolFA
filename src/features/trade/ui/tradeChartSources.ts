import type {
  ProviderInstrumentId,
  ProviderQuoteModel,
  TradeMarketModel,
  TradeMode,
  TradeOptionModel,
  TradeProvider,
} from "../../../domain/markets-v2/types";

type ChartProvider = Exclude<TradeProvider, never>;

export type TradeChartIds = {
  poly: string | null;
  kalshi: string | null;
  gemini: string | null;
  myriadMarketId: string | null;
  myriadMarketSlug: string | null;
  myriadOutcomeLabel: string | null;
  opinion: string | null;
  predictfun: string | null;
  limitless: string | null;
  hydromancer: string | null;
  sxbet: string | null;
};

type ChartSnapshotPrices = Partial<
  Record<
    | "polymarket"
    | "kalshi"
    | "gemini"
    | "myriad"
    | "opinion"
    | "predictfun"
    | "limitless"
    | "hydromancer"
    | "sxbet",
    number | undefined
  >
>;

type ChartSource = {
  ids: ProviderInstrumentId | null;
  owner: TradeOptionModel | null;
  quote: ProviderQuoteModel | null;
};

function hasExecutableIdentifier(
  provider: TradeProvider,
  ids: ProviderInstrumentId | undefined,
): boolean {
  if (!ids?.instrumentKey) return false;

  if (provider === "polymarket" || provider === "opinion") {
    return Boolean(ids.tokenId);
  }
  if (provider === "kalshi" || provider === "gemini") {
    return Boolean(ids.tokenId || ids.ticker);
  }
  if (
    provider === "predictfun" ||
    provider === "limitless" ||
    provider === "hydromancer"
  ) {
    return Boolean(ids.marketId || ids.tokenId);
  }
  if (provider === "myriad") {
    return Boolean(ids.marketId || ids.tokenId);
  }
  return false;
}

function matchesYesSide(
  provider: TradeProvider,
  ids: ProviderInstrumentId | undefined,
): boolean {
  if (!ids) return false;
  if (!ids.side) {
    if (provider === "polymarket") return false;
    if (provider === "myriad") return true;
    return true;
  }
  return ids.side === "YES";
}

function getYesSideInstrument(args: {
  market: TradeMarketModel | null;
  option: TradeOptionModel | null;
  provider: TradeProvider;
}): ProviderInstrumentId | null {
  const { market, option, provider } = args;
  if (!market || !option) return null;

  const direct = option.providerIds[provider];
  if (
    hasExecutableIdentifier(provider, direct) &&
    matchesYesSide(provider, direct)
  ) {
    return direct ?? null;
  }

  for (const candidate of market.options) {
    const ids = candidate.providerIds[provider];
    if (!hasExecutableIdentifier(provider, ids)) continue;
    if (!matchesYesSide(provider, ids)) continue;
    return ids ?? null;
  }

  return null;
}

function findChartSource(args: {
  market: TradeMarketModel | null;
  option: TradeOptionModel | null;
  provider: ChartProvider;
}): ChartSource {
  const { market, option, provider } = args;
  if (!market || !option) {
    return { ids: null, owner: null, quote: null };
  }

  const executable = getYesSideInstrument({
    market,
    option,
    provider,
  });

  if (executable?.instrumentKey) {
    const owner =
      market.options.find(
        (candidate) =>
          candidate.providerIds[provider]?.instrumentKey ===
          executable.instrumentKey,
      ) ?? option;

    return {
      ids: owner.providerIds[provider] ?? executable,
      owner,
      quote: owner.providerQuotes[provider] ?? null,
    };
  }

  return {
    ids: option.providerIds[provider] ?? null,
    owner: option,
    quote: option.providerQuotes[provider] ?? null,
  };
}

function bestQuotePrice01(
  quote: ProviderQuoteModel | null | undefined,
  provider?: TradeProvider,
): number | undefined {
  const cents =
    provider === "hydromancer"
      ? (quote?.bidCents ?? quote?.lastCents ?? quote?.askCents)
      : (quote?.askCents ?? quote?.lastCents ?? quote?.bidCents);
  return cents != null && Number.isFinite(cents) ? cents / 100 : undefined;
}

export function resolveTradeChartIds(args: {
  market: TradeMarketModel | null;
  option: TradeOptionModel | null;
  mode: TradeMode;
  routeProvider?: TradeProvider;
  fallbackLimitlessMarketId?: string | null;
  myriadMarketSlug?: string | null;
}): TradeChartIds {
  const {
    market,
    option,
    mode,
    routeProvider,
    fallbackLimitlessMarketId = null,
    myriadMarketSlug = null,
  } = args;

  if (!option) {
    return {
      poly: null,
      kalshi: null,
      gemini: null,
      myriadMarketId: null,
      myriadMarketSlug: null,
      myriadOutcomeLabel: null,
      opinion: null,
      predictfun: null,
      limitless: null,
      hydromancer: null,
      sxbet: null,
    };
  }

  const polymarket = findChartSource({
    market,
    option,
    provider: "polymarket",
  });
  const kalshi = findChartSource({ market, option, provider: "kalshi" });
  const gemini = findChartSource({ market, option, provider: "gemini" });
  const opinion = findChartSource({ market, option, provider: "opinion" });
  const predictfun = findChartSource({
    market,
    option,
    provider: "predictfun",
  });
  const limitless = findChartSource({ market, option, provider: "limitless" });
  const hydromancer = findChartSource({
    market,
    option,
    provider: "hydromancer",
  });
  const myriad = findChartSource({ market, option, provider: "myriad" });
  const sxbet = findChartSource({ market, option, provider: "sxbet" });

  const ids: TradeChartIds = {
    poly: polymarket.ids?.tokenId ?? null,
    kalshi: kalshi.ids?.ticker ?? null,
    gemini: gemini.ids?.ticker ?? null,
    myriadMarketId:
      myriad.ids?.marketId ?? option.providerIds.myriad?.marketId ?? null,
    myriadMarketSlug: myriadMarketSlug,
    myriadOutcomeLabel: myriad.owner?.label ?? option.label ?? null,
    opinion: opinion.ids?.tokenId ?? null,
    predictfun: predictfun.ids?.tokenId ?? predictfun.ids?.marketId ?? null,
    limitless:
      limitless.ids?.marketId ??
      fallbackLimitlessMarketId ??
      limitless.ids?.tokenId ??
      null,
    hydromancer: hydromancer.ids?.tokenId ?? hydromancer.ids?.marketId ?? null,
    sxbet: sxbet.ids?.marketId ?? sxbet.ids?.tokenId ?? null,
  };

  if (mode === "single" && routeProvider) {
    return {
      poly: routeProvider === "polymarket" ? ids.poly : null,
      kalshi: routeProvider === "kalshi" ? ids.kalshi : null,
      gemini: routeProvider === "gemini" ? ids.gemini : null,
      myriadMarketId: routeProvider === "myriad" ? ids.myriadMarketId : null,
      myriadMarketSlug:
        routeProvider === "myriad" ? ids.myriadMarketSlug : null,
      myriadOutcomeLabel:
        routeProvider === "myriad" ? ids.myriadOutcomeLabel : null,
      opinion: routeProvider === "opinion" ? ids.opinion : null,
      predictfun: routeProvider === "predictfun" ? ids.predictfun : null,
      limitless: routeProvider === "limitless" ? ids.limitless : null,
      hydromancer: routeProvider === "hydromancer" ? ids.hydromancer : null,
      sxbet: routeProvider === "sxbet" ? ids.sxbet : null,
    };
  }

  return ids;
}

export function resolveTradeChartSnapshotPrices(args: {
  market: TradeMarketModel | null;
  option: TradeOptionModel | null;
}): ChartSnapshotPrices | undefined {
  const { market, option } = args;
  if (!market || !option) return undefined;

  return {
    polymarket: bestQuotePrice01(
      findChartSource({ market, option, provider: "polymarket" }).quote,
      "polymarket",
    ),
    kalshi: bestQuotePrice01(
      findChartSource({ market, option, provider: "kalshi" }).quote,
      "kalshi",
    ),
    gemini: bestQuotePrice01(
      findChartSource({ market, option, provider: "gemini" }).quote,
      "gemini",
    ),
    myriad: bestQuotePrice01(
      findChartSource({ market, option, provider: "myriad" }).quote,
      "myriad",
    ),
    opinion: bestQuotePrice01(
      findChartSource({ market, option, provider: "opinion" }).quote,
      "opinion",
    ),
    predictfun: bestQuotePrice01(
      findChartSource({ market, option, provider: "predictfun" }).quote,
      "predictfun",
    ),
    limitless: bestQuotePrice01(
      findChartSource({ market, option, provider: "limitless" }).quote,
      "limitless",
    ),
    hydromancer: bestQuotePrice01(
      findChartSource({ market, option, provider: "hydromancer" }).quote,
      "hydromancer",
    ),
    sxbet: bestQuotePrice01(
      findChartSource({ market, option, provider: "sxbet" }).quote,
      "sxbet",
    ),
  };
}
