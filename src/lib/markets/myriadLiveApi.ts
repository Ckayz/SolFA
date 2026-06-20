import {
  asMyriadRecord,
  asMyriadText,
  normalizeMyriadOutcomeLabel,
  toMyriadNumOrNull,
} from "./myriadOutcomeMath";

type RowLike = Record<string, unknown>;

export type MyriadMetricRef = {
  marketId?: string | null;
  marketSlug?: string | null;
  outcomeLabel?: string | null;
};

export type MyriadLiveHistoryPoint = { t: number; p: number };

export type MyriadLiveChart = {
  timeframe: string;
  changePercent: number | null;
  points: MyriadLiveHistoryPoint[];
};

export type MyriadLiveOutcome = {
  raw: RowLike;
  id: string | null;
  title: string | null;
  price: number | null;
  priceChange24h: number | null;
  shares: number | null;
  sharesHeld: number | null;
  holders: number | null;
  imageUrl: string | null;
  charts: MyriadLiveChart[];
};

export type MyriadLiveMarket = {
  raw: RowLike;
  id: string | null;
  networkId: string | null;
  slug: string | null;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  volume: number | null;
  volume24h: number | null;
  liquidity: number | null;
  state: string | null;
  expiresAt: string | null;
  resolvesAt: string | null;
  outcomes: MyriadLiveOutcome[];
};

const MYRIAD_MARKETS_API_BASES = [
  "https://api-production.polkamarkets.com/markets",
  "https://api-v2.myriadprotocol.com/markets",
] as const;
const REQUEST_TIMEOUT_MS = 10_000;

function getMyriadRequestHeaders(baseUrl: string): HeadersInit {
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": "Mozilla/5.0 (SolFA)",
  };
  if (typeof window !== "undefined") return headers;

  const apiKey =
    asMyriadText(process.env.MYRIADS_API_KEY) ||
    asMyriadText(process.env.MYRIAD_API_KEY);
  if (apiKey && baseUrl.includes("api-v2.myriadprotocol.com")) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

function normalizeHistoryPoint(value: unknown): MyriadLiveHistoryPoint | null {
  const row = asMyriadRecord(value);
  if (!row) return null;
  const price = toMyriadNumOrNull(row.value);
  const timestampSeconds =
    toMyriadNumOrNull(row.timestamp) ??
    toMyriadNumOrNull(row.time) ??
    toMyriadNumOrNull(row.t);
  const timestampMs =
    timestampSeconds != null
      ? timestampSeconds > 1e12
        ? timestampSeconds
        : timestampSeconds * 1000
      : Date.parse(asMyriadText(row.date));
  if (price == null || !Number.isFinite(timestampMs)) return null;
  return { t: timestampMs, p: price };
}

function normalizeChart(value: unknown): MyriadLiveChart | null {
  const row = asMyriadRecord(value);
  if (!row) return null;
  const timeframe = asMyriadText(row.timeframe);
  if (!timeframe) return null;
  const prices = Array.isArray(row.prices) ? row.prices : [];
  return {
    timeframe,
    changePercent:
      toMyriadNumOrNull(row.changePercent) ??
      toMyriadNumOrNull(row.change_percent),
    points: prices
      .map((entry) => normalizeHistoryPoint(entry))
      .filter((entry): entry is MyriadLiveHistoryPoint => entry != null),
  };
}

function normalizeOutcome(value: unknown): MyriadLiveOutcome | null {
  const row = asMyriadRecord(value);
  if (!row) return null;
  const chartsRaw = Array.isArray(row.priceCharts)
    ? row.priceCharts
    : Array.isArray(row.price_charts)
      ? row.price_charts
      : [];
  return {
    raw: row,
    id: asMyriadText(row.id) || null,
    title: asMyriadText(row.title) || null,
    price: toMyriadNumOrNull(row.price),
    priceChange24h:
      toMyriadNumOrNull(row.priceChange24h) ??
      toMyriadNumOrNull(row.price_change_24h),
    shares: toMyriadNumOrNull(row.shares),
    sharesHeld:
      toMyriadNumOrNull(row.sharesHeld) ?? toMyriadNumOrNull(row.shares_held),
    holders: toMyriadNumOrNull(row.holders),
    imageUrl: asMyriadText(row.imageUrl ?? row.image_url) || null,
    charts: chartsRaw
      .map((entry) => normalizeChart(entry))
      .filter((entry): entry is MyriadLiveChart => entry != null),
  };
}

function normalizeMarket(value: unknown): MyriadLiveMarket | null {
  const row = asMyriadRecord(value);
  if (!row) return null;

  // Only USD-denominated markets (USD1/USDT) have meaningful volume for comparison.
  // PTS (points) markets have no USD value — zero out their volumes.
  const tokenRec = asMyriadRecord(row.token);
  const tokenSymbol = asMyriadText(tokenRec?.symbol ?? "").toUpperCase();
  const isUsdToken = ["USD1", "USDT", "USDC", "USDC.E"].includes(tokenSymbol);

  const rawVolume = isUsdToken ? toMyriadNumOrNull(row.volume) : 0;
  const rawLiquidity = isUsdToken ? toMyriadNumOrNull(row.liquidity) : 0;
  // Guard: deprecated chain 2741 (old Abstract) has inflated total volume.
  // When vol/liq exceeds 5000x the data is unreliable — treat as unknown.
  const MAX_VOL_LIQ_RATIO = 5000;
  const volumeSane =
    rawLiquidity &&
    rawLiquidity > 0 &&
    rawVolume != null &&
    rawVolume / rawLiquidity < MAX_VOL_LIQ_RATIO
      ? rawVolume
      : null;

  return {
    raw: row,
    id: asMyriadText(row.id) || null,
    networkId: asMyriadText(row.networkId ?? row.network_id) || null,
    slug: asMyriadText(row.slug) || null,
    title: asMyriadText(row.title) || null,
    description: asMyriadText(row.description) || null,
    imageUrl: asMyriadText(row.imageUrl ?? row.image_url) || null,
    volume: volumeSane,
    volume24h: isUsdToken
      ? toMyriadNumOrNull(row.volume24h ?? row.volume_24h)
      : 0,
    liquidity: rawLiquidity,
    state: asMyriadText(row.state) || null,
    expiresAt: asMyriadText(row.expiresAt ?? row.expires_at) || null,
    resolvesAt: asMyriadText(row.resolvesAt ?? row.resolves_at) || null,
    outcomes: (Array.isArray(row.outcomes) ? row.outcomes : [])
      .map((entry) => normalizeOutcome(entry))
      .filter((entry): entry is MyriadLiveOutcome => entry != null),
  };
}

export async function fetchMyriadLiveMarket(
  slug: string,
): Promise<MyriadLiveMarket | null> {
  const normalizedSlug = asMyriadText(slug);
  if (!normalizedSlug) return null;
  for (const baseUrl of MYRIAD_MARKETS_API_BASES) {
    try {
      const response = await fetch(
        `${baseUrl}/${encodeURIComponent(normalizedSlug)}`,
        {
          cache: "no-store",
          headers: getMyriadRequestHeaders(baseUrl),
        },
      ).catch(() => null);
      if (!response?.ok) continue;
      const market = normalizeMarket(await response.json().catch(() => null));
      if (market) return market;
    } catch {}
  }
  return null;
}

export function buildMyriadMetricId(ref: MyriadMetricRef): string | null {
  const base = asMyriadText(ref.marketSlug) || asMyriadText(ref.marketId);
  if (!base) return null;
  const normalizedOutcome = normalizeMyriadOutcomeLabel(ref.outcomeLabel);
  return normalizedOutcome
    ? `myriad:${base}:${normalizedOutcome}`
    : `myriad:${base}`;
}

export function findMyriadLiveOutcome(
  market: MyriadLiveMarket | null | undefined,
  outcomeLabel: string | null | undefined,
): MyriadLiveOutcome | null {
  const outcomes = Array.isArray(market?.outcomes) ? market.outcomes : [];
  const normalized = normalizeMyriadOutcomeLabel(outcomeLabel);
  if (!normalized) return outcomes[0] ?? null;
  return (
    outcomes.find(
      (outcome) => normalizeMyriadOutcomeLabel(outcome.title) === normalized,
    ) ?? null
  );
}

export function findMyriadLiveChart(
  outcome: MyriadLiveOutcome | null | undefined,
  timeframe: string,
): MyriadLiveChart | null {
  const normalized = asMyriadText(timeframe).toLowerCase();
  return (
    (outcome?.charts ?? []).find(
      (chart) => asMyriadText(chart.timeframe).toLowerCase() === normalized,
    ) ?? null
  );
}
