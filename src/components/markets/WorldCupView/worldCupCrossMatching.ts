import type { TradeOptionModel, TradeProvider } from "@/features/trade/model";
import { TRADE_PANEL_PROVIDER_ORDER } from "@/features/trade/ui/tradePanel.constants";

export type WorldCupProviderQuote = {
  key: string;
  provider: TradeProvider;
  market: string;
  bidCents: number | null;
  askCents: number | null;
  lastCents: number | null;
  asOfISO: string | null;
  receivedAtMs: number;
};

export const WORLD_CUP_QUOTE_STALE_MS = 15_000;

// Price hysteresis (cents) for the "Best" venue auto-switch. Once a venue is
// selected, a challenger must beat its price by at least this much to win —
// otherwise tick noise around near-equal prices flips the selection every frame.
export const WORLD_CUP_BEST_HYSTERESIS_CENTS = 2;

const WORLD_CUP_LIVE_QUOTE_PROVIDERS = new Set<TradeProvider>([
  "polymarket",
  "kalshi",
  "opinion",
  "predictfun",
  "limitless",
  "sxbet",
  "hydromancer",
]);

export function isWorldCupLiveQuoteProvider(
  provider: string,
): provider is TradeProvider {
  return WORLD_CUP_LIVE_QUOTE_PROVIDERS.has(provider as TradeProvider);
}

export function worldCupLiveVisibleProviders(
  providers: readonly TradeProvider[],
): TradeProvider[] {
  const liveProviders = providers.filter(isWorldCupLiveQuoteProvider);
  // Keep a fallback so unmatched or partially indexed markets do not lose the
  // provider switcher entirely while data is catching up.
  return liveProviders.length ? liveProviders : [...providers];
}

function providerMarketKey(
  option: TradeOptionModel,
  provider: TradeProvider,
): string {
  const ids = option.providerIds[provider];
  return String(
    ids?.tokenId ?? ids?.ticker ?? ids?.marketId ?? ids?.instrumentKey ?? "",
  ).trim();
}

function finiteCents(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function isWorldCupQuoteFresh(
  quote: Pick<WorldCupProviderQuote, "asOfISO" | "receivedAtMs">,
  nowMs = Date.now(),
): boolean {
  if (quote.asOfISO) {
    const ms = Date.parse(quote.asOfISO);
    return Number.isFinite(ms) && nowMs - ms <= WORLD_CUP_QUOTE_STALE_MS;
  }
  return nowMs - quote.receivedAtMs <= WORLD_CUP_QUOTE_STALE_MS;
}

export function worldCupBuyPriceCents(
  quote: Pick<WorldCupProviderQuote, "askCents" | "bidCents" | "lastCents">,
): number | null {
  return (
    finiteCents(quote.askCents) ??
    finiteCents(quote.bidCents) ??
    finiteCents(quote.lastCents)
  );
}

export function bestWorldCupProvider(
  quotes: readonly WorldCupProviderQuote[],
  nowMs = Date.now(),
  options?: {
    /** Currently selected venue — kept unless a challenger clears hysteresis. */
    currentProvider?: TradeProvider | null;
    /** Cents a challenger must beat the current venue by (default: const). */
    hysteresisCents?: number;
  },
): TradeProvider | null {
  const currentProvider = options?.currentProvider ?? null;
  const hysteresisCents =
    options?.hysteresisCents ?? WORLD_CUP_BEST_HYSTERESIS_CENTS;

  let best: { provider: TradeProvider; price: number; rank: number } | null =
    null;
  let currentPrice: number | null = null;

  for (const quote of quotes) {
    if (!isWorldCupQuoteFresh(quote, nowMs)) continue;

    const price = worldCupBuyPriceCents(quote);
    if (price == null) continue;

    if (currentProvider && quote.provider === currentProvider) {
      currentPrice = price;
    }

    // Tie-break with the same venue order the trade panel already displays.
    const rank = TRADE_PANEL_PROVIDER_ORDER.indexOf(quote.provider);
    const normalizedRank = rank >= 0 ? rank : TRADE_PANEL_PROVIDER_ORDER.length;
    if (
      !best ||
      price < best.price ||
      (price === best.price && normalizedRank < best.rank)
    ) {
      best = { provider: quote.provider, price, rank: normalizedRank };
    }
  }

  // Hysteresis: keep the current (still-fresh) venue unless the challenger beats
  // it by at least the threshold. Only applies once a venue is selected.
  if (
    currentProvider &&
    currentPrice != null &&
    best &&
    best.provider !== currentProvider &&
    best.price > currentPrice - hysteresisCents
  ) {
    return currentProvider;
  }

  return best?.provider ?? null;
}

export function worldCupOptionRestQuotes(args: {
  key: string;
  option: TradeOptionModel | null | undefined;
  receivedAtMs?: number;
}): WorldCupProviderQuote[] {
  const { key, option, receivedAtMs } = args;
  if (!key || !option) return [];

  return TRADE_PANEL_PROVIDER_ORDER.flatMap((provider) => {
    const quote = option.providerQuotes[provider];
    if (!quote?.asOfISO) return [];

    const market = providerMarketKey(option, provider);
    if (!market) return [];

    return [
      {
        key,
        provider,
        market,
        bidCents: finiteCents(quote.bidCents),
        askCents: finiteCents(quote.askCents),
        lastCents: finiteCents(quote.lastCents),
        asOfISO: quote.asOfISO,
        // REST quotes carry their own freshness timestamp from /api/quote.
        receivedAtMs: receivedAtMs ?? (Date.parse(quote.asOfISO) || 0),
      },
    ];
  });
}

export function mergeWorldCupProviderQuotes(
  restQuotes: readonly WorldCupProviderQuote[],
  liveQuotes: readonly WorldCupProviderQuote[],
): WorldCupProviderQuote[] {
  const byProvider = new Map<TradeProvider, WorldCupProviderQuote>();

  // REST quotes keep non-websocket venues in the Best calculation.
  for (const quote of restQuotes) {
    byProvider.set(quote.provider, quote);
  }

  // Websocket quotes are fresher, so they override REST/catalog prices.
  for (const quote of liveQuotes) {
    byProvider.set(quote.provider, quote);
  }

  return Array.from(byProvider.values());
}
