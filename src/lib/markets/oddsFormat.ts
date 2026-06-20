"use client";

export const ODDS_FORMAT_OPTIONS = [
  { value: "cents", label: "Cents" },
  { value: "price", label: "Price" },
  { value: "american", label: "American" },
  { value: "decimal", label: "Decimal" },
  { value: "fractional", label: "Fractional" },
  { value: "percentage", label: "Percentage" },
  { value: "indonesian", label: "Indonesian" },
  { value: "hongKong", label: "Hong Kong" },
  { value: "malaysian", label: "Malaysian" },
] as const;

export type OddsFormat = (typeof ODDS_FORMAT_OPTIONS)[number]["value"];

export function normalizeOddsProbability(
  value: number | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (value >= 0 && value <= 1) return value;
  if (value > 1 && value <= 100) return value / 100;
  return null;
}

function isValidProbability(price: number): boolean {
  return Number.isFinite(price) && price > 0 && price < 1;
}

function formatFixed(value: number, digits = 2): string {
  return value.toFixed(digits);
}

function trimFixed(value: number, digits: number): string {
  return value
    .toFixed(digits)
    .replace(/(\.\d*?[1-9])0+$/g, "$1")
    .replace(/\.0+$/g, "");
}

function formatCents(price: number): string {
  const cents = price * 100;
  const digits = cents < 1 ? 2 : 1;
  return `${trimFixed(cents, digits)}¢`;
}

function formatPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
    return `${Math.round(rounded)}%`;
  }
  return `${rounded.toFixed(1)}%`;
}

function formatSignedFixed(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value).toFixed(digits);
  return value > 0 ? `+${abs}` : `-${abs}`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

function approximateFraction(value: number, maxDenominator = 32): string {
  if (!Number.isFinite(value) || value <= 0) return "—";

  let bestNumerator = Math.round(value);
  let bestDenominator = 1;
  let bestError = Math.abs(value - bestNumerator / bestDenominator);

  for (let denominator = 1; denominator <= maxDenominator; denominator += 1) {
    const numerator = Math.round(value * denominator);
    const error = Math.abs(value - numerator / denominator);
    if (error < bestError) {
      bestError = error;
      bestNumerator = numerator;
      bestDenominator = denominator;
    }
  }

  const divisor = gcd(bestNumerator, bestDenominator);
  return `${bestNumerator / divisor}/${bestDenominator / divisor}`;
}

export function convertOdds(price: number, format: OddsFormat): string {
  if (!isValidProbability(price)) return "—";

  const decimal = 1 / price;

  switch (format) {
    case "cents":
      return formatCents(price);

    case "price":
      return formatFixed(price, 2);

    case "american": {
      const american =
        price >= 0.5
          ? -(price / (1 - price)) * 100
          : ((1 - price) / price) * 100;
      const rounded = Math.round(american);
      return rounded > 0 ? `+${rounded}` : `${rounded}`;
    }

    case "decimal":
      return formatFixed(decimal, 2);

    case "fractional":
      return approximateFraction((1 - price) / price);

    case "percentage":
      return formatPercent(price * 100);

    case "hongKong":
      return formatFixed(decimal - 1, 2);

    case "indonesian": {
      const indonesian =
        decimal >= 2 ? decimal - 1 : -1 / Math.max(decimal - 1, 1e-9);
      return formatSignedFixed(indonesian, 2);
    }

    case "malaysian": {
      const malaysian =
        price >= 0.5 ? -((1 - price) / price) : price / (1 - price);
      return formatSignedFixed(malaysian, 2);
    }

    default:
      return formatFixed(price, 2);
  }
}

export function formatOddsDisplay(
  value: number | null | undefined,
  format: OddsFormat,
): string {
  const normalized = normalizeOddsProbability(value);
  if (normalized == null) return "—";
  return convertOdds(normalized, format);
}

/**
 * Format a Polymarket-style quote in **cents** (0–100, possibly fractional e.g. 0.1¢).
 * `formatOddsDisplay` expects probability 0–1; sub-cent values like 0.1 must not be
 * mistaken for 10% probability.
 */
export function formatOddsDisplayFromQuoteCents(
  quoteCents: number | null | undefined,
  format: OddsFormat,
): string {
  if (quoteCents == null || !Number.isFinite(quoteCents)) return "—";
  return formatOddsDisplay(quoteCents / 100, format);
}
