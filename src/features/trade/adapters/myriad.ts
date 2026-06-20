import {
  buildMarketKey,
  buildOptionKey,
  normalizeKeyPart,
  providerInstrumentKey,
} from "@/features/trade/model/keys";
import type {
  ProviderChangeModel,
  ProviderQuoteModel,
  TradeEventModel,
  TradeMarketModel,
  TradeOptionModel,
  TradeSelectionSide,
} from "@/features/trade/model/types";
import type { SingleMyriadEventDto, SingleMyriadMarketDto } from "./dto";
import { type MyriadOutcomeSeed, parseMyriadOutcomes } from "./myriadOutcomes";
import { asString, toNum } from "./utils";

const EMPTY_QUOTE: ProviderQuoteModel = {
  bidCents: null,
  askCents: null,
  lastCents: null,
  priceSource: null,
  volume24hUsd: null,
  liquidityUsd: null,
  asOfISO: null,
};
const EMPTY_CHANGES: ProviderChangeModel = {
  change1h: null,
  change24h: null,
  change7d: null,
  change30d: null,
};

function sideForOutcome(label: string): TradeSelectionSide | undefined {
  const normalized = normalizeKeyPart(label);
  if (normalized === "no") return "NO";
  if (normalized === "yes") return "YES";
  return undefined;
}

function createOption(
  eventKey: string,
  marketStableKey: string,
  marketId: string,
  volume24hUsd: number,
  liquidityUsd: number,
  outcome: MyriadOutcomeSeed,
): TradeOptionModel {
  const side = sideForOutcome(outcome.label);
  const instrumentKey = providerInstrumentKey({
    provider: "myriad",
    rawKey: `${marketStableKey}:${outcome.order}`,
    tokenId: outcome.tokenId ?? undefined,
    side,
  });
  return {
    optionKey: buildOptionKey({
      eventKey,
      rowIndex: outcome.order,
      stableKey: `${marketStableKey}:${normalizeKeyPart(outcome.label) || "outcome"}:${outcome.order}`,
      label: outcome.label,
    }),
    label: outcome.label,
    order: outcome.order,
    providerIds: {
      myriad: {
        instrumentKey,
        side,
        marketId,
        tokenId: outcome.tokenId,
        ticker: null,
        conditionId: null,
      },
    },
    providerQuotes: {
      myriad: {
        ...EMPTY_QUOTE,
        lastCents: outcome.priceCents,
        volume24hUsd,
        liquidityUsd,
      },
    },
    changes: {
      myriad: {
        ...EMPTY_CHANGES,
        change24h: outcome.change24h,
        change7d: outcome.change7d,
        change30d: outcome.change30d,
      },
    },
  };
}

export function buildMyriadMarket(
  eventKey: string,
  row: SingleMyriadMarketDto,
  index: number,
): TradeMarketModel {
  const marketId = asString(row.id) ?? `myriad-${index}`;
  const question =
    asString(row.question) ?? asString(row.title) ?? `Market ${index + 1}`;
  const volume24hUsd = toNum(row.agg_sum_volume24hr ?? row.volume24hr) ?? 0;
  const liquidityUsd =
    toNum(row.agg_sum_liquidity ?? row.liquiditynum ?? row.liquidity) ?? 0;
  const outcomes = parseMyriadOutcomes(row);
  const openInterestFromOutcomes = outcomes.reduce<number>((acc, outcome) => {
    return acc + (outcome.openInterestUsd ?? 0);
  }, 0);
  const openInterestUsd =
    toNum(
      row.open_interest_usd ??
        row.openInterestUsd ??
        row.open_interest ??
        row.openInterest,
    ) ?? (openInterestFromOutcomes > 0 ? openInterestFromOutcomes : null);
  const providers: TradeMarketModel["providers"] = ["myriad"];

  return {
    marketKey: buildMarketKey(eventKey, `myriad:${marketId}`),
    question,
    groupKey: eventKey,
    providers,
    options: outcomes.map((outcome) =>
      createOption(
        eventKey,
        marketId,
        marketId,
        volume24hUsd,
        liquidityUsd,
        outcome,
      ),
    ),
    stats: {
      volumeUsd: toNum(row.agg_total_volume ?? row.volumenum ?? row.volume),
      volume24hUsd,
      liquidityUsd,
      openInterestUsd,
    },
    providerAvailability: {
      myriad: { state: "open" as const, reason: null, asOfISO: null },
    },
    providerMetadata: {
      myriad: {
        description:
          asString(row.description) ?? asString(row.event_description),
        marketSlug: asString(row.slug) ?? asString(row.event_slug),
        networkId: asString(row.network_id),
        // AMM (no depth) vs Order Book (live depth). Drives whether the trade
        // page opens a live stream and renders the order book.
        tradingModel: row.trading_model === "ob" ? "ob" : "amm",
        imageUrl:
          asString(row.image_url) ??
          asString(row.thumbnail_url) ??
          asString(row.event_image_url),
      },
    },
  };
}

export function adaptSingleMyriadEvent(
  eventKey: string,
  payload: SingleMyriadEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const markets = Array.isArray(payload.markets) ? payload.markets : [];
  const first = markets[0] ?? null;

  return {
    eventKey,
    mode: "single",
    title:
      asString(event?.event_title) ??
      asString(first?.event_title) ??
      asString(first?.title) ??
      eventKey,
    category:
      asString(event?.event_category) ??
      asString(first?.event_category) ??
      null,
    closesAtISO:
      asString(event?.rep_close_time) ??
      asString(first?.rep_close_time) ??
      asString(first?.enddate) ??
      asString(first?.resolution_time),
    imageUrl:
      asString(event?.event_image_url) ??
      asString(first?.event_image_url) ??
      asString(first?.image_url) ??
      asString(first?.thumbnail_url),
    providers: ["myriad"],
    markets: markets.map((row, index) =>
      buildMyriadMarket(eventKey, row, index),
    ),
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}
