import { compactOutcomeLabel } from "@/lib/markets/compactOutcomeLabel";
import { providerIdFromText } from "@/lib/markets/providerId";
import type {
  CanonicalEventMode,
  CanonicalEventModel,
  CanonicalMarketModel,
  CanonicalOptionModel,
  MarketProvider,
  ProviderAvailability,
  ProviderInstrumentId,
  TradeSelectionSide,
} from "./types";

export function getFirstMarket(
  event: CanonicalEventModel | null,
): CanonicalMarketModel | null {
  return event?.markets?.[0] ?? null;
}

export function getMarketByKey(
  event: CanonicalEventModel | null,
  marketKey?: string | null,
): CanonicalMarketModel | null {
  if (!event) return null;
  if (!marketKey) return getFirstMarket(event);
  return (
    event.markets.find((m) => m.marketKey === marketKey) ??
    getFirstMarket(event)
  );
}

export function getOptionByKey(
  market: CanonicalMarketModel | null,
  optionKey?: string | null,
): CanonicalOptionModel | null {
  if (!market) return null;
  if (!optionKey) return market.options[0] ?? null;
  return (
    market.options.find((o) => o.optionKey === optionKey) ??
    market.options[0] ??
    null
  );
}

/**
 * Provider-agnostic display price: executable ask first for all providers.
 * Fallback chain: askCents → bidCents → lastCents → null.
 */
export function getProviderDisplayCents(
  quote:
    | {
        askCents: number | null;
        bidCents: number | null;
        lastCents: number | null;
      }
    | null
    | undefined,
  _provider: MarketProvider,
): number | null {
  if (!quote) return null;
  if (quote.askCents != null && Number.isFinite(quote.askCents))
    return quote.askCents;
  if (quote.bidCents != null && Number.isFinite(quote.bidCents))
    return quote.bidCents;
  if (quote.lastCents != null && Number.isFinite(quote.lastCents))
    return quote.lastCents;
  return null;
}

/**
 * Summary display price: probability-oriented, not executable.
 * Priority: lastCents → midpoint(bid,ask) → askCents → bidCents.
 * Used for snapshot panels, outcome rows, and list views.
 */
export function getSummaryDisplayCents(
  quote:
    | {
        askCents: number | null;
        bidCents: number | null;
        lastCents: number | null;
      }
    | null
    | undefined,
): number | null {
  if (!quote) return null;
  if (quote.lastCents != null && Number.isFinite(quote.lastCents))
    return quote.lastCents;
  if (
    quote.bidCents != null &&
    Number.isFinite(quote.bidCents) &&
    quote.askCents != null &&
    Number.isFinite(quote.askCents)
  ) {
    const midpoint = (quote.bidCents + quote.askCents) / 2;
    return Math.round((midpoint + 1e-9) * 10) / 10;
  }
  if (quote.askCents != null && Number.isFinite(quote.askCents))
    return quote.askCents;
  if (quote.bidCents != null && Number.isFinite(quote.bidCents))
    return quote.bidCents;
  return null;
}

export function getOptionDisplayPrice(
  option: CanonicalOptionModel | null,
  providerOrder: MarketProvider[] = [
    "polymarket",
    "kalshi",
    "opinion",
    "predictfun",
    "probable",
    "limitless",
    "sxbet",
    "gemini",
    "alphaarcade",
    "myriad",
    "hydromancer",
  ],
): number | null {
  if (!option) return null;

  // List views show probability, not executable price
  for (const provider of providerOrder) {
    const quote = option.providerQuotes[provider];
    const price = getSummaryDisplayCents(quote);
    if (price != null) return price;
  }
  return null;
}

export function getOptionByLookupKey(
  event: CanonicalEventModel | null,
  lookupKey: string | null | undefined,
): { marketKey: string; optionKey: string } | null {
  if (!event || !lookupKey) return null;
  const rawNeedle = lookupKey.trim().toLowerCase();
  if (!rawNeedle) return null;

  const needleSet = new Set<string>([rawNeedle]);
  const colonIndex = rawNeedle.indexOf(":");
  if (colonIndex > 0) {
    const provider = providerIdFromText(rawNeedle.slice(0, colonIndex));
    const stripped = rawNeedle.slice(colonIndex + 1).trim();
    if (provider && stripped) needleSet.add(stripped);
  }

  const matchesLookup = (value: unknown): boolean => {
    const normalized = String(value ?? "")
      .trim()
      .toLowerCase();
    return normalized.length > 0 && needleSet.has(normalized);
  };

  const marketLevelMatches: Array<{ marketKey: string; optionKey: string }> =
    [];

  for (const market of event.markets) {
    let matchedMarketLevelId = false;
    const optionLevelIdMatches: Array<{
      marketKey: string;
      optionKey: string;
    }> = [];

    for (const option of market.options) {
      if (matchesLookup(option.optionKey)) {
        return { marketKey: market.marketKey, optionKey: option.optionKey };
      }

      if (matchesLookup(option.label)) {
        return { marketKey: market.marketKey, optionKey: option.optionKey };
      }

      for (const id of Object.values(option.providerIds)) {
        if (!id) continue;
        if (matchesLookup(id.instrumentKey)) {
          return { marketKey: market.marketKey, optionKey: option.optionKey };
        }
        if (matchesLookup(id.tokenId)) {
          return { marketKey: market.marketKey, optionKey: option.optionKey };
        }
        if (matchesLookup(id.ticker)) {
          return { marketKey: market.marketKey, optionKey: option.optionKey };
        }
        if (matchesLookup(id.side)) {
          return { marketKey: market.marketKey, optionKey: option.optionKey };
        }
        if (matchesLookup(id.marketId) || matchesLookup(id.conditionId)) {
          matchedMarketLevelId = true;
          optionLevelIdMatches.push({
            marketKey: market.marketKey,
            optionKey: option.optionKey,
          });
        }
      }
    }

    if (optionLevelIdMatches.length === 1) {
      return optionLevelIdMatches[0];
    }

    if (matchedMarketLevelId) {
      const firstOption = market.options[0];
      if (firstOption) {
        marketLevelMatches.push({
          marketKey: market.marketKey,
          optionKey: firstOption.optionKey,
        });
      }
    }

    // Compare market-level label match: shortLabel or question text.
    // Compare rows emit compact labels (e.g. "No change") that correspond
    // to market.shortLabel, not to individual option labels.
    if (!matchedMarketLevelId) {
      const sl = market.shortLabel?.trim().toLowerCase();
      const q = market.question?.trim().toLowerCase();
      const cq = compactOutcomeLabel(market.question).toLowerCase();
      if (
        (sl && needleSet.has(sl)) ||
        (q && needleSet.has(q)) ||
        (cq && cq !== "-" && needleSet.has(cq))
      ) {
        // Prefer YES-side option, then order-0, then first.
        const yesOption = market.options.find((o) =>
          Object.values(o.providerIds).some((id) => id?.side === "YES"),
        );
        const orderZero = market.options.find((o) => o.order === 0);
        const resolved = yesOption ?? orderZero ?? market.options[0];
        if (resolved) {
          marketLevelMatches.push({
            marketKey: market.marketKey,
            optionKey: resolved.optionKey,
          });
        }
      }
    }
  }

  if (marketLevelMatches.length === 1) {
    return marketLevelMatches[0];
  }

  return null;
}

export function getProviderAvailability(
  market: CanonicalMarketModel | null,
  provider: MarketProvider,
): ProviderAvailability {
  if (!market) {
    return { state: "unknown", reason: "market_missing", asOfISO: null };
  }

  const availability = market.providerAvailability?.[provider];
  if (!availability) {
    return { state: "unknown", reason: null, asOfISO: null };
  }

  return {
    state: availability.state ?? "unknown",
    reason: availability.reason ?? null,
    asOfISO: availability.asOfISO ?? null,
  };
}

export function isProviderTradable(
  market: CanonicalMarketModel | null,
  provider: MarketProvider,
): boolean {
  const availability = getProviderAvailability(market, provider);
  return availability.state !== "closed";
}

function hasExecutableIdentifier(
  provider: MarketProvider,
  ids: ProviderInstrumentId | undefined,
): boolean {
  if (!ids?.instrumentKey) return false;

  if (provider === "polymarket" || provider === "opinion") {
    return Boolean(ids.tokenId);
  }
  if (provider === "kalshi" || provider === "gemini") {
    return Boolean(ids.tokenId || ids.ticker);
  }
  if (provider === "predictfun") {
    return Boolean(ids.marketId || ids.tokenId);
  }
  if (provider === "limitless") {
    return Boolean(ids.marketId || ids.tokenId);
  }
  if (provider === "myriad") {
    return Boolean(ids.marketId || ids.tokenId);
  }
  if (provider === "hydromancer") {
    return Boolean(ids.marketId || ids.tokenId);
  }
  // SX Bet's executable instrument is the market_key (0x hash), carried on
  // marketId — the live hub SSE stream subscribes by it.
  if (provider === "sxbet") {
    return Boolean(ids.marketId || ids.tokenId);
  }
  return false;
}

function matchesSide(
  provider: MarketProvider,
  ids: ProviderInstrumentId | undefined,
  side: TradeSelectionSide,
): boolean {
  if (!ids) return false;
  if (!ids.side) {
    // Polymarket execution must always use explicit YES/NO mapping.
    if (provider === "polymarket") return false;
    // Myriad named outcomes are separate instruments. YES backs the selected
    // option; NO is resolved to the alternate named outcome before this check.
    if (provider === "myriad") return side === "YES";
    return side === "YES";
  }
  return ids.side === side;
}

// Ordered pair of side-less executable Myriad named outcomes for a binary named
// market, or null when it is not a clean two-outcome pair. Order follows
// market.options so the generic YES/NO buttons map deterministically.
function binaryMyriadNamedOutcomes(
  market: CanonicalMarketModel,
): [CanonicalOptionModel, CanonicalOptionModel] | null {
  const namedOutcomes = market.options.filter((candidate) => {
    const ids = candidate.providerIds.myriad;
    return hasExecutableIdentifier("myriad", ids) && !ids?.side;
  });

  // Only binary named Myriad markets can map the generic NO button to "the
  // other outcome" without ambiguity.
  if (namedOutcomes.length !== 2) return null;
  return [namedOutcomes[0], namedOutcomes[1]];
}

function alternateMyriadNamedOutcome(args: {
  market: CanonicalMarketModel;
  option: CanonicalOptionModel;
}): ProviderInstrumentId | null {
  const pair = binaryMyriadNamedOutcomes(args.market);
  if (!pair) return null;

  const alternate = pair.find(
    (candidate) => candidate.optionKey !== args.option.optionKey,
  );
  return alternate?.providerIds.myriad ?? null;
}

export function getExecutableInstrumentForSide(args: {
  market: CanonicalMarketModel | null;
  option: CanonicalOptionModel | null;
  provider: MarketProvider;
  side: TradeSelectionSide;
}): ProviderInstrumentId | null {
  const { market, option, provider, side } = args;
  if (!market || !option) return null;

  const direct = option.providerIds[provider];

  if (
    provider === "myriad" &&
    hasExecutableIdentifier(provider, direct) &&
    !direct?.side
  ) {
    if (side === "YES") return direct ?? null;
    // Binary named pair: NO maps to the alternate outcome. For non-binary
    // (>2 outcome) markets there is no unambiguous alternate, so keep the
    // selected outcome's own instrument rather than disabling NO entirely.
    return alternateMyriadNamedOutcome({ market, option }) ?? direct ?? null;
  }

  // Compare/merged markets: the selected option may belong to another venue
  // (e.g. Polymarket/Kalshi) so it carries no Myriad id, while Myriad's two
  // named outcomes live on separate options. Resolve the generic YES/NO buttons
  // against the binary named-outcome pair so the NO side does not fall through
  // to null (matchesSide now rejects side-less Myriad ids for NO).
  if (provider === "myriad" && !hasExecutableIdentifier(provider, direct)) {
    const pair = binaryMyriadNamedOutcomes(market);
    if (pair) {
      const target = side === "YES" ? pair[0] : pair[1];
      return target.providerIds.myriad ?? null;
    }
  }

  if (
    hasExecutableIdentifier(provider, direct) &&
    matchesSide(provider, direct, side)
  ) {
    return direct ?? null;
  }

  for (const candidate of market.options) {
    const ids = candidate.providerIds[provider];
    if (!hasExecutableIdentifier(provider, ids)) continue;
    if (!matchesSide(provider, ids, side)) continue;
    return ids ?? null;
  }

  return null;
}

export function optionLikelySide(
  option: CanonicalOptionModel | null,
): TradeSelectionSide | null {
  if (!option) return null;

  for (const ids of Object.values(option.providerIds)) {
    if (ids?.side) return ids.side;
  }

  const normalizedLabel = option.label.trim().toLowerCase();
  if (normalizedLabel === "yes" || normalizedLabel === "y") return "YES";
  if (normalizedLabel === "no" || normalizedLabel === "n") return "NO";
  return null;
}

const PROVIDER_ORDER: MarketProvider[] = [
  "polymarket",
  "kalshi",
  "gemini",
  "predictfun",
  "limitless",
  "sxbet",
  "opinion",
  "myriad",
  "hydromancer",
];

export function getProvidersPresentOnMarket(
  market: CanonicalMarketModel | null,
): MarketProvider[] {
  if (!market) return [];

  const seen = new Set<MarketProvider>();
  for (const provider of PROVIDER_ORDER) {
    if (market.providers.includes(provider)) {
      seen.add(provider);
      continue;
    }

    if (
      market.options.some((option) => Boolean(option.providerIds[provider]))
    ) {
      seen.add(provider);
    }
  }

  return PROVIDER_ORDER.filter((provider) => seen.has(provider));
}

export function getVisibleTradeProviders(args: {
  mode: CanonicalEventMode | "single" | "compare";
  routeProvider?: MarketProvider | null;
  market: CanonicalMarketModel | null;
}): MarketProvider[] {
  const { mode, routeProvider, market } = args;

  if (mode === "single" && routeProvider) {
    return [routeProvider];
  }

  const present = getProvidersPresentOnMarket(market);
  if (present.length > 0) return present;

  if (routeProvider) return [routeProvider];
  return ["polymarket"];
}

export function getFallbackProvider(args: {
  visibleProviders: MarketProvider[];
  preferred?: MarketProvider | null;
}): MarketProvider | null {
  const { visibleProviders, preferred } = args;
  if (visibleProviders.length === 0) return null;
  if (preferred && visibleProviders.includes(preferred)) return preferred;
  if (visibleProviders.includes("polymarket")) return "polymarket";
  return visibleProviders[0] ?? null;
}
