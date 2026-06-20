type RowLike = Record<string, unknown>;

export type MyriadSnapshotRow = {
  marketSlug: string | null;
  outcomeTitle: string;
  change24hPct: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  spark7d: number[] | null;
};

export function asMyriadRecord(value: unknown): RowLike | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RowLike)
    : null;
}

export function asMyriadText(value: unknown): string {
  return String(value ?? "").trim();
}

export function toMyriadNumOrNull(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeMyriadOutcomeLabel(value: unknown): string {
  return asMyriadText(value).toLowerCase();
}

export function parseMyriadNumberArray(value: unknown): number[] | null {
  if (Array.isArray(value)) {
    const out = value.map((item) => Number(item)).filter(Number.isFinite);
    return out.length ? out : null;
  }
  const text = asMyriadText(value);
  if (!text || !text.startsWith("[")) return null;
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return null;
    const out = parsed.map((item) => Number(item)).filter(Number.isFinite);
    return out.length ? out : null;
  } catch {
    return null;
  }
}

export function parseMyriadTextArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => asMyriadText(entry)).filter(Boolean);
  }
  const text = asMyriadText(value);
  if (!text || !text.startsWith("[")) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((entry) => asMyriadText(entry)).filter(Boolean);
  } catch {
    return [];
  }
}

export function deriveMyriad24hFromSpark(
  spark: number[] | null,
): number | null {
  if (!spark || spark.length < 3) return null;
  const lastIndex = spark.length - 1;
  const pointsBack = Math.max(1, Math.round(lastIndex / 7));
  const anchorIndex = Math.max(0, lastIndex - pointsBack);
  const start = spark[anchorIndex];
  const end = spark[lastIndex];
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return (end - start) * 100;
}

export function deriveMyriadRangeChangeFromSpark(
  spark: number[] | null,
): number | null {
  if (!spark || spark.length < 2) return null;
  const start = spark[0];
  const end = spark[spark.length - 1];
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return (end - start) * 100;
}

export function invertMyriadSpark(spark: number[] | null): number[] | null {
  if (!spark || !spark.length) return null;
  const out = spark
    .map((value) =>
      Number.isFinite(value) ? Math.max(0, Math.min(1, 1 - value)) : NaN,
    )
    .filter(Number.isFinite);
  return out.length ? out : null;
}

export function isBinaryMyriadYesNo(labels: string[]): boolean {
  if (labels.length !== 2) return false;
  const normalized = new Set(labels.map(normalizeMyriadOutcomeLabel));
  return normalized.has("yes") && normalized.has("no");
}

export function oppositeBinaryMyriadLabel(value: unknown): "yes" | "no" | null {
  const normalized = normalizeMyriadOutcomeLabel(value);
  if (normalized === "yes") return "no";
  if (normalized === "no") return "yes";
  return null;
}

export function invertMyriadBinaryChange(params: {
  sourceCurrentPrice01: number | null;
  sourceChangePct: number | null;
}): number | null {
  const { sourceChangePct } = params;
  if (sourceChangePct == null || !Number.isFinite(sourceChangePct)) return null;
  return -sourceChangePct;
}

export function parseMyriadSnapshotRows(raw: unknown): MyriadSnapshotRow[] {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === "string" && raw.trim().startsWith("[")
      ? (() => {
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })()
      : [];

  return values
    .map((value) => asMyriadRecord(value))
    .filter((value): value is RowLike => value != null)
    .map((value) => ({
      marketSlug: asMyriadText(value.market_slug) || null,
      outcomeTitle: asMyriadText(value.outcome_title),
      change24hPct: toMyriadNumOrNull(value.change24h_pct),
      change7dPct: toMyriadNumOrNull(value.change7d_pct),
      change30dPct: toMyriadNumOrNull(value.change30d_pct),
      spark7d: parseMyriadNumberArray(value.spark_7d),
    }))
    .filter((value) => Boolean(value.outcomeTitle));
}
