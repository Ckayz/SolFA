import {
  adaptCompareClusterEvent,
  adaptMatchedEvent,
  adaptSinglePolymarketEvent,
  type CompareClusterEventDto,
  type MatchedEventDto,
  type SinglePolymarketEventDto,
} from "@/features/trade/adapters";
import {
  getOptionByLookupKey,
  type TradeEventModel,
} from "@/features/trade/model";
import { stripClusterKeyPrefix } from "@/lib/markets/stripClusterKeyPrefix";

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function isMatchedPayload(
  payload: CompareClusterEventDto | MatchedEventDto | null,
): payload is MatchedEventDto {
  return Array.isArray((payload as MatchedEventDto | null)?.markets);
}

function ensureMarketsPayload<T extends { markets?: unknown[] }>(
  payload: T & { rows?: unknown[] },
): T {
  if (Array.isArray(payload.markets) || !Array.isArray(payload.rows)) {
    return payload;
  }
  return { ...payload, markets: payload.rows } as T;
}

function singleProviderEventKey(eventKey: string): string {
  return stripClusterKeyPrefix(eventKey).replace(/^event:/, "");
}

export function buildComparePayloadPath(eventKey: string): string {
  const cleanKey = stripClusterKeyPrefix(eventKey);
  const params = new URLSearchParams();
  params.set("clusterId", cleanKey);
  params.set("limit", "200");
  return `/api/compare/markets?${params.toString()}`;
}

export function buildCompareEventMarketsPath(eventKey: string): string {
  const cleanKey = stripClusterKeyPrefix(eventKey);
  const params = new URLSearchParams();
  params.set("source", "compare-cluster");
  params.set("eventKey", cleanKey);
  params.set("limit", "50");
  return `/api/event-markets?${params.toString()}`;
}

export function buildComparePolymarketLookupPath(eventKey: string): string {
  const params = new URLSearchParams();
  params.set("source", "single-polymarket");
  params.set("eventKey", singleProviderEventKey(eventKey));
  params.set("limit", "50");
  return `/api/event-markets?${params.toString()}`;
}

async function fetchCompareEventMarketsPayload(
  eventKey: string,
): Promise<Response> {
  return fetch(buildCompareEventMarketsPath(eventKey));
}

async function fetchComparePolymarketLookupPayload(
  eventKey: string,
): Promise<Response> {
  return fetch(buildComparePolymarketLookupPath(eventKey));
}

async function fetchComparePayload(eventKey: string): Promise<Response> {
  return fetch(buildComparePayloadPath(eventKey));
}

async function fetchMatchedPayload(eventKey: string): Promise<Response> {
  const cleanKey = stripClusterKeyPrefix(eventKey);
  const params = new URLSearchParams();
  params.set("eventKey", cleanKey);
  params.set("limit", "200");
  return fetch(`/api/matched/markets?${params.toString()}`);
}

function compareFetchError(statuses: {
  eventMarketsStatus: number;
  compareStatus?: number;
  matchedStatus?: number;
}): Error {
  const parts = [`event-markets ${statuses.eventMarketsStatus}`];
  if (statuses.compareStatus != null) {
    parts.push(`legacy compare ${statuses.compareStatus}`);
  }
  if (statuses.matchedStatus != null) {
    parts.push(`matched fallback ${statuses.matchedStatus}`);
  }

  return new Error(`Compare event fetch failed: ${parts.join("; ")}`);
}

async function withLookupFallbackMarket(
  eventKey: string,
  model: TradeEventModel,
  initialLookupKey?: string | null,
  // Optional in-flight lookup prefetched in parallel with the primary fetch.
  lookupPayloadPromise?: Promise<Response>,
): Promise<TradeEventModel> {
  if (!initialLookupKey || getOptionByLookupKey(model, initialLookupKey)) {
    // Outcome already present: discard any prefetched lookup. Swallow its
    // rejection so the unused promise never surfaces as unhandled.
    lookupPayloadPromise?.catch(() => {});
    return model;
  }

  // The compare detail feed may omit the parent representative row. Pull the
  // Polymarket event rows only when the requested outcome is missing. Reuse the
  // already-in-flight prefetch when available so the round-trip overlaps the
  // primary fetch instead of running serially after it.
  const response = await (lookupPayloadPromise ??
    fetchComparePolymarketLookupPayload(eventKey));
  if (!response.ok) return model;

  const payload = ensureMarketsPayload(
    ((await readJson<SinglePolymarketEventDto & { rows?: unknown[] }>(
      response,
    )) ?? {}) as SinglePolymarketEventDto & { rows?: unknown[] },
  );
  const singleModel = adaptSinglePolymarketEvent(
    singleProviderEventKey(eventKey),
    payload,
  );
  const selection = getOptionByLookupKey(singleModel, initialLookupKey);
  if (!selection) return model;

  const market = singleModel.markets.find(
    (candidate) => candidate.marketKey === selection.marketKey,
  );
  if (!market) return model;

  const hasMarket = model.markets.some(
    (candidate) => candidate.marketKey === market.marketKey,
  );
  if (hasMarket) return model;

  return {
    ...model,
    providers: Array.from(new Set([...model.providers, ...market.providers])),
    markets: [market, ...model.markets],
  };
}

export async function fetchCompareEventModel(
  eventKey: string,
  initialLookupKey?: string | null,
): Promise<TradeEventModel> {
  // When an outcome lookup is requested the compare payload may omit its row,
  // forcing a Polymarket lookup. Kick that lookup off NOW so it overlaps the
  // primary fetch below; withLookupFallbackMarket consumes (or discards) it.
  // Only prefetch when a lookup key exists so behavior is unchanged otherwise.
  const lookupPayloadPromise = initialLookupKey
    ? fetchComparePolymarketLookupPayload(eventKey)
    : undefined;

  const eventMarketsResponse = await fetchCompareEventMarketsPayload(eventKey);
  if (eventMarketsResponse.ok) {
    const payload = await readJson<CompareClusterEventDto | MatchedEventDto>(
      eventMarketsResponse,
    );

    // WC compare-cluster payloads carry per-venue event keys so a selected venue
    // can be loaded as its own complete single-venue market. Surface them onto the
    // model (the adapters don't know about this field).
    const providerEventKeys = (
      payload as { providerEventKeys?: TradeEventModel["providerEventKeys"] } | null
    )?.providerEventKeys;
    const withKeys = (model: TradeEventModel): TradeEventModel =>
      providerEventKeys ? { ...model, providerEventKeys } : model;

    if (isMatchedPayload(payload)) {
      return withKeys(
        await withLookupFallbackMarket(
          eventKey,
          adaptMatchedEvent(eventKey, payload),
          initialLookupKey,
          lookupPayloadPromise,
        ),
      );
    }

    return withKeys(
      await withLookupFallbackMarket(
        eventKey,
        adaptCompareClusterEvent(eventKey, payload ?? {}),
        initialLookupKey,
        lookupPayloadPromise,
      ),
    );
  }

  const compareResponse = await fetchComparePayload(eventKey);
  if (compareResponse.ok) {
    const payload = await readJson<CompareClusterEventDto | MatchedEventDto>(
      compareResponse,
    );

    if (isMatchedPayload(payload)) {
      return withLookupFallbackMarket(
        eventKey,
        adaptMatchedEvent(eventKey, payload),
        initialLookupKey,
        lookupPayloadPromise,
      );
    }

    return withLookupFallbackMarket(
      eventKey,
      adaptCompareClusterEvent(eventKey, payload ?? {}),
      initialLookupKey,
      lookupPayloadPromise,
    );
  }

  if (compareResponse.status !== 404) {
    // Discard the prefetched lookup on the error path so it never goes
    // unhandled (no fallback path will await it here).
    lookupPayloadPromise?.catch(() => {});
    throw compareFetchError({
      eventMarketsStatus: eventMarketsResponse.status,
      compareStatus: compareResponse.status,
    });
  }

  const matchedResponse = await fetchMatchedPayload(eventKey);
  if (!matchedResponse.ok) {
    lookupPayloadPromise?.catch(() => {});
    throw compareFetchError({
      eventMarketsStatus: eventMarketsResponse.status,
      compareStatus: compareResponse.status,
      matchedStatus: matchedResponse.status,
    });
  }

  const payload = (await readJson<MatchedEventDto>(matchedResponse)) ?? {};
  return withLookupFallbackMarket(
    eventKey,
    adaptMatchedEvent(eventKey, payload),
    initialLookupKey,
    lookupPayloadPromise,
  );
}
