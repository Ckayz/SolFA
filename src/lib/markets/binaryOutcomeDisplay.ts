import type { TradeProvider } from "@/domain/markets-v2/types";
import { isCryptoSlotSlug, parseTokenFromUpDownText } from "./cryptoSlotUtils";

export type BinarySide = "YES" | "NO";

export type BinaryOutcomeDisplayCase = "title" | "upper" | "lower";

export type BinaryOutcomeDisplayContext = {
  eventKey?: string | null;
  marketKey?: string | null;
  slug?: string | null;
  title?: string | null;
  question?: string | null;
  // Hydromancer/HIP-4 crypto rows use UP/DOWN. Other Hydromancer categories
  // should keep generic YES/NO labels.
  underlyingSymbols?: string[] | null;
  provider?: TradeProvider | null;
};

const HYDROMANCER_CRYPTO_UNDERLYINGS = new Set(["BTC", "ETH", "SOL", "HYPE"]);

function isCryptoUpDownText(value: unknown): boolean {
  const text = String(value ?? "").trim();
  if (!text) return false;
  return parseTokenFromUpDownText(text) != null;
}

function hasHydromancerCryptoUnderlying(
  context: BinaryOutcomeDisplayContext,
): boolean {
  const symbols = Array.isArray(context.underlyingSymbols)
    ? context.underlyingSymbols
    : [];
  return symbols.some((symbol) =>
    HYDROMANCER_CRYPTO_UNDERLYINGS.has(
      String(symbol ?? "")
        .trim()
        .toUpperCase(),
    ),
  );
}

export function isCryptoUpDownBinaryContext(
  context: BinaryOutcomeDisplayContext | null | undefined,
): boolean {
  if (!context) return false;

  if (
    context.provider === "hydromancer" &&
    hasHydromancerCryptoUnderlying(context)
  ) {
    return true;
  }

  const keyCandidates = [context.eventKey, context.marketKey, context.slug];
  for (const candidate of keyCandidates) {
    const value = String(candidate ?? "").trim();
    if (value && isCryptoSlotSlug(value)) return true;
  }

  return (
    isCryptoUpDownText(context.title) || isCryptoUpDownText(context.question)
  );
}

function formatWithCase(
  label: string,
  casing: BinaryOutcomeDisplayCase,
): string {
  if (casing === "upper") return label.toUpperCase();
  if (casing === "lower") return label.toLowerCase();
  return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
}

function inferDisplayCase(
  value: string,
  fallback: BinaryOutcomeDisplayCase,
): BinaryOutcomeDisplayCase {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed))
    return "upper";
  if (trimmed === trimmed.toLowerCase() && /[a-z]/.test(trimmed))
    return "lower";
  return "title";
}

export function getBinarySideDisplayLabel(
  side: BinarySide,
  context: BinaryOutcomeDisplayContext | null | undefined,
  casing: BinaryOutcomeDisplayCase = "title",
): string {
  const cryptoUpDown = isCryptoUpDownBinaryContext(context);
  const base = cryptoUpDown
    ? side === "YES"
      ? "up"
      : "down"
    : side === "YES"
      ? "yes"
      : "no";
  return formatWithCase(base, casing);
}

function parseGenericBinarySide(value: string): BinarySide | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === "yes" || normalized === "y") return "YES";
  if (normalized === "no" || normalized === "n") return "NO";
  return null;
}

export function remapGenericBinaryOutcomeLabel(
  label: string | null | undefined,
  context: BinaryOutcomeDisplayContext | null | undefined,
  fallbackCase: BinaryOutcomeDisplayCase = "title",
): string {
  const raw = String(label ?? "");
  const side = parseGenericBinarySide(raw);
  if (!side) return raw;
  return getBinarySideDisplayLabel(
    side,
    context,
    inferDisplayCase(raw, fallbackCase),
  );
}

/**
 * Winner-style binary labels are verbose ("Will the France win the 2026 Men's
 * World Cup?", "Will Kimi Antonelli be the 2026 F1 Drivers' Champion?", or the
 * already-de-"Will"ed row form "Kimi Antonelli be the 2026 F1 Drivers' Champion").
 * Strip the "[Will [the]] … win / be the …" scaffolding down to the subject
 * ("France" / "Kimi Antonelli"). The leading "Will" is optional so it works on
 * both the panel header question and the market-list row label. Returns the
 * original text (trimmed) when it doesn't match, so other markets are untouched.
 * The "be the" anchor (not bare "be") avoids mangling "Will there be …" /
 * "Will X be above …".
 */
export function shortenBinaryWinnerQuestion(
  question: string | null | undefined,
): string | null {
  const text = String(question ?? "").trim();
  if (!text) return null;
  const match = text.match(
    /^(?:will\s+(?:the\s+)?)?(.+?)\s+(?:win\b|be\s+the\b)/i,
  );
  const subject = match?.[1]?.trim();
  return subject || text;
}
