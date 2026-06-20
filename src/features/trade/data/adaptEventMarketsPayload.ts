import {
  adaptSingleGeminiEvent,
  adaptSingleHydromancerEvent,
  adaptSingleKalshiEvent,
  adaptSingleLimitlessEvent,
  adaptSingleMyriadEvent,
  adaptSingleOpinionEvent,
  adaptSinglePolymarketEvent,
  adaptSinglePredictfunEvent,
  adaptSingleSxbetEvent,
  type SingleGeminiEventDto,
  type SingleHydromancerEventDto,
  type SingleKalshiEventDto,
  type SingleLimitlessEventDto,
  type SingleMyriadEventDto,
  type SingleOpinionEventDto,
  type SinglePolymarketEventDto,
  type SinglePredictfunEventDto,
  type SingleSxbetEventDto,
} from "@/features/trade/adapters";
import type { TradeEventModel, TradeProvider } from "@/features/trade/model";

// The migrated event-markets route returns `{ rows }`; legacy adapters read
// `{ markets }`. Keep the adapter contract stable at the fetch boundary.
export function ensureMarketsPayload<T extends { markets?: unknown[] }>(
  payload: T & { rows?: unknown[] },
): T {
  if (Array.isArray(payload.markets) || !Array.isArray(payload.rows)) {
    return payload;
  }
  return { ...payload, markets: payload.rows } as T;
}

// Single source of truth for the per-provider single-event adapter switch.
// Used by both the client-side React Query fetcher (useTradeEventModel) and the
// server-side prefetch (fetchInitialEventModel) so they cannot drift apart.
export function adaptEventMarketsPayload(
  provider: TradeProvider,
  eventKey: string,
  raw: unknown,
): TradeEventModel {
  if (provider === "kalshi") {
    return adaptSingleKalshiEvent(
      eventKey,
      ensureMarketsPayload(raw as SingleKalshiEventDto & { rows?: unknown[] }),
    );
  }
  if (provider === "gemini") {
    return adaptSingleGeminiEvent(
      eventKey,
      ensureMarketsPayload(raw as SingleGeminiEventDto & { rows?: unknown[] }),
    );
  }
  if (provider === "myriad") {
    return adaptSingleMyriadEvent(
      eventKey,
      ensureMarketsPayload(raw as SingleMyriadEventDto & { rows?: unknown[] }),
    );
  }
  if (provider === "opinion") {
    return adaptSingleOpinionEvent(
      eventKey,
      ensureMarketsPayload(raw as SingleOpinionEventDto & { rows?: unknown[] }),
    );
  }
  if (provider === "limitless") {
    return adaptSingleLimitlessEvent(
      eventKey,
      ensureMarketsPayload(
        raw as SingleLimitlessEventDto & { rows?: unknown[] },
      ),
    );
  }
  if (provider === "hydromancer") {
    return adaptSingleHydromancerEvent(
      eventKey,
      ensureMarketsPayload(
        raw as SingleHydromancerEventDto & { rows?: unknown[] },
      ),
    );
  }
  if (provider === "predictfun") {
    return adaptSinglePredictfunEvent(
      eventKey,
      ensureMarketsPayload(
        raw as SinglePredictfunEventDto & { rows?: unknown[] },
      ),
    );
  }
  if (provider === "sxbet") {
    return adaptSingleSxbetEvent(
      eventKey,
      ensureMarketsPayload(raw as SingleSxbetEventDto & { rows?: unknown[] }),
    );
  }
  // Default: polymarket
  return adaptSinglePolymarketEvent(
    eventKey,
    ensureMarketsPayload(
      raw as SinglePolymarketEventDto & { rows?: unknown[] },
    ),
  );
}
