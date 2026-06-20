export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function round(value: number, digits: number): number {
  const base = 10 ** digits;
  return Math.round(value * base) / base;
}

export function floorToDecimals(value: number, digits: number): number {
  if (!Number.isFinite(value)) return 0;
  const base = 10 ** digits;
  return Math.floor((value + 1e-12) * base) / base;
}

export function parsePositiveNumber(value: string): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function parseMaybeNumber(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatFixedTrimmed(value: number, digits = 2): string {
  const text = value.toFixed(digits);
  // Keep significant integer zeroes. Only decimal padding should be trimmed.
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

export function isDecimalInput(value: string, maxDecimals = 4): boolean {
  if (value === "") return true;
  const regex = new RegExp(`^\\d*(\\.\\d{0,${maxDecimals}})?$`);
  return regex.test(value);
}

export function floorUsdCents(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor((value + Number.EPSILON) * 100) / 100;
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "$0.00";
  return `$${value.toFixed(2)}`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "0.00%";
  return `${value.toFixed(2)}%`;
}

// --- Kalshi YES/NO panel estimation helpers -------------------------------
// Kalshi outcome shares settle at $1.00 on a win. Price is quoted in cents
// (1-99). These helpers convert between USD spend, shares, and cost so the
// panel can show estimated shares (BUY) or estimated proceeds (SELL).

/** Estimated shares received for a USD spend at a given price (cents 1-99). */
export function estimateSharesFromUsd(
  amountUsd: number,
  priceCents: number | null,
): number {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return 0;
  if (priceCents == null || !Number.isFinite(priceCents) || priceCents <= 0) {
    return 0;
  }
  const price01 = priceCents / 100;
  if (price01 <= 0) return 0;
  return amountUsd / price01;
}

/** Estimated USD proceeds for selling `shares` at a given price (cents 1-99). */
export function estimateProceedsFromShares(
  shares: number,
  priceCents: number | null,
): number {
  if (!Number.isFinite(shares) || shares <= 0) return 0;
  if (priceCents == null || !Number.isFinite(priceCents) || priceCents <= 0) {
    return 0;
  }
  return shares * (priceCents / 100);
}

/** Max payout (shares * $1.00) — what a winning position is worth at resolution. */
export function maxPayoutUsd(shares: number): number {
  if (!Number.isFinite(shares) || shares <= 0) return 0;
  return shares;
}
