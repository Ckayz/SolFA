function toFiniteNumber(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// `markets_unified` mostly stores change fields as percentage points
// (12.5 = 12.5%), but a few feeds still surface basis-point-like magnitudes
// (8400 = 84.00%). Normalize both into decimal fractions for the UI contract.
export function normalizeStoredPriceChange(value: unknown): number | null {
  const parsed = toFiniteNumber(value);
  if (parsed == null) return null;
  if (Math.abs(parsed) >= 1000) {
    return parsed / 10000;
  }
  if (Math.abs(parsed) > 1) {
    return parsed / 100;
  }
  return parsed;
}
