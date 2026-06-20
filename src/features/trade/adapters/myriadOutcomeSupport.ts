import { normalizeKeyPart } from "@/features/trade/model/keys";
import {
  deriveMyriad24hFromSpark,
  deriveMyriadRangeChangeFromSpark,
  invertMyriadBinaryChange,
  invertMyriadSpark,
  isBinaryMyriadYesNo,
  normalizeMyriadOutcomeLabel,
  oppositeBinaryMyriadLabel,
  parseMyriadNumberArray,
  parseMyriadSnapshotRows,
} from "@/lib/markets/myriadOutcomeMath";
import type { SingleMyriadMarketDto } from "./dto";
import { asArray, asString, toNum } from "./utils";

export type OutcomeDetail = {
  label: string;
  order: number | null;
  price01: number | null;
  change24h: number | null;
  sharesHeld: number | null;
  shares: number | null;
};

export type OutcomeSnapshot = {
  label: string;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  spark7d: number[] | null;
};

function toDecimalPercent(value: unknown): number | null {
  const parsed = toNum(value);
  return parsed == null ? null : parsed / 100;
}

export function parseMyriadOutcomeDetails(
  row: SingleMyriadMarketDto,
): OutcomeDetail[] {
  return asArray(row.outcomes_detail_json)
    .map((value) => (value && typeof value === "object" ? value : null))
    .filter((value): value is Record<string, unknown> => value != null)
    .map((value) => ({
      label:
        asString(value.title) ??
        asString(value.label) ??
        asString(value.name) ??
        "",
      order: toNum(value.id),
      price01: toNum(value.price),
      change24h: toDecimalPercent(
        value.priceChange24h ?? value.price_change_24h,
      ),
      sharesHeld: toNum(value.sharesHeld ?? value.shares_held),
      shares: toNum(value.shares),
    }));
}

export function parseMyriadOutcomeSnapshots(
  row: SingleMyriadMarketDto,
): OutcomeSnapshot[] {
  return parseMyriadSnapshotRows(row.outcome_snapshots_json).map(
    (snapshot) => ({
      label: snapshot.outcomeTitle,
      change24h:
        toDecimalPercent(deriveMyriad24hFromSpark(snapshot.spark7d)) ??
        toDecimalPercent(snapshot.change24hPct),
      change7d:
        toDecimalPercent(deriveMyriadRangeChangeFromSpark(snapshot.spark7d)) ??
        toDecimalPercent(snapshot.change7dPct),
      change30d: toDecimalPercent(snapshot.change30dPct),
      spark7d: snapshot.spark7d,
    }),
  );
}

export function pickMyriadOutcomeDetail(
  details: OutcomeDetail[],
  label: string,
  order: number,
): OutcomeDetail | null {
  const byOrder = details.find((detail) => detail.order === order);
  if (byOrder) return byOrder;
  const normalized = normalizeKeyPart(label);
  if (!normalized) return null;
  return (
    details.find((detail) => normalizeKeyPart(detail.label) === normalized) ??
    null
  );
}

export function pickMyriadOutcomeSnapshot(
  snapshots: OutcomeSnapshot[],
  label: string,
): OutcomeSnapshot | null {
  const normalized = normalizeMyriadOutcomeLabel(label);
  if (!normalized) return null;
  return (
    snapshots.find(
      (snapshot) => normalizeMyriadOutcomeLabel(snapshot.label) === normalized,
    ) ?? null
  );
}

export function representativeMyriadSnapshot(
  row: SingleMyriadMarketDto,
  snapshots: OutcomeSnapshot[],
): OutcomeSnapshot | null {
  const label = asString(row.outcome_title) ?? asString(row.rep_top_outcome);
  const exact = label ? pickMyriadOutcomeSnapshot(snapshots, label) : null;
  if (exact) return exact;
  if (
    label == null &&
    row.price_change_24h == null &&
    row.price_change_7d == null &&
    row.price_change_30d == null &&
    row.spark_7d == null
  ) {
    return snapshots[0] ?? null;
  }
  return label
    ? {
        label,
        change24h: toDecimalPercent(row.price_change_24h),
        change7d: toDecimalPercent(row.price_change_7d),
        change30d: toDecimalPercent(row.price_change_30d),
        spark7d: parseMyriadNumberArray(row.spark_7d),
      }
    : (snapshots[0] ?? null);
}

export function myriadOutcomePrice01(params: {
  prices: unknown[];
  row: SingleMyriadMarketDto;
  detail: OutcomeDetail | null;
  index: number;
}): number | null {
  const direct = toNum(params.prices[params.index] ?? params.detail?.price01);
  if (direct != null) return direct;
  if (params.index === 0) return toNum(params.row.yes_price);
  if (params.index === 1) return toNum(params.row.no_price);
  return null;
}

export function binaryInverseMyriadSnapshot(params: {
  labels: string[];
  label: string;
  prices: unknown[];
  row: SingleMyriadMarketDto;
  details: OutcomeDetail[];
  snapshots: OutcomeSnapshot[];
  representative: OutcomeSnapshot | null;
  detail: OutcomeDetail | null;
}): OutcomeSnapshot | null {
  if (!isBinaryMyriadYesNo(params.labels)) return null;
  const sourceLabel = oppositeBinaryMyriadLabel(
    normalizeMyriadOutcomeLabel(params.label),
  );
  if (!sourceLabel) return null;

  const source =
    pickMyriadOutcomeSnapshot(params.snapshots, sourceLabel) ??
    (normalizeMyriadOutcomeLabel(params.representative?.label) === sourceLabel
      ? params.representative
      : null);
  if (!source) return null;

  const sourceIndex = params.labels.findIndex(
    (entry) => normalizeMyriadOutcomeLabel(entry) === sourceLabel,
  );
  const sourcePrice01 = myriadOutcomePrice01({
    prices: params.prices,
    row: params.row,
    detail:
      sourceIndex >= 0
        ? pickMyriadOutcomeDetail(
            params.details,
            params.labels[sourceIndex] ?? "",
            sourceIndex,
          )
        : null,
    index: sourceIndex,
  });

  return {
    label: params.label,
    change24h:
      params.detail?.change24h ??
      toDecimalPercent(
        invertMyriadBinaryChange({
          sourceCurrentPrice01: sourcePrice01,
          sourceChangePct:
            source.change24h != null ? source.change24h * 100 : null,
        }),
      ),
    change7d: toDecimalPercent(
      invertMyriadBinaryChange({
        sourceCurrentPrice01: sourcePrice01,
        sourceChangePct: source.change7d != null ? source.change7d * 100 : null,
      }),
    ),
    change30d: toDecimalPercent(
      invertMyriadBinaryChange({
        sourceCurrentPrice01: sourcePrice01,
        sourceChangePct:
          source.change30d != null ? source.change30d * 100 : null,
      }),
    ),
    spark7d: invertMyriadSpark(source.spark7d),
  };
}
