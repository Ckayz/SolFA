import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type CompareOverviewResponse,
  mergeMetricsIntoEventModel,
  mergeQuotesIntoEventModel,
  type QuoteApiRequestBody,
  type QuoteApiRequestInstrument,
  type QuoteApiResponseBody,
} from "@/features/trade/adapters";
import {
  getMarketByKey,
  getOptionByKey,
  getOptionByLookupKey,
  type TradeEventModel,
  type TradeMode,
  type TradeProvider,
  type TradeSurface,
} from "@/features/trade/model";
import { api } from "@/lib/api/client";
import {
  compactOutcomeLabel,
  normalizeOutcomeText,
} from "@/lib/markets/compactOutcomeLabel";
import type { MyriadMetricRef } from "@/lib/markets/myriadLiveApi";
import { adaptEventMarketsPayload } from "./adaptEventMarketsPayload";
import { fetchCompareEventModel } from "./fetchCompareEventModel";
import { buildSingleEventEndpoint } from "./tradeEventModelEndpoints";

export type UseTradeEventModelInput = {
  mode: TradeMode;
  provider?: TradeProvider;
  eventKey: string;
  surface: TradeSurface;
  initialLookupKey?: string | null;
  disableHydromancerLiveFallback?: boolean;
};

export type UseTradeEventModelResult = {
  eventModel: TradeEventModel | null;
  outcomeLabelsByMarketKey: Record<string, string>;
  selectedMarketKey: string | null;
  selectedOptionKey: string | null;
  setSelectedMarketKey: (key: string | null) => void;
  setSelectedOptionKey: (key: string | null) => void;
  selectByLookupKey: (lookup: string | null | undefined) => void;
  isLoading: boolean;
  isFetching: boolean;
  error: string | null;
  refetch: () => void;
};

type OutcomeLabelsApiResponse = {
  labels?: Record<string, string>;
  source?: "cache" | "llm" | "fallback";
  version?: string;
};

export function getTradeEventBlockingError(args: {
  baseEventError: unknown;
  quotesError: unknown;
  metricsError: unknown;
  outcomeLabelsError: unknown;
}): string | null {
  // Quote, metric, and label queries are live enrichments. They must not blank
  // a trade page after the base event model has loaded.
  return args.baseEventError instanceof Error
    ? args.baseEventError.message
    : null;
}

const TRADE_EVENT_QUOTES_QUERY_VERSION = "trade-event-v3-quotes";

/** Generic outcome labels that don't represent team/entity names */
const GENERIC_OUTCOME_RE = /^(yes|no|over|under)$/i;

/**
 * Determine if a market's label should be escalated to LLM for improvement.
 * Aggressive: triggers on question marks, entity outcomes without team in label,
 * and regex-only truncations.
 */
function shouldEscalateToLlm(
  market: {
    shortLabel?: string | null;
    question: string;
    options: Array<{ label: string }>;
  },
  provider?: TradeProvider,
): boolean {
  // Predict.fun: short titles + regex compact labels are enough; skip slow LLM round-trip.
  if (provider === "predictfun") return false;

  const label = market.shortLabel ?? "";
  const question = market.question ?? "";
  const displayText = label || question;

  // Simple yes/no labels are fine
  if (/^(yes|no)$/i.test(displayText)) return false;

  // Label ends with ? — raw question being used as label
  if (label.endsWith("?")) return true;

  // Market has entity-based outcomes (team names, not yes/no/over/under)
  // but the label doesn't mention any of them
  const entityNames = market.options
    .map((o) => o.label)
    .filter((l) => l && !GENERIC_OUTCOME_RE.test(l));
  if (entityNames.length >= 2) {
    const textLower = displayText.toLowerCase();
    const hasEntityInLabel = entityNames.some((n) =>
      textLower.includes(n.toLowerCase()),
    );
    if (!hasEntityInLabel) return true;
  }

  // Original check: regex just truncated without matching a pattern
  const raw = String(question).trim();
  if (!raw) return false;
  const shortened = compactOutcomeLabel(raw);
  const normalized = normalizeOutcomeText(raw);
  if (normalized.length <= 25) return false;
  return shortened === normalized.slice(0, 40);
}

async function fetchEventModel(
  input: UseTradeEventModelInput,
): Promise<TradeEventModel> {
  const { mode, provider, eventKey } = input;

  if (mode === "compare") {
    return fetchCompareEventModel(eventKey, input.initialLookupKey);
  }

  const singleProvider = provider ?? "polymarket";
  const endpoint = buildSingleEventEndpoint({
    provider: singleProvider,
    eventKey,
    disableHydromancerLiveFallback:
      input.disableHydromancerLiveFallback ?? false,
  });

  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`Single event fetch failed: ${res.status}`);

  const raw = await res.json();
  return adaptEventMarketsPayload(singleProvider, eventKey, raw);
}

export function buildQuoteRequest(
  eventModel: TradeEventModel | null,
): QuoteApiRequestBody {
  if (!eventModel) return { instruments: [] };

  const byKey = new Map<string, QuoteApiRequestInstrument>();
  // /api/quote polls REST quotes for venues that are not always covered by
  // the shared websocket hub. World Cup uses this as the fallback for Best.
  const providers: TradeProvider[] = [
    "polymarket",
    "kalshi",
    "opinion",
    "predictfun",
    "gemini",
  ];

  const hasExecutableIdentifier = (
    provider: TradeProvider,
    ids: {
      tokenId?: string | null;
      ticker?: string | null;
      marketId?: string | null;
    },
  ) => {
    if (provider === "polymarket" || provider === "opinion")
      return Boolean(ids.tokenId);
    if (provider === "kalshi") return Boolean(ids.ticker);
    if (provider === "predictfun") return Boolean(ids.marketId);
    if (provider === "gemini") return Boolean(ids.ticker);
    return false;
  };

  for (const market of eventModel.markets) {
    for (const option of market.options) {
      for (const provider of providers) {
        const ids = option.providerIds[provider];
        if (!ids?.instrumentKey) continue;
        if (!hasExecutableIdentifier(provider, ids)) continue;
        const dedupeKey = `${provider}:${ids.instrumentKey}`;
        if (byKey.has(dedupeKey)) continue;

        // Myriad needs slug, networkId, and outcomeId for AMM quote fetching
        const myriadMeta =
          provider === "myriad"
            ? (market.providerMetadata?.myriad ?? null)
            : null;

        byKey.set(dedupeKey, {
          instrumentKey: ids.instrumentKey,
          provider,
          tokenId:
            // Limitless: prefer slug (marketId) over contract address (tokenId)
            // because the Limitless API only accepts slugs, not contract addresses
            (provider === "limitless"
              ? (ids.marketId ?? ids.tokenId)
              : (ids.tokenId ??
                (provider === "predictfun" ? ids.marketId : null))) ?? null,
          ticker: ids.ticker ?? null,
          conditionId: ids.conditionId ?? null,
          side: ids.side ?? "YES",
          // Myriad-specific fields for AMM quote route
          marketSlug: myriadMeta?.marketSlug ?? null,
          marketId:
            provider === "myriad" || provider === "predictfun"
              ? (ids.marketId ?? null)
              : null,
          networkId: myriadMeta?.networkId ?? null,
          outcomeId: provider === "myriad" ? (option.order ?? 0) : null,
        });
      }
    }
  }

  return { instruments: Array.from(byKey.values()) };
}

function buildMetricsRequest(eventModel: TradeEventModel | null): {
  polyIds: string[];
  kalshiIds: string[];
  geminiIds: string[];
  myriadRefs: MyriadMetricRef[];
  opinionIds: string[];
  predictfunIds: string[];
  limitlessIds: string[];
} {
  if (!eventModel) {
    return {
      polyIds: [],
      kalshiIds: [],
      geminiIds: [],
      myriadRefs: [],
      opinionIds: [],
      predictfunIds: [],
      limitlessIds: [],
    };
  }

  const poly = new Set<string>();
  const kalshi = new Set<string>();
  const gemini = new Set<string>();
  const myriadRefs = new Map<string, MyriadMetricRef>();
  const opinion = new Set<string>();
  const predictfun = new Set<string>();
  const limitless = new Set<string>();

  for (const market of eventModel.markets) {
    for (const option of market.options) {
      const polyId =
        option.providerIds.polymarket?.tokenId ??
        option.providerIds.polymarket?.conditionId ??
        option.providerIds.polymarket?.marketId;
      if (polyId) poly.add(polyId);

      const kalshiId =
        option.providerIds.kalshi?.ticker ??
        option.providerIds.kalshi?.marketId;
      if (kalshiId) kalshi.add(kalshiId);

      const geminiId =
        option.providerIds.gemini?.ticker ??
        option.providerIds.gemini?.marketId;
      if (geminiId) gemini.add(geminiId);

      const myriadId = option.providerIds.myriad?.marketId ?? null;
      const myriadSlug = market.providerMetadata?.myriad?.marketSlug ?? null;
      if (myriadId || myriadSlug) {
        const ref = {
          marketId: myriadId,
          marketSlug: myriadSlug,
          outcomeLabel: option.label ?? null,
        };
        const refKey = `${ref.marketSlug ?? ""}|${ref.marketId ?? ""}|${ref.outcomeLabel ?? ""}`;
        myriadRefs.set(refKey, ref);
      }

      const opinionId =
        option.providerIds.opinion?.tokenId ??
        option.providerIds.opinion?.marketId;
      if (opinionId) opinion.add(opinionId);

      const predictfunId =
        option.providerIds.predictfun?.marketId ??
        option.providerIds.predictfun?.tokenId;
      if (predictfunId) predictfun.add(predictfunId);

      const limitlessId =
        option.providerIds.limitless?.marketId ??
        option.providerIds.limitless?.tokenId;
      if (limitlessId) limitless.add(limitlessId);
    }
  }

  return {
    polyIds: Array.from(poly),
    kalshiIds: Array.from(kalshi),
    geminiIds: Array.from(gemini),
    myriadRefs: Array.from(myriadRefs.values()),
    opinionIds: Array.from(opinion),
    predictfunIds: Array.from(predictfun),
    limitlessIds: Array.from(limitless),
  };
}

export function useTradeEventModel(
  input: UseTradeEventModelInput,
): UseTradeEventModelResult {
  const [selectedMarketKeyState, setSelectedMarketKey] = useState<
    string | null
  >(null);
  const [selectedOptionKeyState, setSelectedOptionKey] = useState<
    string | null
  >(null);
  const routeSelectionSignatureRef = useRef<string>("");

  useLayoutEffect(() => {
    const nextSignature = `${input.eventKey}::${input.initialLookupKey ?? ""}`;
    if (routeSelectionSignatureRef.current === nextSignature) return;
    routeSelectionSignatureRef.current = nextSignature;
    setSelectedMarketKey(null);
    setSelectedOptionKey(null);
  }, [input.eventKey, input.initialLookupKey]);

  const baseEventQuery = useQuery({
    queryKey: [
      "trade-event-v2",
      input.mode,
      input.provider ?? "polymarket",
      input.eventKey,
      input.mode === "compare" ? (input.initialLookupKey ?? "") : "",
      input.disableHydromancerLiveFallback ? "no-hydromancer-live" : "live",
    ],
    queryFn: () => fetchEventModel(input),
    staleTime: 10_000,
    refetchOnWindowFocus: false,
    enabled: Boolean(input.eventKey),
    placeholderData: keepPreviousData,
  });

  const quoteRequest = useMemo(
    () => buildQuoteRequest(baseEventQuery.data ?? null),
    [baseEventQuery.data],
  );
  const quoteRequestKey = useMemo(
    () =>
      quoteRequest.instruments
        .map((x) => `${x.provider}:${x.instrumentKey}`)
        .sort()
        .join("|"),
    [quoteRequest],
  );

  const quotePollMs = input.provider === "predictfun" ? 15_000 : 8_000;
  const quoteStaleMs = input.provider === "predictfun" ? 12_000 : 8_000;

  const quotesQuery = useQuery({
    queryKey: [
      TRADE_EVENT_QUOTES_QUERY_VERSION,
      input.eventKey,
      quoteRequestKey,
    ],
    // A non-empty instrument list already implies the base event model has
    // loaded (buildQuoteRequest(null) returns no instruments), so the separate
    // base-data flag is redundant — fire as soon as the quote IDs are derivable.
    enabled: quoteRequest.instruments.length > 0,
    staleTime: quoteStaleMs,
    placeholderData: keepPreviousData,
    // Only poll if query is successful or has data - stop polling on repeated errors
    refetchInterval: (query) => {
      // Stop polling if there are repeated errors
      if (query.state.status === "error" && query.state.errorUpdateCount >= 3) {
        return false;
      }
      // Continue polling if we have data or first few errors
      return quotePollMs;
    },
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async () => {
      return api.post<QuoteApiResponseBody>("/quote", quoteRequest);
    },
  });

  const metricsRequest = useMemo(
    () => buildMetricsRequest(baseEventQuery.data ?? null),
    [baseEventQuery.data],
  );

  const metricsKey = useMemo(
    () =>
      `${[...metricsRequest.polyIds].sort().join(",")}|${[...metricsRequest.kalshiIds].sort().join(",")}|${[
        ...metricsRequest.geminiIds,
      ]
        .sort()
        .join(",")}|${metricsRequest.myriadRefs
        .map(
          (ref) =>
            `${ref.marketSlug ?? ""}~${ref.marketId ?? ""}~${ref.outcomeLabel ?? ""}`,
        )
        .sort()
        .join(",")}|${[...metricsRequest.opinionIds]
        .sort()
        .join(
          ",",
        )}|${[...metricsRequest.predictfunIds].sort().join(",")}|${[...metricsRequest.limitlessIds].sort().join(",")}`,
    [metricsRequest],
  );

  const metricsQuery = useQuery({
    queryKey: ["trade-event-v2-metrics", input.eventKey, metricsKey],
    // Any non-empty id list implies the base event model has loaded
    // (buildMetricsRequest(null) returns all-empty arrays), so the separate
    // base-data flag is redundant here too.
    enabled:
      metricsRequest.polyIds.length > 0 ||
      metricsRequest.kalshiIds.length > 0 ||
      metricsRequest.geminiIds.length > 0 ||
      metricsRequest.myriadRefs.length > 0 ||
      metricsRequest.opinionIds.length > 0 ||
      metricsRequest.predictfunIds.length > 0 ||
      metricsRequest.limitlessIds.length > 0,
    staleTime: input.provider === "predictfun" ? 90_000 : 30_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async () => {
      return api.post<CompareOverviewResponse>("/compare-overview", {
        polyIds: metricsRequest.polyIds,
        kalshiIds: metricsRequest.kalshiIds,
        geminiIds: metricsRequest.geminiIds,
        myriadRefs: metricsRequest.myriadRefs,
        opinionIds: metricsRequest.opinionIds,
        predictfunIds: metricsRequest.predictfunIds,
        limitlessIds: metricsRequest.limitlessIds,
        fidelity: 60,
        // 168h (7d) is the full window any DISPLAYED metric needs. The live view
        // forwards only change24h (header tile + outcome rows) and change7d
        // (sortable outcome-row column); change30d/change1h are computed but never
        // passed to any live component (the snapshot panel's 30D tile already
        // renders "-"), so the former 720h (30d) branch fetched ~4x the timeseries
        // upfront with zero visible effect. Always request 168h.
        hours: 168,
      });
    },
  });

  const outcomeRows = useMemo(() => {
    if (!baseEventQuery.data?.markets) return [];
    return baseEventQuery.data.markets
      .filter((market) => shouldEscalateToLlm(market, input.provider))
      .map((market) => ({
        marketKey: market.marketKey,
        question: market.question,
        // Include outcome names so LLM can produce team-aware labels
        outcomes: market.options
          .map((o) => o.label)
          .filter((l) => l && !GENERIC_OUTCOME_RE.test(l)),
      }));
  }, [baseEventQuery.data, input.provider]);

  const outcomeLabelsKey = useMemo(
    () =>
      outcomeRows
        .map((row) => `${row.marketKey}:${String(row.question ?? "")}`)
        .sort()
        .join("|"),
    [outcomeRows],
  );

  const outcomeLabelsQuery = useQuery({
    queryKey: [
      "trade-event-v2-outcome-labels",
      input.eventKey,
      outcomeLabelsKey,
    ],
    // outcomeRows is empty whenever baseEventQuery.data is falsy, so the
    // separate base-data flag is redundant here too.
    enabled: outcomeRows.length > 0,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async () => {
      try {
        return await api.post<OutcomeLabelsApiResponse>(
          "/outcome-labels",
          {
            eventKey: input.eventKey,
            marketKeys: outcomeRows.map((row) => row.marketKey),
            questions: outcomeRows,
          },
          {
            suppressErrorLog: true,
          },
        );
      } catch {
        // Keep trading UX functional even if label enrichment is unavailable.
        return {
          labels: {},
          source: "fallback",
          version: "client-fallback",
        } as OutcomeLabelsApiResponse;
      }
    },
  });

  const outcomeLabelsByMarketKey = useMemo(
    () =>
      outcomeLabelsQuery.data?.source === "fallback"
        ? {}
        : (outcomeLabelsQuery.data?.labels ?? {}),
    [outcomeLabelsQuery.data],
  );

  const eventWithQuotes = useMemo(() => {
    const base = baseEventQuery.data ?? null;
    if (!base) return null;
    return mergeQuotesIntoEventModel(base, quotesQuery.data);
  }, [baseEventQuery.data, quotesQuery.data]);

  const eventModel = useMemo(() => {
    if (!eventWithQuotes) return null;
    return mergeMetricsIntoEventModel(eventWithQuotes, metricsQuery.data);
  }, [eventWithQuotes, metricsQuery.data]);

  const initialSelection = useMemo(
    () => getOptionByLookupKey(eventModel, input.initialLookupKey),
    [eventModel, input.initialLookupKey],
  );

  const selectedMarketKey = useMemo(() => {
    const lookupKey =
      selectedMarketKeyState ?? initialSelection?.marketKey ?? null;
    const market = getMarketByKey(eventModel, lookupKey);
    return market?.marketKey ?? null;
  }, [eventModel, initialSelection?.marketKey, selectedMarketKeyState]);

  const selectedOptionKey = useMemo(() => {
    const market = getMarketByKey(eventModel, selectedMarketKey);
    const lookupKey =
      selectedOptionKeyState ??
      (selectedMarketKeyState == null &&
      initialSelection?.marketKey === selectedMarketKey
        ? initialSelection.optionKey
        : null);
    const option = getOptionByKey(market, lookupKey);
    return option?.optionKey ?? null;
  }, [
    eventModel,
    initialSelection?.marketKey,
    initialSelection?.optionKey,
    selectedMarketKey,
    selectedMarketKeyState,
    selectedOptionKeyState,
  ]);

  const selectByLookupKey = useCallback(
    (lookup: string | null | undefined) => {
      const found = getOptionByLookupKey(eventModel, lookup);
      if (!found) return;
      setSelectedMarketKey(found.marketKey);
      setSelectedOptionKey(found.optionKey);
    },
    [eventModel],
  );

  const error = getTradeEventBlockingError({
    baseEventError: baseEventQuery.error,
    quotesError: quotesQuery.error,
    metricsError: metricsQuery.error,
    outcomeLabelsError: outcomeLabelsQuery.error,
  });

  return {
    eventModel,
    outcomeLabelsByMarketKey,
    selectedMarketKey,
    selectedOptionKey,
    setSelectedMarketKey,
    setSelectedOptionKey,
    selectByLookupKey,
    isLoading: baseEventQuery.isLoading,
    isFetching:
      baseEventQuery.isFetching ||
      quotesQuery.isFetching ||
      metricsQuery.isFetching ||
      outcomeLabelsQuery.isFetching,
    error,
    refetch: () => {
      void baseEventQuery.refetch();
      void quotesQuery.refetch();
      void metricsQuery.refetch();
      void outcomeLabelsQuery.refetch();
    },
  };
}
