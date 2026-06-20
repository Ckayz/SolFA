import type {
  CompareOverviewResponse,
  QuoteApiResponseBody,
} from "@/features/trade/adapters/dto";
import type {
  ProviderChangeModel,
  ProviderQuoteModel,
  TradeEventModel,
  TradeProvider,
} from "@/features/trade/model/types";
import { buildMyriadMetricId } from "@/lib/markets/myriadLiveApi";
import { asString } from "./utils";

function copyQuote(quote: ProviderQuoteModel): ProviderQuoteModel {
  return { ...quote };
}

function copyChanges(changes: ProviderChangeModel): ProviderChangeModel {
  return { ...changes };
}

function mergeQuotePreserveSeed(
  previous: ProviderQuoteModel | undefined,
  incoming: ProviderQuoteModel,
): ProviderQuoteModel {
  const prev = previous ?? {
    bidCents: null,
    askCents: null,
    lastCents: null,
    volume24hUsd: null,
    liquidityUsd: null,
    asOfISO: null,
    priceSource: null,
  };

  return {
    bidCents: incoming.bidCents ?? prev.bidCents,
    askCents: incoming.askCents ?? prev.askCents,
    lastCents: incoming.lastCents ?? prev.lastCents,
    volume24hUsd: incoming.volume24hUsd ?? prev.volume24hUsd,
    liquidityUsd: incoming.liquidityUsd ?? prev.liquidityUsd,
    asOfISO: incoming.asOfISO ?? prev.asOfISO,
    priceSource: incoming.priceSource ?? prev.priceSource,
  };
}

type QuoteLookupKey = `${TradeProvider}:${string}`;

function quoteLookupKey(
  provider: TradeProvider,
  instrumentKey: string,
): QuoteLookupKey {
  return `${provider}:${instrumentKey}`;
}

function aggregateMarketStat(
  options: TradeEventModel["markets"][number]["options"],
  key: "volume24hUsd" | "liquidityUsd",
): number | null {
  const providers: TradeProvider[] = [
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
  ];
  let total = 0;
  let hasAny = false;

  for (const provider of providers) {
    let providerMax: number | null = null;
    for (const option of options) {
      const value = option.providerQuotes[provider]?.[key];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      providerMax = providerMax == null ? value : Math.max(providerMax, value);
    }
    if (providerMax == null) continue;
    total += providerMax;
    hasAny = true;
  }

  return hasAny ? total : null;
}

function mergeMarketStat(previous: number, incoming: number | null): number {
  if (incoming == null || !Number.isFinite(incoming)) return previous;
  // Prefer the live quote value over the potentially stale DB seed
  return incoming;
}

export function mergeQuotesIntoEventModel(
  event: TradeEventModel,
  quotePayload: QuoteApiResponseBody | null | undefined,
): TradeEventModel {
  if (!quotePayload?.quotes?.length) return event;

  const byInstrument = new Map<QuoteLookupKey, ProviderQuoteModel>();
  for (const quote of quotePayload.quotes) {
    const key = quoteLookupKey(quote.provider, quote.instrumentKey);
    const incoming: ProviderQuoteModel = {
      bidCents: quote.bidCents,
      askCents: quote.askCents,
      lastCents: quote.lastCents,
      volume24hUsd: quote.volume24hUsd,
      liquidityUsd: quote.liquidityUsd,
      asOfISO: asString(quote.asOfISO),
      priceSource: quote.priceSource ?? null,
    };

    const previous = byInstrument.get(key);
    byInstrument.set(
      key,
      mergeQuotePreserveSeed(
        previous ? copyQuote(previous) : undefined,
        incoming,
      ),
    );
  }

  return {
    ...event,
    markets: event.markets.map((market) => {
      const nextOptions = market.options.map((option) => {
        const providerQuotes = { ...option.providerQuotes };

        (Object.keys(option.providerIds) as TradeProvider[]).forEach(
          (provider) => {
            const providerId = option.providerIds[provider];
            if (!providerId) return;

            const key = quoteLookupKey(provider, providerId.instrumentKey);
            const merged = byInstrument.get(key);
            if (!merged) return;

            const previous = providerQuotes[provider];
            providerQuotes[provider] = mergeQuotePreserveSeed(
              previous ? copyQuote(previous) : undefined,
              merged,
            );
          },
        );

        return { ...option, providerQuotes };
      });

      const volume24hUsd = aggregateMarketStat(nextOptions, "volume24hUsd");
      const liquidityUsd = aggregateMarketStat(nextOptions, "liquidityUsd");

      return {
        ...market,
        options: nextOptions,
        stats: {
          ...market.stats,
          volume24hUsd: mergeMarketStat(
            market.stats.volume24hUsd,
            volume24hUsd,
          ),
          liquidityUsd: mergeMarketStat(
            market.stats.liquidityUsd,
            liquidityUsd,
          ),
        },
      };
    }),
  };
}

type MetricLookup = {
  change1h: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
};

function normalizeMetricMap(
  payload: CompareOverviewResponse | null | undefined,
): Map<string, MetricLookup> {
  const map = new Map<string, MetricLookup>();
  for (const item of payload?.results ?? []) {
    if (!item?.id) continue;
    map.set(String(item.id), {
      change1h: item.change1h ?? null,
      change24h: item.change24h ?? null,
      change7d: item.change7d ?? null,
      change30d: item.change30d ?? null,
    });
  }
  return map;
}

function metricId(
  provider: TradeProvider,
  market: TradeEventModel["markets"][number],
  option: TradeEventModel["markets"][number]["options"][number],
): string | null {
  const ids = option.providerIds[provider];
  if (!ids) return null;
  if (provider === "polymarket") {
    const token = ids.tokenId ?? ids.conditionId ?? ids.marketId;
    return token ? `polymarket:${token}` : null;
  }
  if (provider === "kalshi") {
    return ids.ticker ? `kalshi:${ids.ticker}` : null;
  }
  if (provider === "opinion") {
    const token = ids.tokenId ?? ids.marketId;
    return token ? `opinion:${token}` : null;
  }
  if (provider === "predictfun") {
    const market = ids.marketId ?? ids.tokenId;
    return market ? `predictfun:${market}` : null;
  }
  if (provider === "limitless") {
    const market = ids.marketId ?? ids.tokenId;
    return market ? `limitless:${market}` : null;
  }
  if (provider === "gemini") {
    return ids.ticker ? `gemini:${ids.ticker}` : null;
  }
  if (provider === "myriad") {
    return (
      buildMyriadMetricId({
        marketId: ids.marketId,
        marketSlug: market.providerMetadata?.myriad?.marketSlug,
        outcomeLabel: option.label,
      }) ?? null
    );
  }
  return null;
}

export function mergeMetricsIntoEventModel(
  event: TradeEventModel,
  metricsPayload: CompareOverviewResponse | null | undefined,
): TradeEventModel {
  const metricsById = normalizeMetricMap(metricsPayload);
  if (metricsById.size === 0) return event;

  return {
    ...event,
    markets: event.markets.map((market) => ({
      ...market,
      options: market.options.map((option) => {
        const changes = { ...option.changes };

        (Object.keys(option.providerIds) as TradeProvider[]).forEach(
          (provider) => {
            const id = metricId(provider, market, option);
            if (!id) return;
            const metric = metricsById.get(id);
            if (!metric) return;

            const prev = changes[provider] ?? {
              change1h: null,
              change24h: null,
              change7d: null,
              change30d: null,
            };

            changes[provider] = {
              ...copyChanges(prev),
              change1h: metric.change1h ?? prev.change1h ?? null,
              change24h: metric.change24h ?? prev.change24h ?? null,
              change7d: metric.change7d ?? prev.change7d ?? null,
              change30d: metric.change30d ?? prev.change30d ?? null,
            };
          },
        );

        return { ...option, changes };
      }),
    })),
  };
}
