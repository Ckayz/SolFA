export function toNum(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toProb01(value: unknown): number | null {
  const n = toNum(value);
  if (n == null) return null;
  if (n <= 1) return n;
  if (n <= 100) return n / 100;
  if (n <= 10000) return n / 10000;
  return null;
}

export function toCents(value: unknown): number | null {
  const p = toProb01(value);
  if (p == null) return null;
  return Math.round(p * 1000) / 10;
}

export function asString(value: unknown): string | null {
  const s = String(value ?? "").trim();
  return s ? s : null;
}

export function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  const s = value.trim();
  if (!s.startsWith("[")) return [];
  try {
    const parsed = JSON.parse(s);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function sum(values: Array<number | null | undefined>): number {
  return values.reduce<number>((acc, val) => {
    return val != null && Number.isFinite(val) ? acc + val : acc;
  }, 0);
}
