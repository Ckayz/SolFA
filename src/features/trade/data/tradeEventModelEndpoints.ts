import type { TradeProvider } from "@/features/trade/model";

type BuildSingleEventEndpointInput = {
  provider: TradeProvider;
  eventKey: string;
  disableHydromancerLiveFallback?: boolean;
};

const EVENT_MARKETS_SINGLE_PROVIDERS = new Set<TradeProvider>([
  "polymarket",
  "kalshi",
  "gemini",
  "myriad",
  "limitless",
  "opinion",
  "predictfun",
  "sxbet",
]);

function buildEventMarketsEndpoint(
  provider: TradeProvider,
  eventKey: string,
): string {
  // Dynamic route params may already be percent-encoded; avoid % -> %25.
  const normalizedEventKey = safeDecodeRouteParam(eventKey);
  const params = new URLSearchParams({
    source: `single-${provider}`,
    eventKey: normalizedEventKey,
    // Single event pages need the selected outcome even when it is not near
    // the top by 24h volume. The backend clamps this to its safe maximum.
    limit: "50",
  });

  return `/api/event-markets?${params.toString()}`;
}

function safeDecodeRouteParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function buildSingleEventEndpoint({
  provider,
  eventKey,
  disableHydromancerLiveFallback = false,
}: BuildSingleEventEndpointInput): string {
  if (EVENT_MARKETS_SINGLE_PROVIDERS.has(provider)) {
    return buildEventMarketsEndpoint(provider, eventKey);
  }

  const params = new URLSearchParams({ event_key: eventKey });

  if (provider === "hydromancer" && disableHydromancerLiveFallback) {
    // Past chips must load the settled DB row, not the live Hydromancer roll.
    params.set("prefer_live", "false");
  }

  const query = params.toString();
  if (provider === "kalshi") return `/api/single/kalshi/markets?${query}`;
  if (provider === "gemini") return `/api/single/gemini/markets?${query}`;
  if (provider === "myriad") return `/api/single/myriad/markets?${query}`;
  if (provider === "limitless") {
    return `/api/single/limitless/markets?${query}`;
  }
  if (provider === "hydromancer") {
    return `/api/single/hydromancer/markets?${query}`;
  }
  if (provider === "opinion") return `/api/single/opinion/markets?${query}`;
  if (provider === "predictfun") {
    return `/api/single/predictfun/markets?${query}`;
  }
  return `/api/single/polymarket/markets?${query}`;
}
