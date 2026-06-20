import type { MarketProvider } from "./types";

function safeLower(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

export function normalizeKeyPart(value: unknown): string {
  const s = String(value ?? "")
    .trim()
    .toLowerCase();
  return s.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function buildMarketKey(eventKey: string, source: unknown): string {
  const suffix = normalizeKeyPart(source) || "market";
  return `${normalizeKeyPart(eventKey) || "event"}:${suffix}`;
}

export function buildOptionKey(args: {
  eventKey: string;
  rowIndex: number;
  stableKey?: unknown;
  label?: unknown;
}): string {
  const stable = normalizeKeyPart(args.stableKey);
  if (stable) return `${normalizeKeyPart(args.eventKey)}:${stable}`;

  const label = normalizeKeyPart(args.label);
  if (label)
    return `${normalizeKeyPart(args.eventKey)}:${label}:${args.rowIndex}`;

  return `${normalizeKeyPart(args.eventKey)}:opt:${args.rowIndex}`;
}

export function providerInstrumentKey(args: {
  provider: MarketProvider;
  rawKey?: unknown;
  tokenId?: unknown;
  ticker?: unknown;
  conditionId?: unknown;
  side?: "YES" | "NO";
}): string {
  const side = args.side ? safeLower(args.side) : "";
  const raw = normalizeKeyPart(args.rawKey);
  const token = normalizeKeyPart(args.tokenId);
  const ticker = normalizeKeyPart(args.ticker);
  const condition = normalizeKeyPart(args.conditionId);

  const id = raw || token || ticker || condition || "instrument";
  return side ? `${args.provider}:${id}:${side}` : `${args.provider}:${id}`;
}

export function marketMatchStableKey(
  row: Record<string, unknown>,
): string | null {
  const direct =
    row.match_key ??
    row.matchKey ??
    row.id ??
    (row.kalshi_ticker && row.poly_market_key
      ? `${row.kalshi_ticker}|${row.poly_market_key}`
      : null);

  const normalized = normalizeKeyPart(direct);
  return normalized || null;
}
