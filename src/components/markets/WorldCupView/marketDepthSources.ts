import { splitSxMarketId } from "@/features/trade/execution/adapters/sxbetOutcome";
import type {
  MarketProvider,
  ProviderInstrumentId,
} from "@/features/trade/model";

export type WorldCupDepthProviderIds = Partial<
  Record<MarketProvider, ProviderInstrumentId>
>;

export type WorldCupDepthLiveOrderbookConfig = {
  venue:
    | "polymarket"
    | "kalshi"
    | "opinion"
    | "predictfun"
    | "limitless"
    | "sxbet"
    | "";
  market: string | null;
  side: "yes" | "no";
  enabled: boolean;
};

function sideParam(id: ProviderInstrumentId | null | undefined): "yes" | "no" {
  return id?.side === "NO" ? "no" : "yes";
}

function paramsUrl(path: string, values: Record<string, string | null>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }
  return `${path}?${params.toString()}`;
}

function sxMarketHash(id: ProviderInstrumentId | null | undefined) {
  return splitSxMarketId(id?.marketId)?.marketHash ?? null;
}

export function worldCupDepthSxYesIsOutcomeOne(
  idsByProvider: WorldCupDepthProviderIds,
): boolean {
  const split = splitSxMarketId(idsByProvider.sxbet?.marketId);
  return split?.outcomeSide !== "outcomeTwo";
}

export function worldCupDepthLiveOrderbookConfig(
  provider: MarketProvider,
  idsByProvider: WorldCupDepthProviderIds,
): WorldCupDepthLiveOrderbookConfig {
  const ids = idsByProvider[provider];
  const side = sideParam(ids);

  if (provider === "polymarket") {
    const market = ids?.tokenId ?? null;
    return {
      venue: "polymarket",
      market,
      side,
      enabled: Boolean(market),
    };
  }

  if (provider === "kalshi") {
    const market = ids?.ticker ?? null;
    return {
      venue: "kalshi",
      market,
      side,
      enabled: Boolean(market),
    };
  }

  if (provider === "opinion") {
    const market =
      ids?.marketId && ids?.tokenId ? `${ids.marketId}:${ids.tokenId}` : null;
    return {
      venue: "opinion",
      market,
      side,
      enabled: Boolean(market),
    };
  }

  if (provider === "predictfun") {
    const market = ids?.marketId ?? ids?.tokenId ?? null;
    return {
      venue: "predictfun",
      market,
      side,
      enabled: Boolean(market),
    };
  }

  if (provider === "limitless") {
    const market = ids?.marketId ?? null;
    return {
      venue: "limitless",
      market,
      side,
      enabled: Boolean(market),
    };
  }

  if (provider === "sxbet") {
    const market = sxMarketHash(ids);
    return {
      venue: "sxbet",
      market,
      side,
      enabled: Boolean(market),
    };
  }

  return { venue: "", market: null, side, enabled: false };
}

export function worldCupDepthOrderbookEndpoint(
  provider: MarketProvider,
  idsByProvider: WorldCupDepthProviderIds,
): string | null {
  const ids = idsByProvider[provider];

  if (provider === "polymarket") {
    return ids?.tokenId
      ? paramsUrl("/api/orderbooks", {
          provider,
          token_id: ids.tokenId,
        })
      : null;
  }

  if (provider === "kalshi" || provider === "gemini") {
    return ids?.ticker
      ? paramsUrl("/api/orderbooks", {
          provider,
          ticker: ids.ticker,
          side: sideParam(ids),
        })
      : null;
  }

  if (provider === "predictfun") {
    const tokenId = ids?.marketId ?? ids?.tokenId ?? null;
    return tokenId
      ? paramsUrl("/api/orderbooks", {
          provider,
          token_id: tokenId,
          side: sideParam(ids),
        })
      : null;
  }

  if (provider === "limitless") {
    return ids?.marketId
      ? paramsUrl("/api/orderbooks", {
          provider,
          slug: ids.marketId,
          side: sideParam(ids),
        })
      : null;
  }

  if (provider === "opinion") {
    return ids?.tokenId
      ? paramsUrl("/api/orderbooks", {
          provider,
          token_id: ids.tokenId,
          market_id: ids.marketId ?? null,
          side: sideParam(ids),
        })
      : null;
  }

  // SX Bet has no generic REST orderbook endpoint; inline row depth reads it
  // from the live hub via worldCupDepthLiveOrderbookConfig.
  return null;
}

export function worldCupDepthHoldersEndpoint(
  provider: MarketProvider,
  idsByProvider: WorldCupDepthProviderIds,
): string | null {
  const ids = idsByProvider[provider];

  if (provider === "polymarket") {
    return ids?.conditionId
      ? paramsUrl("/api/holders", {
          market: ids.conditionId,
          limit: "20",
          minBalance: "1",
        })
      : null;
  }

  if (provider === "kalshi") {
    return ids?.ticker
      ? paramsUrl("/api/holders", {
          provider,
          ticker: ids.ticker,
          limit: "20",
        })
      : null;
  }

  if (provider === "sxbet") {
    const marketHash = sxMarketHash(ids);
    return marketHash
      ? paramsUrl("/api/holders", {
          provider,
          market: marketHash,
          limit: "20",
        })
      : null;
  }

  return null;
}

export function worldCupDepthTradesEndpoint(
  provider: MarketProvider,
  idsByProvider: WorldCupDepthProviderIds,
): string | null {
  const ids = idsByProvider[provider];

  if (provider === "polymarket") {
    return ids?.conditionId
      ? paramsUrl("/api/trades", {
          platform: "polymarket",
          marketId: ids.conditionId,
          limit: "200",
        })
      : null;
  }

  if (provider === "kalshi") {
    return ids?.ticker
      ? paramsUrl("/api/trades", {
          provider,
          ticker: ids.ticker,
          limit: "200",
        })
      : null;
  }

  if (provider === "limitless") {
    return ids?.marketId
      ? paramsUrl("/api/trades", {
          provider,
          marketId: ids.marketId,
          limit: "200",
        })
      : null;
  }

  if (provider === "sxbet") {
    const marketHash = sxMarketHash(ids);
    return marketHash
      ? paramsUrl("/api/trades", {
          provider,
          marketId: marketHash,
          limit: "200",
        })
      : null;
  }

  return null;
}
