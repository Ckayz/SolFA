type HydromancerDisplayRow = Record<string, unknown>;

// Generic / placeholder titles Hyperliquid's API may return when an outcome
// lacks a meaningful question (e.g. unbacked priceNamed outcomes). Keep in
// sync with the set used inside `isGenericHydromancerTitle` below — that
// helper is the single source of truth shared with the feed path.
const GENERIC_HYDROMANCER_TITLES = new Set([
  "recurring",
  "recurring fallback",
  "recurring named outcome",
  "unknown",
  "untitled",
]);
const HYDROMANCER_DISPLAY_TIME_ZONE = "Asia/Kuala_Lumpur";

function readText(row: HydromancerDisplayRow, keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return null;
}

function readRecord(value: unknown): HydromancerDisplayRow | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as HydromancerDisplayRow)
    : null;
}

function flattenHydromancerRow(
  row: HydromancerDisplayRow,
): HydromancerDisplayRow {
  return {
    ...(readRecord(row.best) ?? {}),
    ...(readRecord(row.event) ?? {}),
    ...row,
  };
}

// Shared with marketFeedRepo + portfolio paths so every Hyperliquid consumer
// agrees on what counts as a placeholder title.
export function isGenericHydromancerTitle(value: unknown): boolean {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return true;
  if (GENERIC_HYDROMANCER_TITLES.has(normalized)) return true;
  if (/^market\s+\d+$/.test(normalized)) return true;
  if (/^hydromancer\s+#?\d+$/.test(normalized)) return true;
  if (/^outcome\s+#?\d+$/.test(normalized)) return true;
  return false;
}

function parseDescriptionFields(value: string | null): Record<string, string> {
  if (!value) return {};
  return Object.fromEntries(
    value
      .split("|")
      .map((part) => part.split(":"))
      .filter(([key, raw]) => key && raw)
      .map(([key, raw]) => [key.trim(), raw.trim()]),
  );
}

function formatUsd(value: string | number | null): string | null {
  const normalized =
    typeof value === "string" ? value.replace(/[$,\s]/g, "") : value;
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const hasCents = Math.abs(amount % 1) > 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: hasCents ? 2 : 0,
    minimumFractionDigits: hasCents ? 2 : 0,
  }).format(amount);
}

function parseCompactExpiry(value: string | null): string | null {
  const match = value?.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00Z`;
}

function formatDate(value: string | null): string | null {
  const normalized = parseCompactExpiry(value) ?? value;
  if (!normalized) return null;
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatTitleDateTime(value: string | null): string | null {
  const normalized = parseCompactExpiry(value) ?? value;
  if (!normalized) return null;
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) return null;
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: HYDROMANCER_DISPLAY_TIME_ZONE,
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: HYDROMANCER_DISPLAY_TIME_ZONE,
  }).format(date);
  return `${dateLabel} at ${timeLabel}`;
}

function formatPlainThreshold(value: string | number | null): string | null {
  const normalized =
    typeof value === "string" ? value.replace(/[$,\s]/g, "") : value;
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Number.isInteger(amount) ? String(amount) : String(amount);
}

function readHydromancerMarketType(
  source: HydromancerDisplayRow,
): string | null {
  const descriptionFields = parseDescriptionFields(
    readText(source, ["raw_description", "description"]),
  );
  return (
    readText(source, ["hydromancer_class", "class"]) ??
    descriptionFields.class ??
    null
  );
}

function isPriceBucketType(value: string | null): boolean {
  return (
    String(value ?? "")
      .trim()
      .toLowerCase() === "pricebucket"
  );
}

function normalizedDisplayText(value: string | null): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isHydromancerBucketEventKey(value: string | null): boolean {
  const raw = String(value ?? "").trim();
  if (!raw) return false;
  const stripped = raw.startsWith("hydromancer:")
    ? raw.slice("hydromancer:".length)
    : raw;
  return /^q\d+$/i.test(stripped);
}

export function isHydromancerHiddenBucketRow(
  row: HydromancerDisplayRow | null | undefined,
): boolean {
  if (!row) return false;
  const source = flattenHydromancerRow(row);
  const descriptionFields = parseDescriptionFields(
    readText(source, ["raw_description", "description"]),
  );
  if (!isPriceBucketType(readHydromancerMarketType(source))) return false;

  const bucketIndex =
    readText(source, ["bucketIndex", "bucket_index"]) ??
    descriptionFields.bucketIndex ??
    null;
  const bucketLabel =
    readText(source, ["bucketLabel", "bucket_label"]) ??
    descriptionFields.bucketLabel ??
    null;
  const marketKey = readText(source, ["market_key", "market_id", "id"]);

  return (
    bucketIndex?.toLowerCase() === "fallback" ||
    bucketLabel?.toLowerCase() === "fallback" ||
    /-fallback$/i.test(marketKey ?? "")
  );
}

export function buildHydromancerBucketGroupTitle(
  rows: HydromancerDisplayRow[] | null | undefined,
): string | null {
  const visibleRows = (rows ?? [])
    .map((row) => flattenHydromancerRow(row))
    .filter((row) => isPriceBucketType(readHydromancerMarketType(row)))
    .filter((row) => !isHydromancerHiddenBucketRow(row));
  const source = visibleRows[0];
  if (!source) return null;

  const descriptionFields = parseDescriptionFields(
    readText(source, ["raw_description", "description"]),
  );
  const underlying =
    readText(source, ["hydromancer_underlying", "underlying"]) ??
    descriptionFields.underlying ??
    null;
  if (!underlying) return null;

  const closeLabel = formatTitleDateTime(
    readText(source, [
      "rep_close_time",
      "end_date_iso",
      "enddate",
      "close_time",
    ]) ??
      descriptionFields.expiry ??
      null,
  );

  return `${underlying} price range${closeLabel ? ` on ${closeLabel}?` : ""}`;
}

// Parse Hyperliquid HIP-4 `hydromancer_target_price` formats into a normalized
// {bucketLabel, lower, upper}. Recent priceBucket markets use bracket math
// notation (e.g. "<75339", "[75339,78414)", ">=78414") and carry only
// `priceThresholds:LOW,HIGH` in the description — they don't emit the older
// `bucketLabel`/`threshold` fields.
function parseHydromancerTargetPriceShape(
  value: string | null,
): { bucketLabel: string; lower: string | null; upper: string | null } | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const below = raw.match(/^<\s*([-+]?\d[\d.,]*)/);
  if (below) return { bucketLabel: "below", lower: below[1], upper: null };
  const above = raw.match(/^>=?\s*([-+]?\d[\d.,]*)/);
  if (above) return { bucketLabel: "above", lower: above[1], upper: null };
  const between = raw.match(/^[[(]\s*([-+]?\d[\d.,]*)\s*,\s*([-+]?\d[\d.,]*)/);
  if (between)
    return { bucketLabel: "between", lower: between[1], upper: between[2] };
  return null;
}

export function buildHydromancerBucketOutcomeLabel(
  row: HydromancerDisplayRow | null | undefined,
): string | null {
  if (!row) return null;
  const source = flattenHydromancerRow(row);
  if (!isPriceBucketType(readHydromancerMarketType(source))) return null;

  const descriptionFields = parseDescriptionFields(
    readText(source, ["raw_description", "description"]),
  );
  let bucketLabel = (
    readText(source, ["bucketLabel", "bucket_label"]) ??
    descriptionFields.bucketLabel ??
    ""
  )
    .trim()
    .toLowerCase();
  const threshold =
    readText(source, ["hydromancer_threshold", "threshold"]) ??
    descriptionFields.threshold ??
    null;
  const [lowerLegacy, upperLegacy] = String(threshold ?? "").split("-");
  let lowerRaw: string | null = lowerLegacy ?? null;
  let upperRaw: string | null = upperLegacy ?? null;

  // Newer markets only expose target price as math notation + priceThresholds.
  if (!bucketLabel || (!lowerRaw && !upperRaw)) {
    const parsed = parseHydromancerTargetPriceShape(
      readText(source, [
        "hydromancer_target_price",
        "target_price",
        "targetPrice",
      ]),
    );
    if (parsed) {
      if (!bucketLabel) bucketLabel = parsed.bucketLabel;
      if (!lowerRaw) lowerRaw = parsed.lower;
      if (!upperRaw) upperRaw = parsed.upper;
    }

    const priceThresholds = descriptionFields.priceThresholds ?? null;
    if (priceThresholds) {
      const [pLow, pHigh] = priceThresholds.split(",");
      if (!lowerRaw && pLow) lowerRaw = pLow;
      if (!upperRaw && pHigh) upperRaw = pHigh;
    }
  }

  const lower = formatPlainThreshold(lowerRaw);
  const upper = formatPlainThreshold(upperRaw);

  if (bucketLabel === "fallback") return "other settlement";
  if (bucketLabel === "below" && lower) return `Below ${lower}`;
  if (bucketLabel === "above" && lower) return `Above ${lower}`;
  if (bucketLabel === "between" && lower && upper) {
    return `${lower} to ${upper}`;
  }

  return null;
}

export function shouldSuppressHydromancerSyntheticOutcome(
  row: HydromancerDisplayRow | null | undefined,
): boolean {
  if (!row) return false;
  const source = flattenHydromancerRow(row);
  const provider = readText(source, ["provider", "venue", "source"]);
  const eventKey = readText(source, ["event_key", "eventKey", "id"]);
  const isHydromancer =
    normalizedDisplayText(provider) === "hydromancer" ||
    String(eventKey ?? "").startsWith("hydromancer:");
  if (!isHydromancer || !isHydromancerBucketEventKey(eventKey)) return false;

  const explicitOutcome = readText(source, [
    "displayOutcomeLabel",
    "display_outcome_label",
    "outcomeTitle",
    "outcome",
  ]);
  if (explicitOutcome) return false;

  const eventTitle = readText(source, ["event_title", "title"]);
  const marketTitle = readText(source, ["market_title", "marketTitle"]);
  if (!eventTitle || !marketTitle) return true;

  return (
    normalizedDisplayText(eventTitle) === normalizedDisplayText(marketTitle)
  );
}

export function buildHydromancerDisplayTitle(
  row: HydromancerDisplayRow | null | undefined,
): string | null {
  if (!row) return null;
  const source = flattenHydromancerRow(row);

  const descriptionFields = parseDescriptionFields(
    readText(source, ["raw_description", "description"]),
  );
  const marketType = readHydromancerMarketType(source);
  const underlying =
    readText(source, ["hydromancer_underlying"]) ??
    descriptionFields.underlying ??
    null;
  const rawTarget =
    readText(source, [
      "hydromancer_target_price",
      "target_price",
      "targetPrice",
    ]) ??
    descriptionFields.targetPrice ??
    null;
  const target = formatUsd(rawTarget);
  const plainTarget = formatPlainThreshold(rawTarget);
  const closeDate = formatDate(
    readText(source, [
      "rep_close_time",
      "end_date_iso",
      "enddate",
      "close_time",
    ]) ??
      descriptionFields.expiry ??
      null,
  );
  const closeLabel = formatTitleDateTime(
    readText(source, [
      "rep_close_time",
      "end_date_iso",
      "enddate",
      "close_time",
    ]) ??
      descriptionFields.expiry ??
      null,
  );

  if (marketType === "priceBinary" && underlying && (plainTarget || target)) {
    return `${underlying} above ${plainTarget ?? target}${
      closeLabel ? ` on ${closeLabel}?` : closeDate ? ` on ${closeDate}` : ""
    }`;
  }

  // If we can't build a structured title and the upstream value is just a
  // placeholder (e.g. "Recurring Named Outcome" from Hyperliquid's API),
  // return null so the caller can skip / hide the row instead of rendering
  // the placeholder verbatim.
  const upstreamTitle = readText(source, ["event_title", "question", "title"]);
  if (isGenericHydromancerTitle(upstreamTitle)) return null;
  return upstreamTitle;
}

export function buildHydromancerShortLabel(
  row: HydromancerDisplayRow | null | undefined,
): string | null {
  if (!row) return null;
  const source = flattenHydromancerRow(row);
  // Pipeline-provided explicit label (e.g. "Below 4.3%", "Change") — used by
  // text-based outcomes that have no structured `underlying`/`target_price`
  // to derive from. Falls through to bucket / priceBinary logic below.
  const explicitLabel = readText(source, [
    "display_outcome_label",
    "displayOutcomeLabel",
  ]);
  if (explicitLabel && !isGenericHydromancerTitle(explicitLabel)) {
    return explicitLabel;
  }
  const bucketOutcomeLabel = buildHydromancerBucketOutcomeLabel(source);
  if (bucketOutcomeLabel) return bucketOutcomeLabel;

  const descriptionFields = parseDescriptionFields(
    readText(source, ["raw_description", "description"]),
  );
  const underlying =
    readText(source, ["hydromancer_underlying"]) ??
    descriptionFields.underlying ??
    null;
  const target = formatUsd(
    readText(source, [
      "hydromancer_target_price",
      "target_price",
      "targetPrice",
    ]) ??
      descriptionFields.targetPrice ??
      null,
  );
  return underlying && target ? `${underlying} > ${target}` : null;
}
