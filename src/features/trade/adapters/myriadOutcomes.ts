import { normalizeMyriadOutcomeLabel } from "@/lib/markets/myriadOutcomeMath";
import type { SingleMyriadMarketDto } from "./dto";
import {
  binaryInverseMyriadSnapshot,
  myriadOutcomePrice01,
  parseMyriadOutcomeDetails,
  parseMyriadOutcomeSnapshots,
  pickMyriadOutcomeDetail,
  pickMyriadOutcomeSnapshot,
  representativeMyriadSnapshot,
} from "./myriadOutcomeSupport";
import { asArray, toCents } from "./utils";

export type MyriadOutcomeSeed = {
  label: string;
  order: number;
  tokenId: string | null;
  priceCents: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  openInterestUsd: number | null;
};

function inferOpenInterestUsd(params: {
  price01: number | null;
  sharesHeld: number | null;
  shares: number | null;
}): number | null {
  const price = params.price01;
  const shares = params.sharesHeld ?? params.shares;
  if (price == null || shares == null) return null;
  if (!Number.isFinite(price) || !Number.isFinite(shares)) return null;
  if (price <= 0 || shares <= 0) return null;
  return price * shares;
}

export function parseMyriadOutcomes(
  row: SingleMyriadMarketDto,
): MyriadOutcomeSeed[] {
  const labels = asArray(row.outcomes_json).map((value) =>
    String(value ?? "").trim(),
  );
  const prices = asArray(row.outcome_prices_json);
  const tokenIds = asArray(row.token_ids_json ?? row.clobtokenids_json).map(
    (value) => String(value ?? "").trim(),
  );
  const details = parseMyriadOutcomeDetails(row);
  const snapshots = parseMyriadOutcomeSnapshots(row);
  const representative = representativeMyriadSnapshot(row, snapshots);
  const totalOutcomes =
    Math.max(labels.length, prices.length, tokenIds.length, details.length) ||
    2;

  return Array.from({ length: totalOutcomes }, (_, index) => {
    const detail = pickMyriadOutcomeDetail(details, labels[index] ?? "", index);
    const label =
      labels[index] ||
      detail?.label ||
      (index === 0 ? "Yes" : index === 1 ? "No" : `Option ${index + 1}`);
    const snapshot =
      pickMyriadOutcomeSnapshot(snapshots, label) ??
      (normalizeMyriadOutcomeLabel(representative?.label) ===
      normalizeMyriadOutcomeLabel(label)
        ? representative
        : null) ??
      binaryInverseMyriadSnapshot({
        labels,
        label,
        prices,
        row,
        details,
        snapshots,
        representative,
        detail,
      });
    const price01 = myriadOutcomePrice01({ prices, row, detail, index });

    return {
      label,
      order: index,
      tokenId: tokenIds[index] || null,
      priceCents: toCents(price01),
      change24h: snapshot?.change24h ?? detail?.change24h ?? null,
      change7d: snapshot?.change7d ?? null,
      change30d: snapshot?.change30d ?? null,
      openInterestUsd: inferOpenInterestUsd({
        price01: detail?.price01 ?? price01,
        sharesHeld: detail?.sharesHeld ?? null,
        shares: detail?.shares ?? null,
      }),
    };
  });
}
