import {
  compareBaseProviderRank,
  getOrderedCompareProviders,
  pickCompareBaseProvider,
} from "@/features/trade/model/compareProviders";
import {
  buildMarketKey,
  buildOptionKey,
  marketMatchStableKey,
  normalizeKeyPart,
  providerInstrumentKey,
} from "@/features/trade/model/keys";
import type {
  ProviderChangeModel,
  ProviderInstrumentId,
  ProviderQuoteModel,
  TradeEventModel,
  TradeMarketModel,
  TradeOptionModel,
  TradeProvider,
  TradeSelectionSide,
} from "@/features/trade/model/types";
import {
  buildHydromancerBucketGroupTitle,
  buildHydromancerDisplayTitle,
  buildHydromancerShortLabel,
  isHydromancerHiddenBucketRow,
} from "@/lib/markets/hydromancerDisplay";
import { normalizeStoredPriceChange } from "@/lib/markets/normalizeStoredPriceChange";
import { polymarketCryptoIconUrlFromSymbols } from "@/lib/markets/polymarketCryptoIcon";
import { deriveThresholdShortLabel } from "@/lib/markets/synthesizeGroupItemTitle";
import type {
  CompareAlignedMarketRowDto,
  CompareClusterEventDto,
  MatchedEventDto,
  MatchedMarketRowDto,
  SingleGeminiEventDto,
  SingleGeminiMarketDto,
  SingleHydromancerEventDto,
  SingleHydromancerMarketDto,
  SingleKalshiEventDto,
  SingleKalshiMarketDto,
  SingleLimitlessEventDto,
  SingleLimitlessMarketDto,
  SingleMyriadEventDto,
  SingleMyriadMarketDto,
  SingleOpinionEventDto,
  SingleOpinionMarketDto,
  SinglePolymarketEventDto,
  SinglePolymarketMarketDto,
  SinglePredictfunEventDto,
  SinglePredictfunMarketDto,
  SingleSxbetEventDto,
  SingleSxbetMarketDto,
} from "./dto";
import { adaptSingleMyriadEvent, buildMyriadMarket } from "./myriad";
import { asArray, asString, toCents, toNum } from "./utils";

const EMPTY_QUOTE: ProviderQuoteModel = {
  bidCents: null,
  askCents: null,
  lastCents: null,
  volume24hUsd: null,
  liquidityUsd: null,
  asOfISO: null,
  priceSource: null,
};

const EMPTY_CHANGES: ProviderChangeModel = {
  change1h: null,
  change24h: null,
  change7d: null,
  change30d: null,
};

function firstStoredChange(...values: unknown[]): number | null {
  for (const value of values) {
    const normalized = normalizeStoredPriceChange(value);
    if (normalized != null) return normalized;
  }
  return null;
}

function storedPolymarketChanges(
  rowRecord: Record<string, unknown>,
  eventRecord: Record<string, unknown>,
): ProviderChangeModel {
  // Backend market rows may carry precomputed snapshot changes even when the
  // live overview endpoint has no per-token history for the market.
  return {
    ...EMPTY_CHANGES,
    change1h: firstStoredChange(
      rowRecord.price_change_1h,
      rowRecord.change_1h,
      eventRecord.price_change_1h,
      eventRecord.change_1h,
    ),
    change24h: firstStoredChange(
      rowRecord.price_change_24h,
      rowRecord.change_24h,
      eventRecord.price_change_24h,
      eventRecord.change_24h,
    ),
    change7d: firstStoredChange(
      rowRecord.price_change_7d,
      rowRecord.change_7d,
      eventRecord.price_change_7d,
      eventRecord.change_7d,
    ),
    change30d: firstStoredChange(
      rowRecord.price_change_30d,
      rowRecord.change_30d,
      eventRecord.price_change_30d,
      eventRecord.change_30d,
    ),
  };
}

type OutcomeSeed = {
  label: string;
  order: number;
  tokenId: string | null;
  priceCents: number | null;
};

function normalizeLabel(value: unknown): string {
  return normalizeKeyPart(value);
}

function toBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  const text = asString(value)?.toLowerCase();
  if (!text) return null;
  if (text === "true" || text === "t" || text === "1" || text === "yes") {
    return true;
  }
  if (text === "false" || text === "f" || text === "0" || text === "no") {
    return false;
  }
  return null;
}

function canonicalSide(label: string): TradeSelectionSide | null {
  const x = normalizeLabel(label);
  if (!x) return null;
  if (x === "yes" || x === "y" || x === "true" || x === "up") return "YES";
  if (x === "no" || x === "n" || x === "false" || x === "down") return "NO";
  return null;
}

function sideForOutcome(label: string, order: number): TradeSelectionSide {
  const explicit = canonicalSide(label);
  if (explicit) return explicit;
  return order === 1 ? "NO" : "YES";
}

function sideForNonBinary(label: string): TradeSelectionSide {
  return canonicalSide(label) ?? "YES";
}

function parseStrictBinaryOutcomeSeeds(args: {
  outcomesRaw: unknown;
  pricesRaw: unknown;
  tokenIdsRaw: unknown;
}): OutcomeSeed[] {
  const rawLabels = asArray(args.outcomesRaw).map((value) =>
    String(value ?? "").trim(),
  );
  const rawPrices = asArray(args.pricesRaw);
  const rawTokenIds = asArray(args.tokenIdsRaw).map((value) =>
    String(value ?? "").trim(),
  );

  if (
    rawLabels.length !== 2 ||
    rawPrices.length !== 2 ||
    rawTokenIds.length !== 2
  ) {
    return [];
  }

  if (!rawTokenIds[0] || !rawTokenIds[1]) return [];

  const sides = rawLabels.map((label) => canonicalSide(label));
  if (!sides[0] || !sides[1] || sides[0] === sides[1]) {
    return [];
  }

  const bySide: Partial<Record<TradeSelectionSide, OutcomeSeed>> = {};
  for (let i = 0; i < 2; i += 1) {
    const side = sides[i] as TradeSelectionSide;
    bySide[side] = {
      label: side === "YES" ? "Yes" : "No",
      order: side === "YES" ? 0 : 1,
      tokenId: rawTokenIds[i],
      priceCents: toCents(rawPrices[i]),
    };
  }

  const yes = bySide.YES;
  const no = bySide.NO;
  if (!yes || !no) return [];

  return [yes, no];
}

function parseOutcomeSeeds(args: {
  outcomesRaw: unknown;
  pricesRaw: unknown;
  tokenIdsRaw: unknown;
  fallbackBinaryWhenMissing?: boolean;
}): OutcomeSeed[] {
  const labelsRaw = asArray(args.outcomesRaw).map((x) =>
    String(x ?? "").trim(),
  );
  const pricesRaw = asArray(args.pricesRaw);
  const tokenIdsRaw = asArray(args.tokenIdsRaw).map((x) =>
    String(x ?? "").trim(),
  );

  const maxLen = Math.max(
    labelsRaw.length,
    pricesRaw.length,
    tokenIdsRaw.length,
  );
  if (maxLen === 0 && args.fallbackBinaryWhenMissing) {
    return [
      { label: "Yes", order: 0, tokenId: null, priceCents: null },
      { label: "No", order: 1, tokenId: null, priceCents: null },
    ];
  }
  if (maxLen === 0) return [];

  const out: OutcomeSeed[] = [];
  for (let i = 0; i < maxLen; i += 1) {
    const rawLabel = labelsRaw[i];
    out.push({
      label: rawLabel || `Option ${i + 1}`,
      order: i,
      tokenId: tokenIdsRaw[i] || null,
      priceCents: toCents(pricesRaw[i]),
    });
  }
  return out;
}

function firstNum(...values: unknown[]): number | null {
  for (const value of values) {
    const n = toNum(value);
    if (n != null) return n;
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function limitlessTokenPair(row: Record<string, unknown>): {
  yes: string | null;
  no: string | null;
} {
  const tokens = asRecord(row.tokens) ?? asRecord(row.tokens_json);
  const tokenIds = asArray(
    row.positionIds ??
      row.position_ids ??
      row.position_ids_json ??
      row.token_ids_json ??
      row.clobtokenids_json ??
      row.clobTokenIds ??
      row.clob_token_ids,
  ).map((value) => asString(value));

  return {
    yes:
      asString(row.yes_token_id) ??
      asString(row.yesTokenId) ??
      asString(row.outcome_1_token_id) ??
      asString(tokens?.yes) ??
      tokenIds[0] ??
      null,
    no:
      asString(row.no_token_id) ??
      asString(row.noTokenId) ??
      asString(row.outcome_2_token_id) ??
      asString(tokens?.no) ??
      tokenIds[1] ??
      null,
  };
}

function buildOptionBase(args: {
  eventKey: string;
  marketStableKey: string;
  outcome: OutcomeSeed;
}): Pick<TradeOptionModel, "optionKey" | "label" | "order"> {
  const outcomePart =
    normalizeLabel(args.outcome.label) || `outcome-${args.outcome.order}`;
  return {
    optionKey: buildOptionKey({
      eventKey: args.eventKey,
      rowIndex: args.outcome.order,
      stableKey: `${args.marketStableKey}:${outcomePart}:${args.outcome.order}`,
      label: args.outcome.label,
    }),
    label: args.outcome.label,
    order: args.outcome.order,
  };
}

function createProviderIds(args: {
  provider: TradeProvider;
  marketStableKey: string;
  outcome: OutcomeSeed;
  side: TradeSelectionSide;
  marketId?: string | null;
  tokenId?: string | null;
  ticker?: string | null;
  conditionId?: string | null;
  settlementMint?: string | null;
}): ProviderInstrumentId {
  return {
    instrumentKey: providerInstrumentKey({
      provider: args.provider,
      rawKey: `${args.marketStableKey}:${args.outcome.order}`,
      tokenId: args.tokenId ?? args.outcome.tokenId,
      ticker: args.ticker,
      conditionId: args.conditionId,
      side: args.side,
    }),
    side: args.side,
    tokenId: args.tokenId ?? args.outcome.tokenId ?? null,
    ticker: args.ticker ?? null,
    conditionId: args.conditionId ?? null,
    marketId: args.marketId ?? null,
    settlementMint: args.settlementMint ?? null,
  };
}

function findOptionToMerge(
  options: TradeOptionModel[],
  label: string,
  side: TradeSelectionSide,
  orderHint: number,
): TradeOptionModel | null {
  const normalized = normalizeLabel(label);
  const exact = options.find((x) => normalizeLabel(x.label) === normalized);
  if (exact) return exact;

  const sideMatch = options.find((x) => canonicalSide(x.label) === side);
  if (sideMatch) return sideMatch;

  return options[orderHint] ?? null;
}

function ensureOption(
  options: TradeOptionModel[],
  args: {
    eventKey: string;
    marketStableKey: string;
    label: string;
    order: number;
  },
): TradeOptionModel {
  const existing = findOptionToMerge(
    options,
    args.label,
    sideForOutcome(args.label, args.order),
    args.order,
  );
  if (existing) return existing;

  const created: TradeOptionModel = {
    ...buildOptionBase({
      eventKey: args.eventKey,
      marketStableKey: args.marketStableKey,
      outcome: {
        label: args.label,
        order: args.order,
        tokenId: null,
        priceCents: null,
      },
    }),
    providerIds: {},
    providerQuotes: {},
    changes: {},
  };
  options.push(created);
  return created;
}

function attachProviderToOption(
  option: TradeOptionModel,
  provider: TradeProvider,
  ids: ProviderInstrumentId,
  quote: Partial<ProviderQuoteModel>,
) {
  option.providerIds = {
    ...option.providerIds,
    [provider]: ids,
  };
  option.providerQuotes = {
    ...option.providerQuotes,
    [provider]: {
      ...EMPTY_QUOTE,
      ...(option.providerQuotes[provider] ?? null),
      ...quote,
    },
  };
  option.changes = {
    ...option.changes,
    [provider]: {
      ...EMPTY_CHANGES,
      ...(option.changes[provider] ?? null),
    },
  };
}

function clampCents(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function roundCents1dp(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseTimeMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1_000_000_000_000 ? value : value * 1000;
  }

  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    if (/^\d+$/.test(text)) {
      const parsed = Number(text);
      if (Number.isFinite(parsed))
        return parsed > 1_000_000_000_000 ? parsed : parsed * 1000;
    }
    const parsed = Date.parse(text);
    if (Number.isFinite(parsed)) return parsed;
  }

  return null;
}

function parseTagStrings(value: unknown): string[] | null {
  const rows = asArray(value);
  if (rows.length === 0) return null;

  const out = rows
    .map((entry) => {
      if (typeof entry === "string") return entry.trim();
      if (!entry || typeof entry !== "object") return "";
      const row = entry as Record<string, unknown>;
      return (
        asString(row.slug) ??
        asString(row.label) ??
        asString(row.name) ??
        asString(row.tag) ??
        asString(row.ticker) ??
        ""
      );
    })
    .filter((tag): tag is string => Boolean(tag));

  if (out.length === 0) return null;
  return Array.from(new Set(out));
}

function informativeShortLabel(value: unknown): string | null {
  const text = asString(value);
  if (!text || /^(yes|no)$/i.test(text)) return null;
  return text;
}

function humanizeMarketType(value: string | null | undefined): string | null {
  const raw = asString(value);
  if (!raw) return null;

  const normalized = raw.toLowerCase().replace(/[\s-]+/g, "_");
  switch (normalized) {
    case "moneyline":
      return "Match Winner";
    case "spread":
    case "spreads":
    case "handicap":
    case "handicaps":
      return "Spread";
    case "total":
    case "totals":
    case "over_under":
      return "Totals";
    case "both_teams_to_score":
      return "Both Teams to Score";
    case "draw_no_bet":
      return "Draw No Bet";
    case "double_chance":
      return "Double Chance";
    case "team_total":
    case "team_totals":
      return "Team Totals";
    default:
      return normalized
        .split("_")
        .filter(Boolean)
        .map((word) => word[0]?.toUpperCase() + word.slice(1))
        .join(" ");
  }
}

function deriveEventTitleGroupTitle(args: {
  eventTitle?: string | null;
  shortLabel?: string | null;
  displayTitle?: string | null;
}): string | null {
  const eventTitle = asString(args.eventTitle);
  const shortLabel = informativeShortLabel(args.shortLabel);
  const displayTitle = asString(args.displayTitle);
  if (!eventTitle || !shortLabel) return null;

  const normalizedEventTitle = normalizeKeyPart(eventTitle);
  if (!normalizedEventTitle) return null;
  if (normalizedEventTitle === normalizeKeyPart(shortLabel)) return null;
  if (normalizedEventTitle === normalizeKeyPart(displayTitle)) return null;

  return eventTitle;
}

function derivePolymarketGroupTitle(args: {
  marketType?: string | null;
  eventTitle?: string | null;
  shortLabel?: string | null;
  displayTitle?: string | null;
}): string | null {
  return (
    humanizeMarketType(args.marketType) ??
    deriveEventTitleGroupTitle({
      eventTitle: args.eventTitle,
      shortLabel: args.shortLabel,
      displayTitle: args.displayTitle,
    })
  );
}

function toHttpUrl(value: unknown): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function pickStreamUrl(
  record: Record<string, unknown>,
  preferredKeys: string[] = [],
): string | null {
  const keys = [
    ...preferredKeys,
    "stream_url",
    "streamUrl",
    "live_stream_url",
    "liveStreamUrl",
    "livestream_url",
    "livestreamUrl",
    "broadcast_url",
    "broadcastUrl",
    "video_url",
    "videoUrl",
  ];

  for (const key of keys) {
    const normalized = toHttpUrl(record[key]);
    if (normalized) return normalized;
  }
  return null;
}

function availabilityFromOpenStatus(
  open: boolean | null,
  reasonWhenClosed: string,
) {
  if (open === true)
    return { state: "open" as const, reason: null, asOfISO: null };
  if (open === false)
    return {
      state: "closed" as const,
      reason: reasonWhenClosed,
      asOfISO: null,
    };
  return { state: "unknown" as const, reason: null, asOfISO: null };
}

function firstCents(
  record: Record<string, unknown>,
  keys: string[],
): number | null {
  for (const key of keys) {
    const cents = toCents(record[key]);
    if (cents != null) return cents;
  }
  return null;
}

function deriveBinarySeedFromRecord(args: {
  record: Record<string, unknown>;
  lastKeys: string[];
  bidKeys: string[];
  askKeys: string[];
}): { yesCents: number; noCents: number } | null {
  const lastCents = firstCents(args.record, args.lastKeys);
  if (lastCents != null) {
    const yes = roundCents1dp(clampCents(lastCents));
    return {
      yesCents: yes,
      noCents: roundCents1dp(clampCents(100 - yes)),
    };
  }

  const bidCents = firstCents(args.record, args.bidKeys);
  const askCents = firstCents(args.record, args.askKeys);

  if (bidCents != null && askCents != null) {
    if (bidCents === 0 && askCents === 100) return null;
    const yes = roundCents1dp(clampCents((bidCents + askCents) / 2));
    return {
      yesCents: yes,
      noCents: roundCents1dp(clampCents(100 - yes)),
    };
  }

  const oneSided = bidCents ?? askCents;
  if (oneSided != null) {
    const yes = roundCents1dp(clampCents(oneSided));
    return {
      yesCents: yes,
      noCents: roundCents1dp(clampCents(100 - yes)),
    };
  }

  return null;
}

function applyBinaryComplementSeeds(
  outcomes: OutcomeSeed[],
  fallback: () => { yesCents: number; noCents: number } | null,
): OutcomeSeed[] {
  if (outcomes.length !== 2) return outcomes;

  const yesCents = outcomes[0]?.priceCents ?? null;
  const noCents = outcomes[1]?.priceCents ?? null;

  if (yesCents != null && noCents == null) {
    outcomes[1] = {
      ...outcomes[1],
      priceCents: roundCents1dp(clampCents(100 - yesCents)),
    };
    return outcomes;
  }

  if (yesCents == null && noCents != null) {
    outcomes[0] = {
      ...outcomes[0],
      priceCents: roundCents1dp(clampCents(100 - noCents)),
    };
    return outcomes;
  }

  if (yesCents == null && noCents == null) {
    const seed = fallback();
    if (seed) {
      outcomes[0] = { ...outcomes[0], priceCents: seed.yesCents };
      outcomes[1] = { ...outcomes[1], priceCents: seed.noCents };
    }
  }

  return outcomes;
}

// Parse string/boolean flags from DB rows (handles "true"/"false" strings)
function flagToBool(v: unknown): boolean | null {
  if (v === true || v === "true" || v === "True" || v === "TRUE") return true;
  if (v === false || v === "false" || v === "False" || v === "FALSE")
    return false;
  return null;
}

function inferPolymarketOpen(record: Record<string, unknown>): boolean | null {
  // Phase 2: Check active flag first
  const active = flagToBool(record.active);
  if (active === false) return false;
  // If active is explicitly true, market is open (even if endDate has passed)
  if (active === true) return true;

  // If active is missing, fall back to closed/archived/status/time checks
  const status = String(record.status ?? record.statusEnum ?? "")
    .trim()
    .toLowerCase();
  if (
    flagToBool(record.closed) === true ||
    flagToBool(record.archived) === true
  )
    return false;
  if (
    status === "closed" ||
    status === "resolved" ||
    status === "settled" ||
    status === "archived"
  ) {
    return false;
  }
  // Trust explicit closed: false — market is open even if endDate has passed
  // (common for live sports markets where trading stays open past scheduled start)
  if (flagToBool(record.closed) === false) return true;

  const closeTs = parseTimeMs(record.endDate ?? record.enddate);
  if (closeTs != null) return closeTs > Date.now();
  return null;
}

function inferKalshiOpen(record: Record<string, unknown>): boolean | null {
  // Phase 2: Check active flag first
  const active = flagToBool(record.active);
  if (active === false) return false;
  if (active === true) return true;

  // If active is missing, fall back to status and time checks
  const status = String(record.status ?? record.statusEnum ?? "")
    .trim()
    .toLowerCase();
  if (status === "active" || status === "open" || status === "initialized")
    return true;
  if (
    status === "closed" ||
    status === "resolved" ||
    status === "settled" ||
    status === "expired" ||
    status === "finalized" ||
    status === "inactive"
  ) {
    return false;
  }

  const closeTs =
    parseTimeMs(record.expected_expiration_time) ??
    parseTimeMs(record.close_time) ??
    parseTimeMs(record.latest_expiration_time) ??
    parseTimeMs(record.expiration_time);
  if (closeTs != null) return closeTs > Date.now();
  return null;
}

function inferOpinionOpen(record: Record<string, unknown>): boolean | null {
  // Check closed flag first (pipeline sets this when market ends)
  const closed = flagToBool(record.closed);
  if (closed === true) return false;

  // Check active flag (DB stores as string "true"/"false")
  const active = flagToBool(record.active);
  if (active === false) return false;

  // Fall back to resolvedAt, time, and status checks
  // DB columns are lowercase (resolvedat, cutoffat) — check both cases
  const resolvedAt = Number(record.resolvedAt ?? record.resolvedat ?? 0);
  if (Number.isFinite(resolvedAt) && resolvedAt > 0) return false;

  // Opinion uses "0" to mean "no cutoff" — filter out zero/empty before parsing
  const rawCutoff =
    record.cutoffAt ?? record.cutoffat ?? record.endDate ?? record.enddate;
  const cutoffTs =
    rawCutoff && rawCutoff !== "0" && rawCutoff !== 0
      ? parseTimeMs(rawCutoff)
      : null;
  if (cutoffTs != null) return cutoffTs > Date.now();

  const statusText = String(
    record.statusEnum ?? record.statusenum ?? record.status ?? "",
  )
    .trim()
    .toLowerCase();
  // Opinion uses numeric status: "2" = active/open
  if (statusText === "2" || statusText === "activated" || statusText === "open")
    return true;
  if (
    statusText === "closed" ||
    statusText === "resolved" ||
    statusText === "settled"
  )
    return false;

  // If active is explicitly true and no closed signals found, market is open
  if (active === true) return true;
  return null;
}

function inferLimitlessOpen(record: Record<string, unknown>): boolean | null {
  // Check closed flag first (DB stores as string "true"/"false")
  const closed = flagToBool(record.closed ?? record.is_closed);
  if (closed === true) return false;

  // Check active flag
  const active = flagToBool(record.active);
  if (active === false) return false;

  // Fall back to status and time checks
  const statusText = String(
    record.status ?? record.market_status ?? record.state ?? "",
  )
    .trim()
    .toLowerCase();

  const closeTs = parseTimeMs(
    record.closes_at ??
      record.closesAt ??
      record.end_time ??
      record.endDate ??
      record.enddate ??
      record.close_time ??
      record.resolution_time,
  );
  if (closeTs != null) return closeTs > Date.now();

  if (
    statusText === "open" ||
    statusText === "active" ||
    statusText === "trading" ||
    statusText === "live" ||
    statusText === "funded"
  )
    return true;
  if (
    statusText === "closed" ||
    statusText === "resolved" ||
    statusText === "settled" ||
    statusText === "expired" ||
    statusText === "inactive"
  )
    return false;
  return null;
}

function buildPolymarketMarket(
  eventKey: string,
  row: SinglePolymarketMarketDto,
  index: number,
): TradeMarketModel | null {
  const rowRecord = row as Record<string, unknown>;
  const eventRecord = (rowRecord.event ?? {}) as Record<string, unknown>;
  const marketId =
    asString(rowRecord.id) ??
    asString(rowRecord.slug) ??
    asString(rowRecord.conditionid ?? rowRecord.conditionId) ??
    asString(eventRecord.conditionid ?? eventRecord.conditionId) ??
    `poly-${index}`;

  const question =
    asString(row.question) ??
    asString(eventRecord.question) ??
    `Market ${index + 1}`;
  const displayTitle = question;
  // Compact provider-native row label for grouped markets (e.g., "Fulham FC", "O/U 2.5").
  const groupItemTitle = informativeShortLabel(row.groupItemTitle);
  const description =
    asString(rowRecord.description) ??
    asString(rowRecord.event_description) ??
    asString(eventRecord.description) ??
    asString(eventRecord.event_description) ??
    null;
  const streamUrl = pickStreamUrl(rowRecord, [
    "poly_stream_url",
    "polyStreamUrl",
    "poly_raw_stream_url",
    "poly_raw_streamUrl",
    "polymarket_stream_url",
    "polymarketStreamUrl",
  ]);
  const eventId = asString(rowRecord.event_id) ?? asString(rowRecord.eventId);
  const eventSlug =
    asString(rowRecord.event_slug) ?? asString(rowRecord.eventSlug);
  const eventStartTime =
    asString(rowRecord.event_start_time) ??
    asString(rowRecord.eventStartTime) ??
    asString(rowRecord.start_time) ??
    asString(rowRecord.startTime);
  const parentEventId =
    asString(rowRecord.parent_event_id) ??
    asString(rowRecord.parentEventId) ??
    eventId;
  const parentEventSlug =
    asString(rowRecord.parent_event_slug) ??
    asString(rowRecord.parentEventSlug) ??
    eventSlug;
  const tags = parseTagStrings(rowRecord.tags_json ?? rowRecord.tags);
  const underlyingSymbols = asArray(
    rowRecord.underlying_symbols_json ??
      rowRecord.underlyingSymbols ??
      rowRecord.underlying_symbols,
  )
    .map((x) => asString(x))
    .filter((x): x is string => Boolean(x));
  const marketType = asString(
    rowRecord.market_type ?? rowRecord.marketType ?? rowRecord.sportsMarketType,
  );
  const eventTitle =
    asString(row.event_title) ?? asString(rowRecord.eventTitle) ?? null;
  const groupTitle = derivePolymarketGroupTitle({
    marketType,
    eventTitle,
    shortLabel: groupItemTitle,
    displayTitle,
  });
  const priceToBeat = toNum(
    rowRecord.price_to_beat ??
      rowRecord.priceToBeat ??
      rowRecord.target_price ??
      rowRecord.targetPrice ??
      rowRecord.strike_price ??
      rowRecord.strikePrice,
  );
  const priceToBeatSource =
    asString(rowRecord.price_to_beat_source) ??
    asString(rowRecord.priceToBeatSource);
  const conditionId =
    asString(row.conditionid) ??
    asString(rowRecord.conditionId) ??
    asString(eventRecord.conditionid ?? eventRecord.conditionId);
  const hasRewards = toBool(rowRecord.has_rewards);
  const rewardsDailyRate = toNum(rowRecord.rewards_total_daily_rate);
  const rewardsMaxSpread = toNum(rowRecord.rewards_max_spread);
  const rewardsMinSize = toNum(rowRecord.rewards_min_size);
  const rewardsCompetition = toNum(rowRecord.market_competitiveness);
  const rewardsSpread = toNum(rowRecord.spread);
  const outcomeArgs = {
    outcomesRaw:
      rowRecord.outcomes_json ??
      rowRecord.outcomes ??
      eventRecord.outcomes_json ??
      eventRecord.outcomes,
    pricesRaw:
      row.outcomeprices_json ??
      rowRecord.outcomePrices_json ??
      rowRecord.outcomePrices ??
      eventRecord.outcomeprices_json ??
      eventRecord.outcomePrices_json ??
      eventRecord.outcomePrices,
    tokenIdsRaw:
      rowRecord.clobTokenIds_json ??
      row.clobtokenids_json ??
      rowRecord.clobTokenIds ??
      eventRecord.clobTokenIds_json ??
      eventRecord.clobtokenids_json ??
      eventRecord.clobTokenIds,
  };

  // Try strict YES/NO parsing first; fall back to non-strict parser
  // for sports markets with team-name outcomes (e.g. "Sangal" / "Omega").
  let outcomes = parseStrictBinaryOutcomeSeeds(outcomeArgs);
  if (outcomes.length === 0) {
    outcomes = parseOutcomeSeeds(outcomeArgs);
  }

  // Require at least two outcomes (binary or team-name pair).
  if (outcomes.length < 2) return null;
  const storedChanges = storedPolymarketChanges(rowRecord, eventRecord);

  const options: TradeOptionModel[] = outcomes.map((outcome) => {
    // Maps YES/NO labels canonically; team names fall back by order index.
    const side = sideForOutcome(outcome.label, outcome.order);
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketId,
      outcome,
    });

    return {
      ...optionBase,
      providerIds: {
        polymarket: createProviderIds({
          provider: "polymarket",
          marketStableKey: marketId,
          outcome,
          side,
          marketId,
          tokenId: outcome.tokenId,
          conditionId,
        }),
      },
      providerQuotes: {
        polymarket: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
        },
      },
      changes: {
        polymarket: { ...storedChanges },
      },
    };
  });

  // Use provider-native compact labels for grouped rows; keep the full question separately.
  const shortLabel = groupItemTitle;

  return {
    marketKey: buildMarketKey(eventKey, `polymarket:${marketId}`),
    question,
    displayTitle,
    shortLabel,
    groupTitle,
    groupKey: parentEventSlug ?? eventKey,
    providers: ["polymarket"],
    options,
    stats: {
      /* Total lifetime volume from volume/volumenum fields */
      volumeUsd:
        toNum(
          row.volume ??
            row.volumenum ??
            rowRecord.volumeNum ??
            eventRecord.volume ??
            eventRecord.volumenum ??
            eventRecord.volumeNum,
        ) ?? null,
      /* 24h volume — only use volume24hr, don't fall back to total volume */
      volume24hUsd: toNum(row.volume24hr ?? eventRecord.volume24hr) ?? 0,
      liquidityUsd:
        toNum(
          row.liquiditynum ??
            row.liquidity ??
            rowRecord.liquidityNum ??
            eventRecord.liquiditynum ??
            eventRecord.liquidity ??
            eventRecord.liquidityNum,
        ) ?? 0,
      openInterestUsd:
        toNum(
          rowRecord.open_interest ??
            rowRecord.openInterest ??
            eventRecord.open_interest ??
            eventRecord.openInterest,
        ) ?? null,
    },
    providerAvailability: {
      polymarket: availabilityFromOpenStatus(
        inferPolymarketOpen(rowRecord),
        "Polymarket market is closed.",
      ),
    },
    providerMetadata: {
      polymarket: {
        description,
        resolutionRules: description,
        eventId,
        eventSlug,
        eventStartTime,
        parentEventId,
        parentEventSlug,
        imageUrl: asString(row.image_url) ?? asString(rowRecord.image),
        tags,
        marketType,
        underlyingSymbols:
          underlyingSymbols.length > 0 ? underlyingSymbols : null,
        priceToBeat:
          priceToBeat != null && Number.isFinite(priceToBeat) && priceToBeat > 0
            ? priceToBeat
            : null,
        priceToBeatSource,
        hasRewards,
        rewardsDailyRate:
          rewardsDailyRate != null &&
          Number.isFinite(rewardsDailyRate) &&
          rewardsDailyRate > 0
            ? rewardsDailyRate
            : null,
        rewardsMaxSpread:
          rewardsMaxSpread != null && Number.isFinite(rewardsMaxSpread)
            ? rewardsMaxSpread
            : null,
        rewardsMinSize:
          rewardsMinSize != null && Number.isFinite(rewardsMinSize)
            ? rewardsMinSize
            : null,
        rewardsCompetition:
          rewardsCompetition != null && Number.isFinite(rewardsCompetition)
            ? rewardsCompetition
            : null,
        rewardsSpread:
          rewardsSpread != null && Number.isFinite(rewardsSpread)
            ? rewardsSpread
            : null,
        streamUrl,
      },
    },
  };
}

function buildOpinionMarket(
  eventKey: string,
  row: SingleOpinionMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = row as Record<string, unknown>;
  const marketId =
    asString(rowRecord.id) ??
    asString(rowRecord.slug) ??
    asString(rowRecord.conditionid) ??
    `opinion-${index}`;
  const rawQuestion = asString(row.question);
  const rowTitle = asString(row.title) ?? asString(rowRecord.title);
  const normalizedDisplayTitle =
    asString(row.display_title) ?? asString(rowRecord.displayTitle);
  const eventTitle =
    asString(row.event_title) ?? asString(rowRecord.eventTitle);
  const question =
    rowTitle ??
    normalizedDisplayTitle ??
    eventTitle ??
    rawQuestion ??
    `Market ${index + 1}`;
  const displayTitle = normalizedDisplayTitle ?? rowTitle ?? question;
  const shortLabel =
    (rawQuestion && normalizeKeyPart(rawQuestion) !== normalizeKeyPart(question)
      ? informativeShortLabel(rawQuestion)
      : null) ??
    deriveThresholdShortLabel({
      title: rowTitle ?? normalizedDisplayTitle,
      question,
    });
  const streamUrl = pickStreamUrl(rowRecord, [
    "opinion_stream_url",
    "opinionStreamUrl",
    "opinion_raw_stream_url",
    "opinion_raw_streamUrl",
  ]);
  const description =
    asString(row.description) ??
    asString(row.description_text) ??
    asString(row.event_description) ??
    asString(rowRecord.descriptionText) ??
    asString(rowRecord.eventDescription);
  const resolutionRules =
    asString(row.resolutionRules) ??
    asString(row.resolution_rules) ??
    asString(row.rules_primary) ??
    asString(row.rules_secondary) ??
    asString(row.rules) ??
    description;
  const conditionId =
    asString(row.conditionid) ?? asString(rowRecord.conditionId);
  const opinionTokenIds =
    row.clobtokenids_json ??
    rowRecord.clobTokenIds ??
    rowRecord.token_ids ??
    rowRecord.tokenIds ??
    (rowRecord.yes_token_id || rowRecord.no_token_id
      ? [rowRecord.yes_token_id ?? null, rowRecord.no_token_id ?? null]
      : null) ??
    (rowRecord.yestokenid || rowRecord.notokenid
      ? [rowRecord.yestokenid ?? null, rowRecord.notokenid ?? null]
      : null) ??
    (rowRecord.yesTokenId || rowRecord.noTokenId
      ? [rowRecord.yesTokenId ?? null, rowRecord.noTokenId ?? null]
      : null);
  const outcomes = parseOutcomeSeeds({
    outcomesRaw: rowRecord.outcomes_json ?? rowRecord.outcomes,
    pricesRaw:
      row.outcomeprices_json ??
      rowRecord.outcomePrices_json ??
      rowRecord.outcomePrices,
    tokenIdsRaw: opinionTokenIds,
    fallbackBinaryWhenMissing: true,
  });
  applyBinaryComplementSeeds(outcomes, () =>
    deriveBinarySeedFromRecord({
      record: rowRecord,
      lastKeys: [
        "last_trade_price",
        "lastTradePrice",
        "last_price",
        "lastPrice",
      ],
      bidKeys: ["best_bid", "bestBid", "bid", "yes_bid"],
      askKeys: ["best_ask", "bestAsk", "ask", "yes_ask"],
    }),
  );

  const storedChanges: ProviderChangeModel = {
    ...EMPTY_CHANGES,
    change1h: firstStoredChange(
      rowRecord.price_change_1h,
      rowRecord.change_1h,
      rowRecord.change1h_pct,
    ),
    change24h: firstStoredChange(
      rowRecord.price_change_24h,
      rowRecord.change_24h,
      rowRecord.change24h_pct,
    ),
    change7d: firstStoredChange(
      rowRecord.price_change_7d,
      rowRecord.change_7d,
      rowRecord.change7d_pct,
    ),
    change30d: firstStoredChange(
      rowRecord.price_change_30d,
      rowRecord.change_30d,
      rowRecord.change30d_pct,
    ),
  };

  const options: TradeOptionModel[] = outcomes.map((outcome) => {
    const side = sideForNonBinary(outcome.label);
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketId,
      outcome,
    });

    return {
      ...optionBase,
      providerIds: {
        opinion: createProviderIds({
          provider: "opinion",
          marketStableKey: marketId,
          outcome,
          side,
          marketId,
          tokenId: outcome.tokenId,
          conditionId,
        }),
      },
      providerQuotes: {
        opinion: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
        },
      },
      changes: {
        opinion: { ...storedChanges },
      },
    };
  });

  // Child-level lifetime volume only — don't fall back to event aggregates
  // which would make all children show the same inflated number.
  const volumeUsd =
    toNum(row.volumenum) ??
    toNum(rowRecord.volumeNum) ??
    toNum(rowRecord.volume) ??
    null;
  // Child-level 24h volume only — event aggregates (event_volume24hr,
  // agg_sum_volume24hr) represent the whole event, not individual children.
  const childVolume24h =
    toNum(row.volume24hr) ?? toNum(rowRecord.volume24h) ?? null;
  const volume24hUsd = childVolume24h ?? 0;
  const volume24hMissing = childVolume24h == null;
  const liquidityUsd =
    toNum(row.liquiditynum) ??
    toNum(rowRecord.liquidityNum) ??
    toNum(row.liquidity) ??
    toNum(rowRecord.totalLiquidityUsd) ??
    toNum(rowRecord.agg_sum_liquidity) ??
    0;
  const openInterestUsd =
    toNum(rowRecord.open_interest) ??
    toNum(rowRecord.openInterest) ??
    toNum(rowRecord.open_interest_usd) ??
    toNum(rowRecord.openInterestUsd) ??
    null;

  return {
    marketKey: buildMarketKey(eventKey, `opinion:${marketId}`),
    question,
    displayTitle,
    shortLabel,
    groupKey: eventKey,
    providers: ["opinion"],
    options,
    stats: {
      volumeUsd,
      volume24hUsd,
      liquidityUsd,
      openInterestUsd,
    },
    providerAvailability: {
      opinion: availabilityFromOpenStatus(
        inferOpinionOpen(rowRecord),
        "Opinion market is closed.",
      ),
    },
    providerMetadata: {
      opinion: {
        description,
        resolutionRules,
        streamUrl,
        volume24hMissing,
      },
    },
  };
}

/** Extract "Team A vs Team B" from event titles like "Counter-Strike: ex-RUBY vs FORZE Reload | BO3" */
function extractTeamsFromEventTitle(
  eventTitle: string | null | undefined,
): string | null {
  const raw = asString(eventTitle);
  if (!raw) return null;
  // Match "X vs Y" anywhere in the title, stop at pipe/parenthesis/dash separators
  const m = raw.match(
    /(?:^|:\s*)(.+?)\s+(?:vs\.?|v)\s+(.+?)(?:\s*[|(–—]\s|\s*\(|\s*$)/i,
  );
  if (!m) return null;
  const a = m[1]?.trim();
  const b = m[2]?.trim();
  if (a && b) return `${a} vs ${b}`;
  return null;
}

/** True for generic sports/esports market titles that lack entity-specific info */
function isGenericWinnerTitle(title: string): boolean {
  return /^(?:match|map\s*\d*|game\s*\d*|set\s*\d*|round\s*\d*)\s+winner$/i.test(
    title.trim(),
  );
}

/** Generic outcome labels that don't represent team/entity names */
const GENERIC_OUTCOME = /^(yes|no|over|under)$/i;

/**
 * Enrich sport/esports labels so the YES team is visible next to the price.
 * Handles two patterns:
 *  1. "Match Winner" / "Game 1 Winner" → "Match: TeamA"
 *  2. Any label where outcomes are team names but the label omits them,
 *     e.g. "First Blood in Game 1?" → "First Blood Game 1: JD Gaming"
 */
function enrichGenericSportLabels(markets: TradeMarketModel[]): void {
  for (const m of markets) {
    const label = m.shortLabel ?? m.question;
    // Get meaningful team/entity names from the market's options
    const names = m.options
      .map((o) => o.label)
      .filter((l) => l && !GENERIC_OUTCOME.test(l));
    if (names.length < 2) continue;

    const yesTeam = names[0];
    if (!yesTeam) continue;

    // Pattern 1: "Match Winner", "Game 1 Winner", etc.
    if (isGenericWinnerTitle(label)) {
      const prefix = label.trim().replace(/\s+Winner$/i, "");
      (m as { shortLabel: string | null }).shortLabel = `${prefix}: ${yesTeam}`;
      continue;
    }

    // Pattern 2: label doesn't contain any team name → append YES team
    // e.g. "First Blood in Game 1?" → "First Blood Game 1: JD Gaming"
    const labelLower = label.toLowerCase();
    const alreadyHasTeam = names.some((n) =>
      labelLower.includes(n.toLowerCase()),
    );
    if (alreadyHasTeam) continue;

    // Clean up trailing question mark and tidy the label
    const cleaned = label
      .trim()
      .replace(/\?+$/, "")
      .replace(/\s+/g, " ")
      .trim();
    (m as { shortLabel: string | null }).shortLabel = `${cleaned}: ${yesTeam}`;
  }
}

function buildKalshiMarket(
  eventKey: string,
  row: SingleKalshiMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = row as Record<string, unknown>;
  const eventRecord = (rowRecord.event ?? {}) as Record<string, unknown>;

  const ticker =
    asString(row.ticker ?? eventRecord.ticker) ?? `kalshi-${index}`;
  const subTitle =
    asString(row.display_short_label ?? eventRecord.display_short_label) ??
    asString(row.yes_sub_title ?? eventRecord.yes_sub_title);
  const title = asString(row.title ?? eventRecord.title);
  const normalizedDisplayTitle = asString(
    row.display_title ?? eventRecord.display_title,
  );
  // Keep full title as question (for page title display).
  // Use yes_sub_title as shortLabel for outcome labels (e.g., "New Orleans", "$71,250 or above").
  const question = title ?? normalizedDisplayTitle ?? `Market ${index + 1}`;
  const displayTitle =
    normalizedDisplayTitle ??
    title ??
    asString(row.event_title ?? eventRecord.event_title) ??
    question;
  const useSubTitle = Boolean(informativeShortLabel(subTitle));
  // For generic esports/sports titles ("Match Winner"), extract team names from event title
  const shortLabel = useSubTitle
    ? subTitle
    : title && isGenericWinnerTitle(title)
      ? extractTeamsFromEventTitle(row.event_title)
      : null;
  const groupTitle = deriveEventTitleGroupTitle({
    eventTitle: row.event_title,
    shortLabel,
    displayTitle,
  });
  const resolutionRules =
    asString(row.rules_primary) ??
    asString(row.rules_secondary) ??
    asString(row.rules) ??
    null;
  const streamUrl = pickStreamUrl(row as Record<string, unknown>, [
    "kalshi_stream_url",
    "kalshiStreamUrl",
    "kalshi_raw_stream_url",
    "kalshi_raw_streamUrl",
  ]);
  const yesMint = asString(row.yes_mint);
  const noMint = asString(row.no_mint);
  const settlementMint = asString(row.settlement_mint);
  const dflowYesBid = toCents((row as Record<string, unknown>).dflow_yes_bid);
  const dflowYesAsk = toCents((row as Record<string, unknown>).dflow_yes_ask);
  const dflowNoBid = toCents((row as Record<string, unknown>).dflow_no_bid);
  const dflowNoAsk = toCents((row as Record<string, unknown>).dflow_no_ask);
  const dflowLast = toCents((row as Record<string, unknown>).dflow_last_price);
  const kalshiYesAsk = toCents(row.yes_ask_dollars);
  const kalshiNoAsk = toCents(row.no_ask_dollars);
  const kalshiYesBid = toCents(row.yes_bid_dollars);
  const kalshiNoBid = toCents(row.no_bid_dollars);
  const fractionalTradingEnabledRaw = (row as Record<string, unknown>)
    .fractional_trading_enabled;
  const fractionalTradingEnabled =
    typeof fractionalTradingEnabledRaw === "boolean" ||
    typeof fractionalTradingEnabledRaw === "string"
      ? fractionalTradingEnabledRaw
      : null;

  // Prefer Kalshi-native bid/ask (matches Kalshi order book / market API). DFlow
  // is still used for mints and fills gaps when native fields are missing.
  const yesOutcome: OutcomeSeed = {
    label: asString(row.yes_sub_title) ?? "Yes",
    order: 0,
    tokenId: yesMint,
    priceCents: kalshiYesAsk ?? dflowYesAsk ?? toCents(row.last_price_dollars),
  };
  const noOutcome: OutcomeSeed = {
    label: asString(row.no_sub_title) ?? "No",
    order: 1,
    tokenId: noMint,
    priceCents: kalshiNoAsk ?? dflowNoAsk,
  };
  const yesLast =
    dflowLast ?? toCents(row.last_price_dollars ?? row.yes_ask_dollars);
  const noLast =
    dflowLast != null
      ? Math.max(0, Math.min(100, 100 - dflowLast))
      : yesLast != null
        ? Math.max(0, Math.min(100, 100 - yesLast))
        : null;

  const yesOptionBase = buildOptionBase({
    eventKey,
    marketStableKey: ticker,
    outcome: yesOutcome,
  });
  const noOptionBase = buildOptionBase({
    eventKey,
    marketStableKey: ticker,
    outcome: noOutcome,
  });

  const options: TradeOptionModel[] = [
    {
      ...yesOptionBase,
      providerIds: {
        kalshi: createProviderIds({
          provider: "kalshi",
          marketStableKey: ticker,
          outcome: yesOutcome,
          side: "YES",
          marketId: ticker,
          ticker,
          tokenId: yesMint,
          settlementMint,
        }),
      },
      providerQuotes: {
        kalshi: {
          ...EMPTY_QUOTE,
          bidCents: kalshiYesBid ?? dflowYesBid,
          askCents: kalshiYesAsk ?? dflowYesAsk,
          lastCents: yesLast,
        },
      },
      changes: {
        kalshi: { ...EMPTY_CHANGES },
      },
    },
    {
      ...noOptionBase,
      providerIds: {
        kalshi: createProviderIds({
          provider: "kalshi",
          marketStableKey: ticker,
          outcome: noOutcome,
          side: "NO",
          marketId: ticker,
          ticker,
          tokenId: noMint,
          settlementMint,
        }),
      },
      providerQuotes: {
        kalshi: {
          ...EMPTY_QUOTE,
          bidCents: kalshiNoBid ?? dflowNoBid,
          askCents: kalshiNoAsk ?? dflowNoAsk,
          lastCents: noLast,
        },
      },
      changes: {
        kalshi: { ...EMPTY_CHANGES },
      },
    },
  ];

  return {
    marketKey: buildMarketKey(eventKey, `kalshi:${ticker}`),
    question,
    displayTitle,
    shortLabel,
    groupTitle,
    groupKey: eventKey,
    providers: ["kalshi"],
    options,
    stats: {
      volumeUsd: toNum(row.volume_fp ?? eventRecord.volume_fp) ?? null,
      volume24hUsd:
        toNum(
          rowRecord.dflow_volume_24h ??
            row.volume_24h_fp ??
            row.volume_fp ??
            eventRecord.volume_24h_fp ??
            eventRecord.volume_fp,
        ) ?? 0,
      liquidityUsd:
        toNum(
          rowRecord.dflow_liquidity ??
            row.liquidity_dollars ??
            row.notional_value_dollars ??
            eventRecord.liquidity_dollars ??
            eventRecord.notional_value_dollars,
        ) ?? 0,
      openInterestUsd:
        toNum(row.open_interest_fp ?? eventRecord.open_interest_fp) ?? null,
    },
    providerAvailability: {
      kalshi: availabilityFromOpenStatus(
        inferKalshiOpen(row as Record<string, unknown>),
        "Kalshi market is closed.",
      ),
    },
    providerMetadata: {
      kalshi: {
        // Kalshi structured markets carry a per-outcome image (e.g. country
        // flags for World Cup); fall back to the event/series image only when
        // absent so each row no longer shares the parent icon.
        imageUrl:
          asString(row.market_image_url) ??
          asString(row.image_url) ??
          asString(rowRecord.image),
        resolutionRules,
        streamUrl,
        yesMint,
        noMint,
        settlementMint,
        fractionalTradingEnabled,
        priceLevelStructure:
          (row as Record<string, unknown>).price_level_structure ?? null,
        priceRanges: (row as Record<string, unknown>).price_ranges ?? null,
        marketAddress: asString(
          (row as Record<string, unknown>).dflow_market_address,
        ),
      },
    },
  };
}

export function adaptSinglePolymarketEvent(
  eventKey: string,
  payload: SinglePolymarketEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const first = payload.markets?.[0];
  const eventRecord = event as Record<string, unknown> | null;
  const firstRecord = first as Record<string, unknown> | undefined;
  const firstEventRecord = (firstRecord?.event ?? {}) as Record<
    string,
    unknown
  >;
  const canonicalEventKey =
    asString(event?.event_slug) ??
    asString(eventRecord?.slug) ??
    asString(first?.event_slug) ??
    asString(first?.slug) ??
    asString(firstRecord?.eventSlug) ??
    eventKey;
  const rawMarkets = Array.isArray(payload.markets) ? payload.markets : [];
  const markets = rawMarkets
    .map((row, index) => buildPolymarketMarket(canonicalEventKey, row, index))
    .filter((market): market is TradeMarketModel => Boolean(market));

  const title =
    asString(event?.event_title) ??
    asString(eventRecord?.title) ??
    asString(first?.event_title) ??
    asString(firstRecord?.eventTitle) ??
    canonicalEventKey;

  // Replace generic sport labels (Match Winner → "Match: TeamA vs TeamB")
  enrichGenericSportLabels(markets);

  return {
    eventKey: canonicalEventKey,
    mode: "single",
    title,
    category: asString(event?.category) ?? asString(first?.category),
    closesAtISO:
      asString(event?.enddate) ??
      asString(eventRecord?.endDate) ??
      asString(first?.enddate) ??
      asString(firstRecord?.endDate) ??
      asString(firstEventRecord?.enddate) ??
      asString(firstEventRecord?.endDate) ??
      asString(firstEventRecord?.resolution_time) ??
      asString(first?.resolution_time),
    imageUrl:
      asString(firstEventRecord?.image_url) ??
      asString(firstEventRecord?.event_image_url) ??
      asString(event?.image_url) ??
      asString(event?.event_image_url) ??
      asString(eventRecord?.image) ??
      asString(eventRecord?.event_image_url) ??
      asString(first?.image_url) ??
      asString(first?.event_image_url) ??
      asString(firstRecord?.image) ??
      asString(firstRecord?.event_image_url),
    providers: ["polymarket"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

export function adaptSingleKalshiEvent(
  eventKey: string,
  payload: SingleKalshiEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const markets = (Array.isArray(payload.markets) ? payload.markets : []).map(
    (row, index) => buildKalshiMarket(eventKey, row, index),
  );
  const first = payload.markets?.[0];
  const firstRecord = first as Record<string, unknown> | undefined;
  const firstEventRecord = (firstRecord?.event ?? {}) as Record<
    string,
    unknown
  >;
  const title =
    asString(event?.event_title) ?? asString(first?.event_title) ?? eventKey;

  // Replace generic sport labels (Match Winner → "Match: TeamA vs TeamB")
  enrichGenericSportLabels(markets);

  return {
    eventKey,
    mode: "single",
    title,
    category:
      asString(event?.event_category) ?? asString(first?.event_category),
    closesAtISO:
      asString(event?.close_time) ??
      asString(event?.expected_expiration_time) ??
      asString(first?.close_time) ??
      asString(first?.expected_expiration_time),
    imageUrl:
      asString(first?.image_url) ??
      asString(firstRecord?.image_url) ??
      asString(firstEventRecord?.image_url) ??
      asString(event?.image_url) ??
      asString(event?.event_image_url) ??
      asString(event?.event_featured_image_url) ??
      asString(event?.market_image_url) ??
      asString(first?.event_image_url) ??
      asString(first?.event_featured_image_url) ??
      asString(first?.market_image_url),
    providers: ["kalshi"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

export function adaptSingleOpinionEvent(
  eventKey: string,
  payload: SingleOpinionEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const markets = (Array.isArray(payload.markets) ? payload.markets : []).map(
    (row, index) => buildOpinionMarket(eventKey, row, index),
  );
  const first = payload.markets?.[0];
  const firstRecord = (first ?? null) as Record<string, unknown> | null;
  const firstEventRecord = (firstRecord?.event ?? {}) as Record<
    string,
    unknown
  >;
  const firstMarket = markets[0] ?? null;
  const eventTitle =
    asString(event?.event_title) ??
    asString(firstRecord?.event_title) ??
    asString(firstEventRecord?.event_title);
  const preferredMarketTitle =
    firstMarket?.question ??
    asString(firstRecord?.title) ??
    asString(firstRecord?.display_title) ??
    asString(first?.question) ??
    asString(first?.event_title) ??
    null;
  const title =
    eventTitle &&
    firstMarket?.shortLabel &&
    normalizeKeyPart(eventTitle) === normalizeKeyPart(firstMarket.shortLabel)
      ? (preferredMarketTitle ?? eventTitle ?? eventKey)
      : (eventTitle ?? preferredMarketTitle ?? eventKey);

  return {
    eventKey,
    mode: "single",
    title,
    category: asString(event?.category) ?? asString(first?.category),
    // enddate may be empty/"0" — fall back to rep_close_time
    closesAtISO:
      asString(event?.enddate) ??
      asString(first?.enddate) ??
      asString(event?.rep_close_time),
    imageUrl:
      asString(first?.image_url) ??
      asString(firstEventRecord?.image_url) ??
      asString(event?.image_url),
    providers: ["opinion"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

function buildLimitlessMarket(
  eventKey: string,
  row: SingleLimitlessMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = row as Record<string, unknown>;
  const marketId =
    asString(row.market_key) ??
    asString(row.slug) ??
    asString(row.market_id) ??
    asString(row.marketId) ??
    asString(row.id) ??
    `limitless-${index}`;
  const question =
    buildHydromancerDisplayTitle(rowRecord) ??
    asString(row.question) ??
    asString(row.title) ??
    asString(row.event_title) ??
    `Market ${index + 1}`;
  const displayTitle = question;
  const description = asString(row.description) ?? null;
  const resolutionRules =
    asString(row.rules_primary) ??
    asString(row.rules_secondary) ??
    asString(row.rules) ??
    null;
  const streamUrl = pickStreamUrl(rowRecord, [
    "limitless_stream_url",
    "limitlessStreamUrl",
    "stream_url",
    "streamUrl",
  ]);
  const eventId = asString(row.event_id);
  const eventSlug = asString(row.event_slug);
  const shortLabel = deriveThresholdShortLabel({
    title: asString(row.title),
    question,
  });
  const tokenPair = limitlessTokenPair(rowRecord);

  const outcomes = parseOutcomeSeeds({
    outcomesRaw: row.outcomes_json ?? row.outcomes,
    pricesRaw:
      row.outcome_prices_json ??
      row.outcomeprices_json ??
      row.outcomePrices_json ??
      row.outcomePrices ??
      row.prices,
    tokenIdsRaw: [tokenPair.yes, tokenPair.no],
    fallbackBinaryWhenMissing: true,
  });
  applyBinaryComplementSeeds(outcomes, () =>
    deriveBinarySeedFromRecord({
      record: rowRecord,
      lastKeys: ["last_price", "lastTradePrice", "rep_price", "yes_price"],
      bidKeys: ["best_bid", "bid", "yes_bid"],
      askKeys: ["best_ask", "ask", "yes_ask"],
    }),
  );

  const options: TradeOptionModel[] = outcomes.map((outcome) => {
    // Use order-based fallback so "Option 1"/"Option 2" labels still map correctly
    const side = sideForOutcome(outcome.label, outcome.order);
    const tokenId = side === "NO" ? tokenPair.no : tokenPair.yes;
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketId,
      outcome,
    });

    return {
      ...optionBase,
      providerIds: {
        limitless: createProviderIds({
          provider: "limitless",
          marketStableKey: marketId,
          outcome,
          side,
          marketId,
          tokenId,
        }),
      },
      providerQuotes: {
        limitless: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
        },
      },
      changes: {
        limitless: { ...EMPTY_CHANGES },
      },
    };
  });

  return {
    marketKey: buildMarketKey(eventKey, `limitless:${marketId}`),
    question,
    displayTitle,
    shortLabel,
    groupKey: eventKey,
    providers: ["limitless"],
    options,
    stats: {
      volumeUsd:
        toNum(
          row.volume_total ?? row.volumeNum ?? row.volumenum ?? row.volume,
        ) ?? null,
      volume24hUsd: toNum(row.volume24hr ?? row.volume24h) ?? 0,
      liquidityUsd:
        toNum(row.liquiditynum ?? row.liquidityNum ?? row.liquidity) ?? 0,
      openInterestUsd: toNum(row.open_interest ?? row.openInterest) ?? null,
    },
    providerAvailability: {
      limitless: availabilityFromOpenStatus(
        inferLimitlessOpen(rowRecord),
        "Limitless market is closed.",
      ),
    },
    providerMetadata: {
      limitless: {
        description,
        resolutionRules,
        eventId,
        eventSlug,
        imageUrl:
          asString(row.image_url) ??
          asString(row.event_image_url) ??
          asString(row.market_image_url),
        streamUrl,
      },
    },
  };
}

export function adaptSingleLimitlessEvent(
  eventKey: string,
  payload: SingleLimitlessEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const markets = (Array.isArray(payload.markets) ? payload.markets : []).map(
    (row, index) => buildLimitlessMarket(eventKey, row, index),
  );
  const first = payload.markets?.[0];
  const title =
    buildHydromancerDisplayTitle({
      ...((first ?? {}) as Record<string, unknown>),
      ...((event ?? {}) as Record<string, unknown>),
    }) ??
    asString(event?.event_title) ??
    asString(event?.title) ??
    asString(first?.event_title) ??
    asString(first?.question) ??
    asString(first?.title) ??
    eventKey;

  return {
    eventKey,
    mode: "single",
    title,
    category:
      asString(event?.category) ??
      asString(event?.event_category) ??
      asString(first?.category) ??
      asString(first?.event_category),
    closesAtISO:
      asString(event?.end_time) ??
      asString(event?.closes_at) ??
      asString(event?.closesAt) ??
      asString(event?.enddate) ??
      asString(event?.endDate) ??
      asString(first?.end_time) ??
      asString(first?.closes_at) ??
      asString(first?.closesAt) ??
      asString(first?.enddate) ??
      asString(first?.endDate),
    imageUrl:
      asString(event?.image_url) ??
      asString(event?.event_image_url) ??
      asString(event?.market_image_url) ??
      asString(first?.image_url) ??
      asString(first?.event_image_url) ??
      asString(first?.market_image_url),
    providers: ["limitless"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

function canonicalSxBetMarketId(
  row: SingleSxbetMarketDto,
  rawMarketId: string,
): string {
  const withoutProvider = rawMarketId.replace(/^sxbet:/i, "");
  if (/:outcome(?:One|Two)$/i.test(withoutProvider)) return withoutProvider;

  const outcomeSide = asString(
    (row as Record<string, unknown>).sx_outcome_side,
  );
  // New SX side rows can carry the bare market hash in market_key and the
  // tradable side in sx_outcome_side. Cash-out and execution need both.
  if (
    (outcomeSide === "outcomeOne" || outcomeSide === "outcomeTwo") &&
    /^0x[0-9a-fA-F]{64}$/.test(withoutProvider)
  ) {
    return `${withoutProvider}:${outcomeSide}`;
  }

  return withoutProvider;
}

// SX Bet side rows are binary Yes/No books keyed by `<hash>:outcomeOne|Two`.
// The live venue fill uses the bare hash, but the UI must keep the suffix so
// cash-out can resolve which real SX outcome the selected Yes/No book backs.
function buildSxbetMarket(
  eventKey: string,
  row: SingleSxbetMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = row as Record<string, unknown>;
  const rawMarketId =
    asString(row.market_key) ??
    asString(row.market_id) ??
    asString(row.marketId) ??
    asString(row.id) ??
    `sxbet-${index}`;
  const marketId = canonicalSxBetMarketId(row, rawMarketId);
  const question =
    asString(row.title) ??
    asString(row.market_title) ??
    asString(row.question) ??
    asString(row.event_title) ??
    `Market ${index + 1}`;
  const description = asString(row.description) ?? null;
  // Pipeline-emitted side label ("Mexico to win", "Draw", "Over 2.5"). When
  // present, label resolvers use it instead of regex-compacting the question.
  const shortLabel = asString(row.display_outcome_label) ?? null;

  // SX Bet rows carry no outcomes array — seed a binary Yes/No book, then fill
  // both sides from the row's yes/no price (NO is the complement when absent).
  const outcomes = parseOutcomeSeeds({
    outcomesRaw: undefined,
    pricesRaw: undefined,
    tokenIdsRaw: undefined,
    fallbackBinaryWhenMissing: true,
  });
  applyBinaryComplementSeeds(outcomes, () =>
    deriveBinarySeedFromRecord({
      record: rowRecord,
      lastKeys: ["yes_price", "rep_price", "last_price"],
      bidKeys: ["yes_bid", "best_bid", "bid"],
      askKeys: ["yes_ask", "best_ask", "ask"],
    }),
  );

  const options: TradeOptionModel[] = outcomes.map((outcome) => {
    const side = sideForOutcome(outcome.label, outcome.order);
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketId,
      outcome,
    });

    return {
      ...optionBase,
      providerIds: {
        sxbet: createProviderIds({
          provider: "sxbet",
          marketStableKey: marketId,
          outcome,
          side,
          marketId,
        }),
      },
      providerQuotes: {
        sxbet: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
        },
      },
      changes: {
        sxbet: { ...EMPTY_CHANGES },
      },
    };
  });

  return {
    marketKey: buildMarketKey(eventKey, `sxbet:${marketId}`),
    question,
    displayTitle: question,
    shortLabel,
    groupKey: eventKey,
    providers: ["sxbet"],
    options,
    stats: {
      volumeUsd: toNum(row.volume_total ?? row.volumenum ?? row.volume) ?? null,
      volume24hUsd: toNum(row.volume24hr ?? row.volume24h) ?? 0,
      liquidityUsd: toNum(row.liquiditynum ?? row.liquidity) ?? 0,
      openInterestUsd: toNum(row.open_interest) ?? null,
    },
    providerAvailability: {
      // inferLimitlessOpen is field-based (closed/active/status/close_time) and
      // generic — SX Bet rows expose the same flags, so reuse it here.
      sxbet: availabilityFromOpenStatus(
        inferLimitlessOpen(rowRecord),
        "SX Bet market is closed.",
      ),
    },
    providerMetadata: {
      sxbet: {
        description,
        resolutionRules: description,
        eventId: asString(row.event_id),
        eventSlug: null,
        imageUrl: asString(row.image_url) ?? asString(row.event_image_url),
      },
    },
  };
}

function isSxbetOutcomeSideRow(row: SingleSxbetMarketDto): boolean {
  const record = row as Record<string, unknown>;
  const side = asString(record.sx_outcome_side);
  if (side === "outcomeOne" || side === "outcomeTwo") return true;

  const marketId =
    asString(row.market_key) ??
    asString(row.market_id) ??
    asString(row.marketId) ??
    asString(row.id);
  // SX Bet side rows are the tradable Yes/No docs. Older parent rows use only
  // the bare market hash and can otherwise appear as a duplicate expired row.
  return /:outcome(?:One|Two)$/i.test(marketId ?? "");
}

export function adaptSingleSxbetEvent(
  eventKey: string,
  payload: SingleSxbetEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const sourceRows = Array.isArray(payload.markets) ? payload.markets : [];
  const hasSideRows = sourceRows.some(isSxbetOutcomeSideRow);
  const rows = hasSideRows
    ? sourceRows.filter(isSxbetOutcomeSideRow)
    : sourceRows;
  const markets = rows.map((row, index) =>
    buildSxbetMarket(eventKey, row, index),
  );
  const first = rows[0] ?? payload.markets?.[0];
  const title =
    asString(event?.event_title) ??
    asString(event?.title) ??
    asString(first?.event_title) ??
    asString(first?.title) ??
    asString(first?.question) ??
    eventKey;

  return {
    eventKey,
    mode: "single",
    title,
    category:
      asString(event?.category) ??
      asString(event?.event_category) ??
      asString(first?.category) ??
      asString(first?.event_category),
    closesAtISO:
      asString(event?.close_time) ??
      asString(event?.enddate) ??
      asString(first?.close_time) ??
      asString(first?.rep_close_time) ??
      asString(first?.closesAtISO) ??
      asString(first?.closesAt) ??
      asString(first?.enddate) ??
      asString(first?.end_date),
    imageUrl:
      asString(event?.image_url) ??
      asString(event?.event_image_url) ??
      asString(first?.image_url) ??
      asString(first?.event_image_url),
    providers: ["sxbet"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

function parseHydromancerDescription(desc: string | null | undefined): {
  class?: string;
  threshold?: number;
  thresholdLow?: number;
  thresholdHigh?: number;
  bucketLabel?: string;
  targetPrice?: number;
  period?: string;
} {
  const out: {
    class?: string;
    threshold?: number;
    thresholdLow?: number;
    thresholdHigh?: number;
    bucketLabel?: string;
    targetPrice?: number;
    period?: string;
  } = {};
  for (const part of String(desc ?? "").split("|")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key || !value) continue;
    if (key === "class") out.class = value;
    else if (key === "bucketLabel") out.bucketLabel = value;
    else if (key === "period") out.period = value;
    else if (key === "threshold") {
      // "between" buckets carry a range like "79303-82540"; single-bound
      // buckets ("below"/"above") carry one number.
      const rangeMatch = value.match(/^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/);
      if (rangeMatch?.[1] && rangeMatch[2]) {
        const low = Number(rangeMatch[1]);
        const high = Number(rangeMatch[2]);
        if (Number.isFinite(low)) out.thresholdLow = low;
        if (Number.isFinite(high)) out.thresholdHigh = high;
        if (Number.isFinite(low)) out.threshold = low;
      } else {
        const n = Number(value);
        if (Number.isFinite(n)) out.threshold = n;
      }
    } else if (key === "priceThresholds") {
      // Newer HIP-4 priceBucket markets carry the band as
      // "priceThresholds:LOW,HIGH" alongside bracket-math in
      // hydromancer_target_price. Fill thresholdLow/High when absent so the
      // crypto chart can render target lines.
      const [lowRaw, highRaw] = value.split(",");
      const low = Number(lowRaw);
      const high = Number(highRaw);
      if (Number.isFinite(low)) out.thresholdLow = low;
      if (Number.isFinite(high)) out.thresholdHigh = high;
      if (out.threshold == null && Number.isFinite(low)) out.threshold = low;
    } else if (key === "targetPrice") {
      const n = Number(value);
      if (Number.isFinite(n)) out.targetPrice = n;
    }
  }
  return out;
}

// Hyperliquid HIP-4 priceBucket markets express their bound as math notation
// in `hydromancer_target_price` (e.g. "<75339", "[75339,78414)", ">=78414").
// `toNum` can't parse these, so derive the dominant number for priceToBeat —
// lower bound for "between"/"above", and the threshold for "below".
function parseHydromancerTargetPriceNumbers(value: string | null | undefined): {
  lower: number | null;
  upper: number | null;
} {
  const raw = String(value ?? "").trim();
  if (!raw) return { lower: null, upper: null };
  const below = raw.match(/^<\s*([-+]?\d[\d.]*)/);
  if (below) {
    const n = Number(below[1]);
    return { lower: Number.isFinite(n) ? n : null, upper: null };
  }
  const above = raw.match(/^>=?\s*([-+]?\d[\d.]*)/);
  if (above) {
    const n = Number(above[1]);
    return { lower: Number.isFinite(n) ? n : null, upper: null };
  }
  const between = raw.match(/^[[(]\s*([-+]?\d[\d.]*)\s*,\s*([-+]?\d[\d.]*)/);
  if (between) {
    const low = Number(between[1]);
    const high = Number(between[2]);
    return {
      lower: Number.isFinite(low) ? low : null,
      upper: Number.isFinite(high) ? high : null,
    };
  }
  return { lower: null, upper: null };
}

const HYDROMANCER_CRYPTO_UNDERLYINGS = new Set(["BTC", "ETH", "SOL", "HYPE"]);

function hydromancerUnderlying(row: Record<string, unknown>): string | null {
  const value = asString(row.hydromancer_underlying);
  return value ? value.trim().toUpperCase() : null;
}

function isHydromancerCryptoRow(row: Record<string, unknown>): boolean {
  const underlying = hydromancerUnderlying(row);
  return !!underlying && HYDROMANCER_CRYPTO_UNDERLYINGS.has(underlying);
}

function hydromancerNamedOutcomeLabel(
  row: Record<string, unknown>,
): string | null {
  const label =
    asString(row.display_outcome_label) ??
    asString(row.displayOutcomeLabel) ??
    asString(row.outcomeTitle) ??
    asString(row.outcome);
  if (!label) return null;
  if (canonicalSide(label)) return null;
  return label;
}

function hydromancerRowId(row: Record<string, unknown>): string | null {
  return (
    asString(row.market_key) ??
    asString(row.market_id) ??
    asString(row.id) ??
    null
  );
}

function hydromancerNamedRowOrder(
  row: Record<string, unknown>,
  fallbackIndex: number,
): number {
  const id = hydromancerRowId(row)?.toLowerCase() ?? "";
  if (id.endsWith("-yes")) return 0;
  if (id.endsWith("-no")) return 1;
  return fallbackIndex;
}

function isHydromancerTwoOutcomeAssetPair(
  first: Record<string, unknown>,
  second: Record<string, unknown>,
): boolean {
  const firstYes = asString(first.hydromancer_yes_asset_id);
  const firstNo = asString(first.hydromancer_no_asset_id);
  const secondYes = asString(second.hydromancer_yes_asset_id);
  const secondNo = asString(second.hydromancer_no_asset_id);
  if (!firstYes || !firstNo || !secondYes || !secondNo) return false;
  return firstYes === secondNo && firstNo === secondYes;
}

function hydromancerNamedMarketStableKey(
  eventKey: string,
  rows: Record<string, unknown>[],
): string {
  const first = rows[0] ?? {};
  return (
    asString(first.event_key) ??
    (asString(first.hydromancer_outcome_id)
      ? `hydromancer:${asString(first.hydromancer_outcome_id)}`
      : null) ??
    eventKey
  );
}

function buildHydromancerNamedOutcomeMarket(
  eventKey: string,
  rows: SingleHydromancerMarketDto[],
): TradeMarketModel | null {
  if (rows.length !== 2) return null;

  const rowRecords = rows.map((row) => row as Record<string, unknown>);
  if (rowRecords.some(isHydromancerCryptoRow)) return null;

  const ordered = [...rowRecords].sort(
    (a, b) =>
      hydromancerNamedRowOrder(a, rowRecords.indexOf(a)) -
      hydromancerNamedRowOrder(b, rowRecords.indexOf(b)),
  );
  if (!isHydromancerTwoOutcomeAssetPair(ordered[0], ordered[1])) return null;

  const labels = ordered.map(hydromancerNamedOutcomeLabel);
  if (!labels.every(Boolean)) return null;
  if (new Set(labels.map((label) => normalizeLabel(label))).size !== 2) {
    return null;
  }

  const first = ordered[0];
  const marketStableKey = hydromancerNamedMarketStableKey(eventKey, ordered);
  const question =
    asString(first.question) ??
    asString(first.title) ??
    asString(first.event_title) ??
    `Market ${asString(first.hydromancer_outcome_id) ?? "1"}`;

  const options: TradeOptionModel[] = ordered.map((row, index) => {
    const label = labels[index] as string;
    const side: TradeSelectionSide = index === 0 ? "YES" : "NO";
    const rowMarketId = hydromancerRowId(row) ?? marketStableKey;
    const outcome: OutcomeSeed = {
      label,
      order: index,
      tokenId: asString(row.hydromancer_yes_asset_id),
      priceCents: toCents(row.yes_price ?? row.last_price),
    };
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey,
      outcome,
    });

    return {
      ...optionBase,
      providerIds: {
        hydromancer: createProviderIds({
          provider: "hydromancer",
          marketStableKey: rowMarketId,
          outcome,
          side,
          marketId: rowMarketId,
          tokenId: outcome.tokenId,
        }),
      },
      providerQuotes: {
        hydromancer: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
          volume24hUsd: toNum(row.volume24hr),
          liquidityUsd: toNum(row.liquidity),
          priceSource:
            (asString(
              row.yes_price_source,
            ) as ProviderQuoteModel["priceSource"]) ?? null,
        },
      },
      changes: {
        hydromancer: { ...EMPTY_CHANGES },
      },
    };
  });

  const parsedDesc = parseHydromancerDescription(asString(first.description));
  const open = ordered.some(
    (row) => toBool(row.active) !== false && toBool(row.closed) !== true,
  );

  return {
    marketKey: buildMarketKey(eventKey, `hydromancer:${marketStableKey}`),
    question,
    displayTitle: question,
    // This market represents the full named-outcome event. Do not inherit the
    // first child row's label, or the Buy/Sell table shows only that outcome.
    shortLabel: null,
    groupKey: eventKey,
    providers: ["hydromancer"],
    options,
    stats: {
      volumeUsd:
        ordered.reduce((sum, row) => sum + (toNum(row.volume_total) ?? 0), 0) ||
        null,
      volume24hUsd: ordered.reduce(
        (sum, row) => sum + (toNum(row.volume24hr) ?? 0),
        0,
      ),
      liquidityUsd: ordered.reduce(
        (sum, row) => sum + (toNum(row.liquidity) ?? 0),
        0,
      ),
      probability01: toNum(first.yes_price) ?? null,
    },
    providerAvailability: {
      hydromancer: availabilityFromOpenStatus(
        open,
        "Hyperliquid market is closed.",
      ),
    },
    providerMetadata: {
      hydromancer: {
        description: asString(first.description) ?? null,
        eventId: asString(first.event_id) ?? null,
        marketType:
          asString(first.hydromancer_class) ?? parsedDesc.class ?? null,
        period: asString(first.hydromancer_period) ?? parsedDesc.period ?? null,
        outcomeId: asString(first.hydromancer_outcome_id) ?? null,
        bucketLabel: parsedDesc.bucketLabel ?? null,
        underlyingSymbols: hydromancerUnderlying(first)
          ? [hydromancerUnderlying(first) as string]
          : null,
        priceToBeat: null,
        priceToBeatHigh: null,
        settlementMint: asString(first.hydromancer_quote_token) ?? null,
      },
    },
  };
}

function buildHydromancerMarket(
  eventKey: string,
  row: SingleHydromancerMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = row as Record<string, unknown>;
  const marketId =
    asString(row.market_key) ??
    asString(row.market_id) ??
    asString(row.id) ??
    asString(row.hydromancer_outcome_id) ??
    `hydromancer-${index}`;
  const question =
    buildHydromancerBucketGroupTitle([rowRecord]) ??
    asString(row.question) ??
    asString(row.title) ??
    asString(row.event_title) ??
    `Market ${index + 1}`;
  const outcomes = parseOutcomeSeeds({
    outcomesRaw: row.outcomes_json,
    pricesRaw: row.outcomeprices_json ?? row.outcome_prices_json,
    tokenIdsRaw: [
      row.hydromancer_yes_asset_id ?? null,
      row.hydromancer_no_asset_id ?? null,
    ],
    fallbackBinaryWhenMissing: true,
  });
  applyBinaryComplementSeeds(outcomes, () =>
    deriveBinarySeedFromRecord({
      record: rowRecord,
      lastKeys: ["last_price", "yes_price", "rep_price"],
      bidKeys: ["yes_bid"],
      askKeys: ["yes_ask"],
    }),
  );

  const options: TradeOptionModel[] = outcomes.map((outcome) => {
    const side = sideForOutcome(outcome.label, outcome.order);
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketId,
      outcome,
    });
    const tokenId =
      side === "YES"
        ? asString(row.hydromancer_yes_asset_id)
        : asString(row.hydromancer_no_asset_id);

    return {
      ...optionBase,
      providerIds: {
        hydromancer: createProviderIds({
          provider: "hydromancer",
          marketStableKey: marketId,
          outcome,
          side,
          marketId,
          tokenId,
        }),
      },
      providerQuotes: {
        hydromancer: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
          volume24hUsd: toNum(row.volume24hr),
          liquidityUsd: toNum(row.liquidity),
          priceSource:
            side === "YES"
              ? ((asString(
                  row.yes_price_source,
                ) as ProviderQuoteModel["priceSource"]) ?? null)
              : ((asString(
                  row.no_price_source,
                ) as ProviderQuoteModel["priceSource"]) ?? null),
        },
      },
      changes: {
        hydromancer: { ...EMPTY_CHANGES },
      },
    };
  });

  return {
    marketKey: buildMarketKey(eventKey, `hydromancer:${marketId}`),
    question,
    displayTitle: question,
    shortLabel:
      buildHydromancerShortLabel(rowRecord) ??
      deriveThresholdShortLabel({
        title: asString(row.title),
        question,
      }),
    groupKey: eventKey,
    providers: ["hydromancer"],
    options,
    stats: {
      volumeUsd: toNum(row.volume_total ?? row.volumenum) ?? null,
      volume24hUsd: toNum(row.volume24hr) ?? 0,
      liquidityUsd: toNum(row.liquidity) ?? 0,
      probability01: toNum(row.yes_price) ?? null,
    },
    providerAvailability: {
      hydromancer: availabilityFromOpenStatus(
        toBool(row.active) !== false && toBool(row.closed) !== true,
        "Hyperliquid market is closed.",
      ),
    },
    providerMetadata: {
      hydromancer: (() => {
        const parsedDesc = parseHydromancerDescription(row.description);
        const targetFromRow = toNum(row.hydromancer_target_price);
        // priceBucket rows use bracket math notation in
        // hydromancer_target_price (e.g. "[75339,78414)") that toNum can't
        // parse — fall back to a structural parse so the crypto chart can
        // render target lines.
        const targetShape = parseHydromancerTargetPriceNumbers(
          asString(row.hydromancer_target_price),
        );
        const priceToBeat =
          targetFromRow ??
          parsedDesc.targetPrice ??
          // Prefer the row-specific bracket bound (each bucket has its own
          // boundary) over the event-level priceThresholds fallback so
          // "above $X" / "below $Y" markets get the right anchor.
          targetShape.lower ??
          parsedDesc.thresholdLow ??
          parsedDesc.threshold ??
          null;
        const priceToBeatHigh =
          targetShape.upper ?? parsedDesc.thresholdHigh ?? null;
        const marketType =
          asString(row.hydromancer_class) ?? parsedDesc.class ?? null;
        const period =
          asString(row.hydromancer_period) ?? parsedDesc.period ?? null;
        return {
          description: asString(row.description) ?? null,
          eventId: asString(row.event_id) ?? null,
          marketType,
          period,
          outcomeId: asString(row.hydromancer_outcome_id) ?? null,
          bucketLabel: parsedDesc.bucketLabel ?? null,
          underlyingSymbols: asString(row.hydromancer_underlying)
            ? [asString(row.hydromancer_underlying) as string]
            : null,
          priceToBeat,
          priceToBeatHigh,
          settlementMint: asString(row.hydromancer_quote_token) ?? null,
        };
      })(),
    },
  };
}

export function adaptSingleHydromancerEvent(
  eventKey: string,
  payload: SingleHydromancerEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const visibleMarketRows = (
    Array.isArray(payload.markets) ? payload.markets : []
  ).filter((row) => !isHydromancerHiddenBucketRow(row));
  const namedOutcomeMarket = buildHydromancerNamedOutcomeMarket(
    eventKey,
    visibleMarketRows,
  );
  const markets =
    namedOutcomeMarket != null
      ? [namedOutcomeMarket]
      : visibleMarketRows.map((row, index) =>
          buildHydromancerMarket(eventKey, row, index),
        );
  const first = visibleMarketRows[0];
  const bucketGroupTitle = buildHydromancerBucketGroupTitle(
    visibleMarketRows as Record<string, unknown>[],
  );
  // Hyperliquid markets carry no image_url; fall back to Polymarket's
  // canonical crypto icon for the underlying ticker so the header
  // shows e.g. the Bitcoin logo instead of a "B" letter avatar.
  const underlyings = visibleMarketRows
    .map((row) => asString(row?.hydromancer_underlying))
    .filter((s): s is string => !!s);
  const imageUrl =
    asString(event?.image_url) ??
    polymarketCryptoIconUrlFromSymbols(underlyings);

  return {
    eventKey,
    mode: "single",
    title:
      bucketGroupTitle ??
      asString(event?.event_title) ??
      asString(event?.title) ??
      asString(first?.event_title) ??
      asString(first?.question) ??
      asString(first?.title) ??
      eventKey,
    category:
      asString(event?.category) ??
      asString(event?.event_category) ??
      asString(first?.event_category),
    closesAtISO:
      asString(event?.rep_close_time) ??
      asString(event?.end_date_iso) ??
      asString(event?.enddate) ??
      asString(first?.rep_close_time) ??
      asString(first?.end_date_iso) ??
      asString(first?.enddate),
    imageUrl,
    providers: ["hydromancer"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

function geminiEventImage(row: Record<string, unknown>): string | null {
  return (
    asString(row.event_image_url) ??
    asString(row.event_featured_image_url) ??
    asString(row.event_social_image_url) ??
    null
  );
}

function buildGeminiBinaryMarket(
  eventKey: string,
  row: SingleGeminiMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = row as Record<string, unknown>;
  const ticker =
    asString(row.instrument_symbol) ??
    asString(row.ticker) ??
    `gemini-${index}`;
  const question =
    asString(row.event_title) ?? asString(row.title) ?? `Market ${index + 1}`;
  const contractLabel =
    asString(row.yes_sub_title) ??
    asString(row.subtitle) ??
    asString(row.contract_ticker) ??
    "Yes";
  const shortLabel =
    contractLabel && !/^(yes|no)$/i.test(contractLabel) ? contractLabel : null;
  const resolutionRules =
    asString(row.rules_primary) ??
    asString(row.description_text) ??
    asString(row.event_description) ??
    null;
  const eventId = asString(row.event_id);
  const eventSlug = asString(row.event_slug);
  const yesLabel = contractLabel ?? "Yes";
  const noLabel =
    asString(row.no_sub_title) ??
    (yesLabel && !/^(yes|no)$/i.test(yesLabel) ? `Not ${yesLabel}` : "No");
  const yesLast =
    toCents(row.last_price ?? row.last_price_dollars) ??
    toCents(row.pubticker_last) ??
    toCents(row.yes_ask ?? row.yes_ask_dollars);
  const noLast =
    yesLast != null ? roundCents1dp(clampCents(100 - yesLast)) : null;
  const volume24hUsd =
    toNum(row.volume_24h ?? row.pubticker_volume_usd ?? row.event_volume_24h) ??
    0;
  const liquidityUsd = toNum(
    row.liquidity_dollars ?? row.liquidity ?? row.event_liquidity,
  );

  const yesOutcome: OutcomeSeed = {
    label: yesLabel,
    order: 0,
    tokenId: null,
    priceCents: toCents(row.yes_ask ?? row.yes_ask_dollars) ?? yesLast ?? null,
  };
  const noOutcome: OutcomeSeed = {
    label: noLabel,
    order: 1,
    tokenId: null,
    priceCents: toCents(row.no_ask ?? row.no_ask_dollars) ?? noLast ?? null,
  };

  const yesOptionBase = buildOptionBase({
    eventKey,
    marketStableKey: ticker,
    outcome: yesOutcome,
  });
  const noOptionBase = buildOptionBase({
    eventKey,
    marketStableKey: ticker,
    outcome: noOutcome,
  });

  const options: TradeOptionModel[] = [
    {
      ...yesOptionBase,
      providerIds: {
        gemini: createProviderIds({
          provider: "gemini",
          marketStableKey: ticker,
          outcome: yesOutcome,
          side: "YES",
          marketId: asString(row.event_ticker) ?? eventId,
          ticker,
        }),
      },
      providerQuotes: {
        gemini: {
          ...EMPTY_QUOTE,
          bidCents:
            toCents(row.yes_bid ?? row.yes_bid_dollars ?? row.pubticker_bid) ??
            null,
          askCents:
            toCents(row.yes_ask ?? row.yes_ask_dollars ?? row.pubticker_ask) ??
            null,
          lastCents: yesLast,
          volume24hUsd,
          liquidityUsd,
        },
      },
      changes: {
        gemini: { ...EMPTY_CHANGES },
      },
    },
    {
      ...noOptionBase,
      providerIds: {
        gemini: createProviderIds({
          provider: "gemini",
          marketStableKey: ticker,
          outcome: noOutcome,
          side: "NO",
          marketId: asString(row.event_ticker) ?? eventId,
          ticker,
        }),
      },
      providerQuotes: {
        gemini: {
          ...EMPTY_QUOTE,
          bidCents: toCents(row.no_bid ?? row.no_bid_dollars) ?? null,
          askCents: toCents(row.no_ask ?? row.no_ask_dollars) ?? null,
          lastCents: noLast,
          volume24hUsd,
          liquidityUsd,
        },
      },
      changes: {
        gemini: { ...EMPTY_CHANGES },
      },
    },
  ];

  return {
    marketKey: buildMarketKey(eventKey, `gemini:${ticker}`),
    question,
    shortLabel,
    groupKey: eventKey,
    providers: ["gemini"],
    options,
    stats: {
      volumeUsd: toNum(row.event_volume ?? row.volume) ?? null,
      volume24hUsd,
      liquidityUsd: liquidityUsd ?? 0,
      openInterestUsd: toNum(row.open_interest) ?? null,
    },
    providerAvailability: {
      gemini: availabilityFromOpenStatus(
        inferGeminiOpen(rowRecord),
        "Gemini market is closed.",
      ),
    },
    providerMetadata: {
      gemini: {
        description:
          asString(row.event_description) ?? asString(row.description_text),
        resolutionRules,
        eventId,
        eventSlug,
        imageUrl: geminiEventImage(rowRecord),
      },
    },
  };
}

function buildGeminiCategoricalMarket(
  eventKey: string,
  rows: SingleGeminiMarketDto[],
): TradeMarketModel {
  const first = (rows[0] ?? {}) as Record<string, unknown>;
  const marketStable =
    asString(first.event_ticker) ??
    asString(first.event_id) ??
    asString(first.event_slug) ??
    eventKey;
  const question =
    asString(first.event_title) ?? asString(first.title) ?? eventKey;
  const resolutionRules =
    asString(first.rules_primary) ?? asString(first.event_description) ?? null;
  const volume24hUsd =
    toNum(
      first.event_volume_24h ?? first.volume_24h ?? first.pubticker_volume_usd,
    ) ?? 0;
  const liquidityUsd = toNum(
    first.event_liquidity ?? first.liquidity_dollars ?? first.liquidity,
  );

  const options: TradeOptionModel[] = rows.map((row, index) => {
    const ticker =
      asString(row.instrument_symbol) ??
      asString(row.ticker) ??
      `${marketStable}:${index}`;
    const label =
      asString(row.subtitle) ??
      asString(row.yes_sub_title) ??
      asString(row.contract_ticker) ??
      `Option ${index + 1}`;
    const outcome: OutcomeSeed = {
      label,
      order: index,
      tokenId: null,
      priceCents:
        toCents(row.yes_ask ?? row.yes_ask_dollars) ??
        toCents(row.last_price ?? row.last_price_dollars) ??
        null,
    };
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketStable,
      outcome,
    });

    return {
      ...optionBase,
      providerIds: {
        gemini: createProviderIds({
          provider: "gemini",
          marketStableKey: ticker,
          outcome,
          side: "YES",
          marketId: asString(row.event_ticker) ?? asString(row.event_id),
          ticker,
        }),
      },
      providerQuotes: {
        gemini: {
          ...EMPTY_QUOTE,
          bidCents:
            toCents(row.yes_bid ?? row.yes_bid_dollars ?? row.pubticker_bid) ??
            null,
          askCents:
            toCents(row.yes_ask ?? row.yes_ask_dollars ?? row.pubticker_ask) ??
            null,
          lastCents:
            toCents(row.last_price ?? row.last_price_dollars) ??
            toCents(row.pubticker_last) ??
            null,
          volume24hUsd:
            toNum(
              row.volume_24h ??
                row.pubticker_volume_usd ??
                row.event_volume_24h,
            ) ?? volume24hUsd,
          liquidityUsd:
            toNum(
              row.liquidity_dollars ?? row.liquidity ?? row.event_liquidity,
            ) ?? liquidityUsd,
        },
      },
      changes: {
        gemini: { ...EMPTY_CHANGES },
      },
    };
  });

  return {
    marketKey: buildMarketKey(eventKey, `gemini:${marketStable}`),
    question,
    groupKey: eventKey,
    providers: ["gemini"],
    options,
    stats: {
      volumeUsd: toNum(first.event_volume ?? first.volume) ?? null,
      volume24hUsd,
      liquidityUsd: liquidityUsd ?? 0,
      openInterestUsd: toNum(first.open_interest) ?? null,
    },
    providerAvailability: {
      gemini: availabilityFromOpenStatus(
        inferGeminiOpen(first),
        "Gemini market is closed.",
      ),
    },
    providerMetadata: {
      gemini: {
        description: asString(first.event_description),
        resolutionRules,
        eventId: asString(first.event_id),
        eventSlug: asString(first.event_slug),
        imageUrl: geminiEventImage(first),
        tags: parseTagStrings(first.event_tags_json),
      },
    },
  };
}

function isGeminiBinaryContractRow(row: SingleGeminiMarketDto): boolean {
  const record = row as Record<string, unknown>;
  const hasYes =
    record.yes_bid != null ||
    record.yes_ask != null ||
    record.yes_bid_dollars != null ||
    record.yes_ask_dollars != null;
  const hasNo =
    record.no_bid != null ||
    record.no_ask != null ||
    record.no_bid_dollars != null ||
    record.no_ask_dollars != null;
  return hasYes && hasNo;
}

export function adaptSingleGeminiEvent(
  eventKey: string,
  payload: SingleGeminiEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const rows = Array.isArray(payload.markets) ? payload.markets : [];
  const first = rows[0] ?? null;
  const eventRecord = event as Record<string, unknown> | null;
  const firstRecord = first as Record<string, unknown> | null;
  const eventType =
    asString(eventRecord?.event_type) ??
    asString(firstRecord?.event_type) ??
    null;
  const flattenContracts =
    rows.length > 1 && rows.every((row) => isGeminiBinaryContractRow(row));

  const markets =
    rows.length === 0
      ? []
      : flattenContracts
        ? rows.map((row, index) =>
            buildGeminiBinaryMarket(eventKey, row, index),
          )
        : eventType === "binary" || rows.length === 1
          ? [
              buildGeminiBinaryMarket(
                eventKey,
                rows[0] as SingleGeminiMarketDto,
                0,
              ),
            ]
          : [buildGeminiCategoricalMarket(eventKey, rows)];

  const fallbackVolumeUsd = toNum(
    eventRecord?.event_volume ??
      firstRecord?.event_volume ??
      firstRecord?.volume,
  );
  const fallbackVolume24hUsd = toNum(
    eventRecord?.event_volume_24h ??
      firstRecord?.event_volume_24h ??
      firstRecord?.volume_24h ??
      firstRecord?.pubticker_volume_usd,
  );
  const fallbackLiquidityUsd = toNum(
    eventRecord?.event_liquidity ??
      firstRecord?.event_liquidity ??
      firstRecord?.liquidity_dollars ??
      firstRecord?.liquidity,
  );

  const marketsWithEventMetricFallback = markets.map((market) => {
    const volumeUsd =
      market.stats.volumeUsd != null && market.stats.volumeUsd > 0
        ? market.stats.volumeUsd
        : (fallbackVolumeUsd ?? market.stats.volumeUsd);
    const volume24hUsd =
      market.stats.volume24hUsd > 0
        ? market.stats.volume24hUsd
        : (fallbackVolume24hUsd ?? market.stats.volume24hUsd);
    const liquidityUsd =
      market.stats.liquidityUsd > 0
        ? market.stats.liquidityUsd
        : (fallbackLiquidityUsd ?? market.stats.liquidityUsd);

    return {
      ...market,
      stats: {
        ...market.stats,
        volumeUsd,
        volume24hUsd,
        liquidityUsd,
      },
    };
  });

  return {
    eventKey,
    mode: "single",
    title:
      asString(eventRecord?.event_title) ??
      asString(firstRecord?.event_title) ??
      eventKey,
    category:
      asString(eventRecord?.event_category) ??
      asString(firstRecord?.event_category) ??
      asString(firstRecord?.category),
    closesAtISO:
      asString(eventRecord?.event_expiry_date) ??
      asString(firstRecord?.event_expiry_date) ??
      asString(firstRecord?.expiration_time) ??
      asString(firstRecord?.expected_expiration_time),
    imageUrl:
      geminiEventImage(eventRecord ?? {}) ??
      geminiEventImage(firstRecord ?? {}) ??
      null,
    providers: ["gemini"],
    markets: marketsWithEventMetricFallback,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

function unwrapPredictfunMarketRow(
  row: SinglePredictfunMarketDto,
): Record<string, unknown> {
  const rowRecord = row as Record<string, unknown>;
  const eventRecord = asRecord(rowRecord.event);
  const bestRecord = asRecord(rowRecord.best);
  if (!eventRecord && !bestRecord) return rowRecord;

  // Compare/event aggregate rows keep the actual Predict.fun market under
  // `best`/`event`. Flatten that shape before deriving tradable IDs.
  const displayMarketId = asString(rowRecord.display_outcome_market_key)
    ?.replace(/^predictfun:/i, "")
    .trim();
  const merged: Record<string, unknown> = {
    ...rowRecord,
    ...(eventRecord ?? {}),
    ...(bestRecord ?? {}),
  };
  if (!asString(merged.id) && displayMarketId) {
    merged.id = displayMarketId;
  }
  return merged;
}

function buildPredictfunMarket(
  eventKey: string,
  row: SinglePredictfunMarketDto,
  index: number,
): TradeMarketModel {
  const rowRecord = unwrapPredictfunMarketRow(row);
  const marketId =
    asString(rowRecord.id) ?? asString(rowRecord.slug) ?? `predictfun-${index}`;
  const question =
    asString(rowRecord.question) ??
    asString(rowRecord.event_title) ??
    `Market ${index + 1}`;
  const rowTitle = asString(rowRecord.title) ?? asString(rowRecord.event_title);
  const displayTitle = rowTitle || question;
  const description = asString(rowRecord.description) ?? null;
  const streamUrl = pickStreamUrl(rowRecord, [
    "predictfun_stream_url",
    "predictfunStreamUrl",
    "predictfun_raw_stream_url",
    "predictfun_raw_streamUrl",
  ]);
  const tags = parseTagStrings(rowRecord.tags_json ?? rowRecord.tags);
  const marketType = asString(
    rowRecord.marketVariant ?? rowRecord.marketvariant,
  );
  const underlyingSymbols = asArray(rowRecord.underlying_symbols_json)
    .map((x) => asString(x))
    .filter((x): x is string => Boolean(x));
  const categorySlug = asString(rowRecord.categorySlug);
  const eventId = asString(rowRecord.event_id);
  const eventSlug = asString(rowRecord.event_slug) ?? categorySlug;
  const shortLabel = deriveThresholdShortLabel({
    title: rowTitle,
    question,
  });

  const migratedOutcomePrices =
    rowRecord.outcomeprices_json ??
    rowRecord.outcome_prices_json ??
    rowRecord.outcomePrices_json ??
    rowRecord.outcomePrices ??
    [rowRecord.outcome_1_price, rowRecord.outcome_2_price].filter(
      (value) => value != null,
    );
  const migratedOutcomeTokenIds =
    rowRecord.outcome_token_ids_json ??
    rowRecord.outcomeTokenIds_json ??
    [rowRecord.outcome_1_token_id, rowRecord.outcome_2_token_id].filter(
      (value) => value != null,
    );

  const outcomes = parseOutcomeSeeds({
    outcomesRaw: rowRecord.outcomes_json ?? rowRecord.outcomes,
    // The migrated pipeline stores Predict.fun prices as lowercase
    // `outcomeprices_json`; older frontend DTOs used `outcomePrices_json`.
    pricesRaw: migratedOutcomePrices,
    tokenIdsRaw: migratedOutcomeTokenIds,
    fallbackBinaryWhenMissing: true,
  });

  // Ensure binary complement if we only have one price
  if (outcomes.length === 2) {
    const yes = outcomes[0];
    const no = outcomes[1];
    if (yes.priceCents != null && no.priceCents == null) {
      no.priceCents = Math.max(0, 100 - yes.priceCents);
    } else if (yes.priceCents == null && no.priceCents != null) {
      yes.priceCents = Math.max(0, 100 - no.priceCents);
    }
  }

  // Parse bridge data
  const clobTokenIds = asArray(
    rowRecord.clobtokenids_json ?? rowRecord.clobTokenIds_json ?? [],
  );
  const conditionId = asString(
    rowRecord.polymarketconditionid ?? rowRecord.polymarketConditionId,
  );

  // On-chain outcome token IDs (CTF ERC-1155 token IDs required for order placement)
  const outcomeTokenIds: (string | null)[] = [
    asString(rowRecord.outcome_1_token_id) ?? null,
    asString(rowRecord.outcome_2_token_id) ?? null,
  ];

  const options: TradeOptionModel[] = outcomes.map((outcome) => {
    // Binary legs must map to YES vs NO by order when labels are not literal "Yes"/"No"
    // (otherwise both sides stay YES and quote/executable prices duplicate).
    const side = sideForOutcome(outcome.label, outcome.order);
    const optionBase = buildOptionBase({
      eventKey,
      marketStableKey: marketId,
      outcome,
    });

    // Use per-outcome on-chain token ID; fall back to marketId so the field is
    // never empty (orders will fail validation server-side if it's missing)
    const outcomeTokenId = outcomeTokenIds[outcome.order] ?? marketId;

    // Predict.fun specific IDs
    const option: TradeOptionModel = {
      ...optionBase,
      providerIds: {
        predictfun: createProviderIds({
          provider: "predictfun",
          marketStableKey: marketId,
          outcome,
          side,
          marketId,
          tokenId: outcomeTokenId,
        }),
      },
      providerQuotes: {
        predictfun: {
          ...EMPTY_QUOTE,
          lastCents: outcome.priceCents,
        },
      },
      changes: {
        predictfun: { ...EMPTY_CHANGES },
      },
    };

    // Bridge: Polymarket
    // If we have valid conditionId and token ID for this outcome index
    if (conditionId && clobTokenIds[outcome.order]) {
      const polyTokenId = asString(clobTokenIds[outcome.order]);
      if (polyTokenId) {
        attachProviderToOption(
          option,
          "polymarket",
          createProviderIds({
            provider: "polymarket",
            marketStableKey: marketId,
            outcome,
            side,
            marketId: conditionId, // Polymarket often uses conditionId or slug as market identifier
            tokenId: polyTokenId,
            conditionId: conditionId,
          }),
          {},
        );
      }
    }

    return option;
  });

  // Determine available providers based on options
  const providers: TradeProvider[] = ["predictfun"];
  if (options.some((o) => !!o.providerIds.polymarket)) {
    providers.push("polymarket");
  }

  return {
    marketKey: buildMarketKey(eventKey, `predictfun:${marketId}`),
    question,
    displayTitle,
    shortLabel,
    groupKey: eventKey,
    providers,
    options,
    stats: {
      volumeUsd: toNum(rowRecord.volume ?? rowRecord.volumenum) ?? null,
      volume24hUsd: toNum(rowRecord.volume24hr) ?? 0,
      liquidityUsd: toNum(rowRecord.liquidity) ?? 0,
      openInterestUsd:
        toNum(rowRecord.open_interest ?? rowRecord.openInterest) ?? null,
    },
    providerAvailability: {
      predictfun: availabilityFromOpenStatus(
        asString(rowRecord.status) === "OPEN" ||
          asString(rowRecord.status) === "ACTIVE" ||
          asString(rowRecord.status) === "REGISTERED" ||
          rowRecord.active === true ||
          rowRecord.active === "true",
        "Predict.fun market is closed.",
      ),
      // If we are bridged, we could ideally infer Polymarket status too, but we lack that metadata row here.
      // Default to open or unknown for now, logic elsewhere will handle data fetching.
      polymarket: { state: "unknown", reason: null, asOfISO: null },
    },
    providerMetadata: {
      predictfun: {
        description,
        tags,
        marketType,
        underlyingSymbols: underlyingSymbols.length ? underlyingSymbols : null,
        eventId,
        eventSlug,
        streamUrl,
      },
    },
  };
}

export function adaptSinglePredictfunEvent(
  eventKey: string,
  payload: SinglePredictfunEventDto,
): TradeEventModel {
  const event = payload.event ?? null;
  const markets = (Array.isArray(payload.markets) ? payload.markets : []).map(
    (row, index) => buildPredictfunMarket(eventKey, row, index),
  );
  const first = payload.markets?.[0];
  const firstRecord = first as Record<string, unknown> | undefined;
  const firstEventRecord = (firstRecord?.event ?? {}) as Record<
    string,
    unknown
  >;

  // PredictFun title: check event_title first, then other fields
  const title =
    asString(first?.event_title) ??
    asString(firstRecord?.event_title) ??
    asString(event?.title) ??
    asString(firstRecord?.title) ??
    asString(first?.title) ??
    asString(first?.question) ??
    eventKey;

  return {
    eventKey,
    mode: "single",
    title,
    category: asString(event?.category),
    closesAtISO: asString(event?.enddate) ?? asString(first?.enddate),
    imageUrl:
      asString(first?.image_url) ??
      asString(firstRecord?.image_url) ??
      asString(firstEventRecord?.image_url) ??
      asString(event?.image_url),
    providers: ["predictfun"],
    markets,
    completeness: "full",
    source: "provider",
    sortScore: null,
  };
}

function cloneOptionModel(option: TradeOptionModel): TradeOptionModel {
  return {
    ...option,
    providerIds: { ...option.providerIds },
    providerQuotes: { ...option.providerQuotes },
    changes: { ...option.changes },
  };
}

function cloneMarketModel(market: TradeMarketModel): TradeMarketModel {
  return {
    ...market,
    providers: [...market.providers],
    options: market.options.map(cloneOptionModel),
    stats: { ...market.stats },
    providerAvailability: market.providerAvailability
      ? { ...market.providerAvailability }
      : undefined,
    providerMetadata: market.providerMetadata
      ? { ...market.providerMetadata }
      : undefined,
  };
}

function mergeNullableSum(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null {
  const av = a != null && Number.isFinite(a) ? a : null;
  const bv = b != null && Number.isFinite(b) ? b : null;
  if (av == null && bv == null) return null;
  return (av ?? 0) + (bv ?? 0);
}

function optionSideKey(option: TradeOptionModel): string {
  const providerSide = Object.values(option.providerIds)
    .map((ids) => ids?.side)
    .find(
      (side): side is TradeSelectionSide => side === "YES" || side === "NO",
    );
  if (providerSide) return `side:${providerSide}`;

  const explicit = canonicalSide(option.label);
  if (explicit) return `side:${explicit}`;

  return `label:${normalizeLabel(option.label)}`;
}

function choosePreferredString(
  current: string | null | undefined,
  incoming: string | null | undefined,
): string | null | undefined {
  return current?.trim() ? current : incoming;
}

function mergeCompareMarket(
  existing: TradeMarketModel,
  incoming: TradeMarketModel,
): TradeMarketModel {
  const merged = cloneMarketModel(existing);
  merged.question =
    choosePreferredString(merged.question, incoming.question) ??
    merged.question;
  merged.shortLabel = choosePreferredString(
    merged.shortLabel,
    incoming.shortLabel,
  );

  merged.providers = Array.from(
    new Set([...merged.providers, ...incoming.providers]),
  );

  merged.stats = {
    ...merged.stats,
    volumeUsd: mergeNullableSum(
      merged.stats.volumeUsd,
      incoming.stats.volumeUsd,
    ),
    volume24hUsd:
      mergeNullableSum(
        merged.stats.volume24hUsd,
        incoming.stats.volume24hUsd,
      ) ?? 0,
    liquidityUsd:
      mergeNullableSum(
        merged.stats.liquidityUsd,
        incoming.stats.liquidityUsd,
      ) ?? 0,
    openInterestUsd: mergeNullableSum(
      merged.stats.openInterestUsd,
      incoming.stats.openInterestUsd,
    ),
    probability01:
      merged.stats.probability01 ?? incoming.stats.probability01 ?? null,
    spreadCents: merged.stats.spreadCents ?? incoming.stats.spreadCents ?? null,
  };

  merged.providerAvailability = {
    ...(merged.providerAvailability ?? {}),
    ...(incoming.providerAvailability ?? {}),
  };
  merged.providerMetadata = {
    ...(merged.providerMetadata ?? {}),
    ...(incoming.providerMetadata ?? {}),
  };

  for (const incomingOption of incoming.options) {
    const incomingKey = optionSideKey(incomingOption);
    const target =
      merged.options.find((option) => optionSideKey(option) === incomingKey) ??
      null;

    if (!target) {
      merged.options.push(cloneOptionModel(incomingOption));
      continue;
    }

    target.providerIds = {
      ...target.providerIds,
      ...incomingOption.providerIds,
    };
    target.providerQuotes = {
      ...target.providerQuotes,
      ...incomingOption.providerQuotes,
    };
    target.changes = {
      ...target.changes,
      ...incomingOption.changes,
    };
  }

  merged.options.sort((a, b) => a.order - b.order);
  return merged;
}

function buildCompareProviderMarket(args: {
  eventKey: string;
  row: CompareAlignedMarketRowDto;
  index: number;
  provider: TradeProvider;
}): TradeMarketModel | null {
  const { eventKey, row, index, provider } = args;

  if (provider === "polymarket" && row.polymarket_market) {
    return buildPolymarketMarket(eventKey, row.polymarket_market, index);
  }
  if (provider === "opinion" && row.opinion_market) {
    return buildOpinionMarket(eventKey, row.opinion_market, index);
  }
  if (provider === "kalshi" && row.kalshi_market) {
    return buildKalshiMarket(eventKey, row.kalshi_market, index);
  }
  if (provider === "predictfun" && row.predictfun_market) {
    return buildPredictfunMarket(eventKey, row.predictfun_market, index);
  }
  if (provider === "limitless" && row.limitless_market) {
    return buildLimitlessMarket(eventKey, row.limitless_market, index);
  }
  if (provider === "sxbet" && row.sxbet_market) {
    return buildSxbetMarket(eventKey, row.sxbet_market, index);
  }
  if (provider === "gemini" && row.gemini_market) {
    return buildGeminiBinaryMarket(eventKey, row.gemini_market, index);
  }
  if (provider === "myriad" && row.myriad_market) {
    const myriadMarket: SingleMyriadMarketDto = row.myriad_market;
    return buildMyriadMarket(eventKey, myriadMarket, index);
  }
  if (provider === "hydromancer" && row.hydromancer_market) {
    return buildHydromancerMarket(eventKey, row.hydromancer_market, index);
  }

  return null;
}

function buildCompareAlignedMarket(
  eventKey: string,
  row: CompareAlignedMarketRowDto,
  index: number,
): TradeMarketModel | null {
  const baseProvider = pickCompareBaseProvider({
    polymarket: Boolean(row.polymarket_market),
    opinion: Boolean(row.opinion_market),
    kalshi: Boolean(row.kalshi_market),
    predictfun: Boolean(row.predictfun_market),
    limitless: Boolean(row.limitless_market),
    sxbet: Boolean(row.sxbet_market),
    gemini: Boolean(row.gemini_market),
    myriad: Boolean(row.myriad_market),
    hydromancer: Boolean(row.hydromancer_market),
  });
  const base = baseProvider
    ? buildCompareProviderMarket({
        eventKey,
        row,
        index,
        provider: baseProvider,
      })
    : null;

  if (!base) return null;

  let merged = cloneMarketModel(base);

  for (const provider of [
    "polymarket",
    "opinion",
    "kalshi",
    "predictfun",
    "limitless",
    "sxbet",
    "gemini",
    "myriad",
    "hydromancer",
  ] satisfies TradeProvider[]) {
    if (provider === baseProvider) continue;
    const providerMarket = buildCompareProviderMarket({
      eventKey,
      row,
      index,
      provider,
    });
    if (!providerMarket) continue;
    merged = mergeCompareMarket(merged, providerMarket);
  }

  const anchorQuestion =
    asString(row.polymarket_market?.question) ??
    asString(row.poly_question_raw) ??
    merged.question;
  const anchorShortLabel =
    asString(row.polymarket_market?.groupItemTitle) ??
    merged.shortLabel ??
    null;

  return {
    ...merged,
    question: anchorQuestion,
    shortLabel: anchorShortLabel,
  };
}

function compareProvidersFromRows(
  rows: CompareAlignedMarketRowDto[] | undefined,
): TradeProvider[] {
  const providers = new Set<string>();

  for (const row of rows ?? []) {
    if (row.polymarket_market) providers.add("polymarket");
    if (row.kalshi_market) providers.add("kalshi");
    if (row.opinion_market) providers.add("opinion");
    if (row.predictfun_market) providers.add("predictfun");
    if (row.limitless_market) providers.add("limitless");
    if (row.sxbet_market) providers.add("sxbet");
    if (row.gemini_market) providers.add("gemini");
    if (row.myriad_market) providers.add("myriad");
    if (row.hydromancer_market) providers.add("hydromancer");
  }

  return getOrderedCompareProviders([...providers]) as TradeProvider[];
}

function pickEarliestIso(
  values: Array<string | null | undefined>,
): string | null {
  return (
    values
      .filter((value): value is string => Boolean(value))
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null
  );
}

function getCompareRowCloseTime(
  row: CompareAlignedMarketRowDto,
): string | null {
  const polyRecord = row.polymarket_market as Record<string, unknown> | null;
  const polyEventRecord = (polyRecord?.event ?? null) as Record<
    string,
    unknown
  > | null;
  const geminiRecord = row.gemini_market as Record<string, unknown> | null;
  const myriadRecord = row.myriad_market as Record<string, unknown> | null;

  return pickEarliestIso([
    asString(row.polymarket_market?.enddate),
    asString(polyRecord?.endDate),
    asString(polyEventRecord?.enddate),
    asString(polyEventRecord?.endDate),
    asString(polyEventRecord?.resolution_time),
    asString(polyRecord?.resolution_time),
    asString(row.opinion_market?.enddate),
    asString(row.kalshi_market?.close_time),
    asString(row.kalshi_market?.expected_expiration_time),
    asString(row.predictfun_market?.enddate),
    asString(row.limitless_market?.end_time),
    asString(row.limitless_market?.closes_at),
    asString(row.limitless_market?.closesAt),
    asString(row.limitless_market?.enddate),
    asString(row.limitless_market?.endDate),
    asString(geminiRecord?.event_expiry_date),
    asString(geminiRecord?.close_time),
    asString(myriadRecord?.enddate),
    asString(myriadRecord?.resolution_time),
  ]);
}

export function adaptCompareClusterEvent(
  eventKey: string,
  payload: CompareClusterEventDto,
): TradeEventModel {
  const providerPayloads = payload.provider_payloads ?? {};
  const providerModels: Array<{
    provider: TradeProvider;
    event: TradeEventModel;
  }> = [];

  if (providerPayloads.polymarket) {
    providerModels.push({
      provider: "polymarket",
      event: adaptSinglePolymarketEvent(eventKey, providerPayloads.polymarket),
    });
  }
  if (providerPayloads.opinion) {
    providerModels.push({
      provider: "opinion",
      event: adaptSingleOpinionEvent(eventKey, providerPayloads.opinion),
    });
  }
  if (providerPayloads.kalshi) {
    providerModels.push({
      provider: "kalshi",
      event: adaptSingleKalshiEvent(eventKey, providerPayloads.kalshi),
    });
  }
  if (providerPayloads.predictfun) {
    providerModels.push({
      provider: "predictfun",
      event: adaptSinglePredictfunEvent(eventKey, providerPayloads.predictfun),
    });
  }
  if (providerPayloads.limitless) {
    providerModels.push({
      provider: "limitless",
      event: adaptSingleLimitlessEvent(eventKey, providerPayloads.limitless),
    });
  }
  if (providerPayloads.sxbet) {
    providerModels.push({
      provider: "sxbet",
      event: adaptSingleSxbetEvent(eventKey, providerPayloads.sxbet),
    });
  }
  if (providerPayloads.gemini) {
    providerModels.push({
      provider: "gemini",
      event: adaptSingleGeminiEvent(eventKey, providerPayloads.gemini),
    });
  }
  if (providerPayloads.myriad) {
    const myriadPayload: SingleMyriadEventDto = providerPayloads.myriad;
    providerModels.push({
      provider: "myriad",
      event: adaptSingleMyriadEvent(eventKey, myriadPayload),
    });
  }
  if (providerPayloads.hydromancer) {
    providerModels.push({
      provider: "hydromancer",
      event: adaptSingleHydromancerEvent(
        eventKey,
        providerPayloads.hydromancer,
      ),
    });
  }

  providerModels.sort(
    (a, b) =>
      compareBaseProviderRank(a.provider) - compareBaseProviderRank(b.provider),
  );
  const markets = (payload.rows ?? [])
    .map((row, index) => buildCompareAlignedMarket(eventKey, row, index))
    .filter((market): market is TradeMarketModel => Boolean(market));

  const clusterTitle =
    asString(payload.cluster?.cluster_title) ??
    providerModels[0]?.event.title ??
    eventKey;

  const category =
    // DB-first path: cluster header has category when provider_payloads is absent
    asString((payload.cluster as Record<string, unknown>)?.category) ??
    providerModels
      .map(({ event }) => asString(event.category))
      .find((value): value is string => Boolean(value)) ??
    null;

  const closesAtISO =
    // DB-first path: cluster header has close_time when provider_payloads is absent
    asString((payload.cluster as Record<string, unknown>)?.close_time) ??
    pickEarliestIso(
      providerModels.map(({ event }) => asString(event.closesAtISO)),
    ) ??
    pickEarliestIso((payload.rows ?? []).map(getCompareRowCloseTime)) ??
    null;

  const compareFactImageUrl =
    getOrderedCompareProviders(
      (payload.facts ?? [])
        .map((fact) => asString(fact.provider)?.toLowerCase())
        .filter((value): value is string => Boolean(value)),
    )
      .map((provider) =>
        (payload.facts ?? []).find(
          (fact) => asString(fact.provider)?.toLowerCase() === provider,
        ),
      )
      .map((fact) => asString(fact?.image_url))
      .find((value): value is string => Boolean(value)) ?? null;

  const imageUrl =
    compareFactImageUrl ??
    // DB-first path: cluster header has image_url when provider_payloads is absent
    asString((payload.cluster as Record<string, unknown>)?.image_url) ??
    providerModels
      .sort(
        (a, b) =>
          compareBaseProviderRank(a.provider) -
          compareBaseProviderRank(b.provider),
      )
      .map(({ event }) => asString(event.imageUrl))
      .find((value): value is string => Boolean(value)) ??
    null;

  const providers = getOrderedCompareProviders(
    (payload.facts ?? [])
      .map((fact) => asString(fact.provider)?.toLowerCase())
      .filter((provider): provider is string => Boolean(provider)),
  ) as TradeProvider[];
  const rowProviders = compareProvidersFromRows(payload.rows);

  return {
    eventKey,
    mode: "compare",
    title: clusterTitle,
    category,
    closesAtISO,
    imageUrl,
    providers: providers.length ? providers : rowProviders,
    markets,
    completeness: "full",
    source: "composite",
    sortScore: toNum(payload.cluster?.best_similarity),
  };
}

function parseMatchedPolyOutcomes(row: MatchedMarketRowDto): OutcomeSeed[] {
  const outcomes = parseOutcomeSeeds({
    outcomesRaw:
      row.poly_raw_outcomes_json ??
      (row as Record<string, unknown>).poly_raw_outcomes ??
      (row as Record<string, unknown>).outcomes_json,
    pricesRaw: row.poly_raw_outcomePrices_json,
    tokenIdsRaw: row.poly_raw_clobTokenIds_json,
    fallbackBinaryWhenMissing: false,
  });
  if (outcomes.length > 0) {
    applyBinaryComplementSeeds(outcomes, () =>
      deriveBinarySeedFromRecord({
        record: row as Record<string, unknown>,
        lastKeys: ["poly_raw_last_trade_price", "poly_raw_lastTradePrice"],
        bidKeys: ["poly_raw_best_bid", "poly_raw_bestBid"],
        askKeys: ["poly_raw_best_ask", "poly_raw_bestAsk"],
      }),
    );
    return outcomes;
  }

  const prices = asArray(row.poly_raw_outcomePrices_json);
  const tokenIds = asArray(row.poly_raw_clobTokenIds_json);
  if (prices.length > 0 || tokenIds.length > 0) {
    const seeded = parseOutcomeSeeds({
      outcomesRaw: ["Yes", "No"],
      pricesRaw: prices,
      tokenIdsRaw: tokenIds,
      fallbackBinaryWhenMissing: true,
    });
    applyBinaryComplementSeeds(seeded, () =>
      deriveBinarySeedFromRecord({
        record: row as Record<string, unknown>,
        lastKeys: ["poly_raw_last_trade_price", "poly_raw_lastTradePrice"],
        bidKeys: ["poly_raw_best_bid", "poly_raw_bestBid"],
        askKeys: ["poly_raw_best_ask", "poly_raw_bestAsk"],
      }),
    );
    return seeded;
  }

  return [];
}

function buildMatchedMarket(
  eventKey: string,
  row: MatchedMarketRowDto,
  index: number,
): TradeMarketModel {
  const marketStable =
    marketMatchStableKey(row as Record<string, unknown>) ?? `compare-${index}`;
  const marketId =
    asString(row.poly_market_key) ??
    asString(row.kalshi_ticker) ??
    marketStable;
  // Prefer Polymarket question — it's usually more specific (includes time bounds etc.)
  // Kalshi raw_title is often the generic event-level question (e.g. "Will Trump buy Greenland?")
  const question =
    asString(row.poly_question_raw) ??
    asString(row.kalshi_raw_title) ??
    asString(row.kalshi_raw_yes_sub_title) ??
    `Market ${index + 1}`;
  const displayTitle =
    asString(row.poly_question_raw) ??
    asString(row.kalshi_raw_title) ??
    asString(row.kalshi_raw_event_title) ??
    question;

  // Use Kalshi yes_sub_title as shortLabel when it's informative (not just "Yes")
  const kalshiSubTitle = asString(row.kalshi_raw_yes_sub_title);
  const shortLabel =
    kalshiSubTitle && !/^(yes|no)$/i.test(kalshiSubTitle)
      ? kalshiSubTitle
      : null;
  const groupTitle = deriveEventTitleGroupTitle({
    eventTitle:
      asString(row.kalshi_raw_event_title) ??
      asString(row.poly_raw_event_title),
    shortLabel,
    displayTitle,
  });
  const polyDescription = asString(row.poly_raw_description) ?? null;
  const polyEventId = asString(row.poly_raw_event_id ?? row.poly_event_id);
  const polyEventSlug = asString(
    row.poly_raw_event_slug ?? row.poly_event_slug,
  );
  const polyTags = parseTagStrings(
    row.poly_raw_tags_json ?? row.poly_tags_json,
  );
  const kalshiRules =
    asString(row.kalshi_raw_rules_primary) ??
    asString(row.kalshi_raw_rules_secondary) ??
    asString(row.kalshi_raw_rules) ??
    null;

  const options: TradeOptionModel[] = [];
  const conditionId = asString(row.poly_raw_conditionId);
  const polyMarketKey = asString(row.poly_market_key);
  const kalshiTicker = asString(row.kalshi_ticker);
  const kalshiYesBid = toCents(
    row.kalshi_raw_yes_bid_dollars ?? row.kalshi_raw_yes_bid,
  );
  const kalshiYesAsk = toCents(
    row.kalshi_raw_yes_ask_dollars ?? row.kalshi_raw_yes_ask,
  );
  const kalshiNoBid = toCents(
    (row as Record<string, unknown>).kalshi_raw_no_bid_dollars ??
      (row as Record<string, unknown>).kalshi_raw_no_bid,
  );
  const kalshiNoAsk = toCents(
    (row as Record<string, unknown>).kalshi_raw_no_ask_dollars ??
      (row as Record<string, unknown>).kalshi_raw_no_ask,
  );
  const kalshiYesLast = toCents(
    row.kalshi_raw_last_price_dollars ??
      row.kalshi_raw_yes_ask_dollars ??
      row.kalshi_raw_last_price ??
      row.kalshi_raw_yes_ask,
  );
  const kalshiTotalVolume =
    firstNum(
      (row as Record<string, unknown>).kalshi_raw_total_volume_fp,
      (row as Record<string, unknown>).kalshi_raw_volume_fp,
      (row as Record<string, unknown>).kalshi_raw_total_volume,
      (row as Record<string, unknown>).kalshi_raw_volume,
    ) ?? 0;
  const kalshiVolume24h =
    firstNum(
      (row as Record<string, unknown>).kalshi_raw_volume_24h_fp,
      (row as Record<string, unknown>).kalshi_raw_volume_24h,
      (row as Record<string, unknown>).kalshi_raw_volume_fp,
    ) ?? 0;
  const kalshiOpenInterest =
    toNum((row as Record<string, unknown>).kalshi_raw_open_interest_fp) ??
    toNum((row as Record<string, unknown>).kalshi_raw_open_interest) ??
    null;

  for (const outcome of parseMatchedPolyOutcomes(row)) {
    const base = buildOptionBase({
      eventKey,
      marketStableKey: marketStable,
      outcome,
    });
    const side = sideForNonBinary(outcome.label);
    const option: TradeOptionModel = {
      ...base,
      providerIds: {},
      providerQuotes: {},
      changes: {},
    };

    if (polyMarketKey) {
      attachProviderToOption(
        option,
        "polymarket",
        createProviderIds({
          provider: "polymarket",
          marketStableKey: marketStable,
          outcome,
          side,
          marketId: polyMarketKey,
          tokenId: outcome.tokenId,
          conditionId,
        }),
        {
          lastCents: outcome.priceCents,
        },
      );
    }

    options.push(option);
  }

  if (kalshiTicker) {
    const yesLabel = asString(row.kalshi_raw_yes_sub_title) ?? "Yes";
    const noLabel =
      asString((row as Record<string, unknown>).kalshi_raw_no_sub_title) ??
      "No";

    const yesOption = ensureOption(options, {
      eventKey,
      marketStableKey: marketStable,
      label: yesLabel,
      order: 0,
    });
    attachProviderToOption(
      yesOption,
      "kalshi",
      createProviderIds({
        provider: "kalshi",
        marketStableKey: marketStable,
        outcome: {
          label: yesLabel,
          order: yesOption.order,
          tokenId: null,
          priceCents: null,
        },
        side: "YES",
        marketId: kalshiTicker,
        ticker: kalshiTicker,
      }),
      {
        bidCents: kalshiYesBid,
        askCents: kalshiYesAsk,
        lastCents: kalshiYesLast,
      },
    );

    const yesLast = kalshiYesLast;
    const noLast =
      yesLast != null ? Math.max(0, Math.min(100, 100 - yesLast)) : null;

    const noOption = ensureOption(options, {
      eventKey,
      marketStableKey: marketStable,
      label: noLabel,
      order: 1,
    });
    attachProviderToOption(
      noOption,
      "kalshi",
      createProviderIds({
        provider: "kalshi",
        marketStableKey: marketStable,
        outcome: {
          label: noLabel,
          order: noOption.order,
          tokenId: null,
          priceCents: null,
        },
        side: "NO",
        marketId: kalshiTicker,
        ticker: kalshiTicker,
      }),
      {
        bidCents: kalshiNoBid,
        askCents: kalshiNoAsk,
        lastCents: noLast,
      },
    );
  }

  if (options.length === 0) {
    const fallback = ensureOption(options, {
      eventKey,
      marketStableKey: marketStable,
      label: "Yes",
      order: 0,
    });
    if (polyMarketKey) {
      attachProviderToOption(
        fallback,
        "polymarket",
        createProviderIds({
          provider: "polymarket",
          marketStableKey: marketStable,
          outcome: { label: "Yes", order: 0, tokenId: null, priceCents: null },
          side: "YES",
          marketId: polyMarketKey,
          conditionId,
        }),
        {},
      );
    }
  }

  options.sort((a, b) => a.order - b.order);

  const providers: TradeProvider[] = [];
  if (options.some((x) => Boolean(x.providerIds.polymarket)))
    providers.push("polymarket");
  if (options.some((x) => Boolean(x.providerIds.kalshi)))
    providers.push("kalshi");
  if (options.some((x) => Boolean(x.providerIds.opinion)))
    providers.push("opinion");
  if (options.some((x) => Boolean(x.providerIds.predictfun)))
    providers.push("predictfun");
  if (options.some((x) => Boolean(x.providerIds.probable)))
    providers.push("probable");
  if (options.some((x) => Boolean(x.providerIds.limitless)))
    providers.push("limitless");
  if (options.some((x) => Boolean(x.providerIds.sxbet)))
    providers.push("sxbet");
  if (options.some((x) => Boolean(x.providerIds.gemini)))
    providers.push("gemini");
  if (options.some((x) => Boolean(x.providerIds.alphaarcade)))
    providers.push("alphaarcade");
  if (options.some((x) => Boolean(x.providerIds.myriad)))
    providers.push("myriad");
  if (options.some((x) => Boolean(x.providerIds.hydromancer)))
    providers.push("hydromancer");

  const rowRecord = row as Record<string, unknown>;
  const polymarketStreamUrl = pickStreamUrl(rowRecord, [
    "poly_stream_url",
    "polyStreamUrl",
    "poly_raw_stream_url",
    "poly_raw_streamUrl",
    "polymarket_stream_url",
    "polymarketStreamUrl",
  ]);
  const kalshiStreamUrl = pickStreamUrl(rowRecord, [
    "kalshi_stream_url",
    "kalshiStreamUrl",
    "kalshi_raw_stream_url",
    "kalshi_raw_streamUrl",
  ]);
  const polyOpen = polyMarketKey
    ? inferPolymarketOpen({
        status: rowRecord.poly_raw_status ?? rowRecord.poly_status,
        statusEnum:
          rowRecord.poly_raw_status_enum ?? rowRecord.poly_status_enum,
        closed: rowRecord.poly_raw_closed ?? rowRecord.poly_closed,
        archived: rowRecord.poly_raw_archived ?? rowRecord.poly_archived,
        endDate: rowRecord.poly_raw_endDate ?? rowRecord.poly_endDate,
      })
    : null;
  const kalshiOpen = kalshiTicker
    ? inferKalshiOpen({
        status: rowRecord.kalshi_raw_status ?? rowRecord.kalshi_status,
        expected_expiration_time:
          rowRecord.kalshi_raw_expected_expiration_time ??
          rowRecord.kalshi_expected_expiration_time,
        close_time:
          rowRecord.kalshi_raw_close_time ?? rowRecord.kalshi_close_time,
        latest_expiration_time: rowRecord.kalshi_raw_latest_expiration_time,
        expiration_time: rowRecord.kalshi_raw_expiration_time,
      })
    : null;

  const kalshiImageUrl = matchedKalshiImageUrl(row);
  const polymarketImageUrl = matchedPolymarketImageUrl(row);

  return {
    marketKey: buildMarketKey(eventKey, `compare:${marketId}`),
    question,
    displayTitle,
    shortLabel,
    groupTitle,
    groupKey: eventKey,
    providers,
    options,
    stats: {
      /* Total volume from both platforms */
      volumeUsd:
        (toNum((row as Record<string, unknown>).poly_raw_volume) ??
          toNum(row.poly_raw_volumeNum) ??
          0) + kalshiTotalVolume,
      volume24hUsd: (toNum(row.poly_raw_volume24hr) ?? 0) + kalshiVolume24h,
      liquidityUsd:
        (toNum(row.poly_raw_liquidityNum) ?? 0) +
        (toNum(row.kalshi_raw_liquidity_dollars) ?? 0),
      openInterestUsd:
        toNum((row as Record<string, unknown>).poly_raw_open_interest) ??
        kalshiOpenInterest ??
        null,
    },
    providerAvailability: {
      polymarket: availabilityFromOpenStatus(
        polyOpen,
        "Polymarket leg is closed.",
      ),
      kalshi: availabilityFromOpenStatus(kalshiOpen, "Kalshi leg is closed."),
    },
    providerMetadata: {
      polymarket: {
        description: polyDescription,
        eventId: polyEventId,
        eventSlug: polyEventSlug,
        imageUrl: polymarketImageUrl,
        tags: polyTags,
        streamUrl: polymarketStreamUrl,
      },
      kalshi: {
        imageUrl: kalshiImageUrl,
        resolutionRules: kalshiRules,
        streamUrl: kalshiStreamUrl,
      },
    },
  };
}

function isKalshiStructuredIcon(url: string): boolean {
  return url
    .toLowerCase()
    .includes("kalshi-fallback-images.s3.amazonaws.com/structured_icons/");
}

function matchedKalshiImageUrl(
  row: MatchedMarketRowDto | undefined,
): string | null {
  if (!row) return null;
  const r = row as Record<string, unknown>;
  const kalshiCandidates = [
    asString(r.event_image_url) ?? asString(r.kalshi_raw_event_image_url),
    asString(r.market_image_url) ?? asString(r.kalshi_raw_market_image_url),
    asString(r.event_featured_image_url) ??
      asString(r.kalshi_raw_event_featured_image_url),
  ];

  for (const url of kalshiCandidates) {
    if (url && !isKalshiStructuredIcon(url)) return url;
  }
  return null;
}

function inferGeminiOpen(record: Record<string, unknown>): boolean | null {
  const closedText = String(record.closed ?? "")
    .trim()
    .toLowerCase();
  if (
    record.closed === true ||
    closedText === "true" ||
    closedText === "1" ||
    closedText === "yes"
  ) {
    return false;
  }

  const statusText = String(
    record.market_state ??
      record.marketState ??
      record.contract_status ??
      record.contractStatus ??
      record.status ??
      record.event_status ??
      "",
  )
    .trim()
    .toLowerCase();
  if (statusText === "open" || statusText === "active") return true;
  if (
    statusText === "closed" ||
    statusText === "resolved" ||
    statusText === "settled" ||
    statusText === "expired" ||
    statusText === "finalized" ||
    statusText === "inactive" ||
    statusText === "cancelled" ||
    statusText === "canceled"
  ) {
    return false;
  }

  const closeTs =
    parseTimeMs(record.expiration_time) ??
    parseTimeMs(record.expected_expiration_time) ??
    parseTimeMs(record.latest_expiration_time) ??
    parseTimeMs(record.event_expiry_date);
  if (closeTs != null) return closeTs > Date.now();
  return null;
}

function matchedPolymarketImageUrl(
  row: MatchedMarketRowDto | undefined,
): string | null {
  if (!row) return null;
  const r = row as Record<string, unknown>;
  return asString(r.image_url) ?? asString(r.poly_raw_image_url) ?? null;
}

/** Pick the best event image from a matched row, mirroring the MarketRow priority:
 *  Kalshi (non-placeholder) → Polymarket → null.
 *  Checks both unprefixed (matched_markets DB cols) and prefixed column names
 *  to stay consistent with kalshiVenueFromRow / polymarketVenueFromRow in rowMappers.ts. */
function bestMatchedImageUrl(
  row: MatchedMarketRowDto | undefined,
): string | null {
  return matchedKalshiImageUrl(row) ?? matchedPolymarketImageUrl(row);
}

export function adaptMatchedEvent(
  eventKey: string,
  payload: MatchedEventDto,
): TradeEventModel {
  const rows = Array.isArray(payload.markets) ? payload.markets : [];
  const markets = rows.map((row, index) =>
    buildMatchedMarket(eventKey, row, index),
  );
  const first = rows[0];

  return {
    eventKey,
    mode: "compare",
    title:
      asString(first?.kalshi_raw_event_title) ??
      asString(first?.poly_raw_event_title) ??
      eventKey,
    category:
      asString(first?.kalshi_raw_event_category) ??
      asString(first?.poly_raw_category) ??
      null,
    closesAtISO:
      asString(first?.poly_raw_endDate) ??
      asString(first?.kalshi_raw_expected_expiration_time) ??
      asString(first?.kalshi_raw_close_time) ??
      null,
    imageUrl: bestMatchedImageUrl(first) ?? null,
    providers: ["polymarket", "kalshi"],
    markets,
    completeness: "full",
    source: "matched-db",
    sortScore: null,
  };
}
