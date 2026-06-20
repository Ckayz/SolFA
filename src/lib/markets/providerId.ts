export type KnownProviderId =
  | "polymarket"
  | "kalshi"
  | "opinion"
  | "predictfun"
  | "limitless"
  | "sxbet"
  | "gemini"
  | "myriad"
  | "hydromancer"
  | "matched";

function normalizeProviderToken(input: unknown): string {
  return String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function providerIdFromText(input: unknown): KnownProviderId | null {
  const token = normalizeProviderToken(input);
  if (!token) return null;

  if (token.startsWith("polymarket") || token === "poly") return "polymarket";
  if (token.startsWith("kalshi")) return "kalshi";
  if (token.startsWith("opinion")) return "opinion";
  if (token.startsWith("predictfun") || token.startsWith("predictdotfun"))
    return "predictfun";
  if (token.startsWith("limitless")) return "limitless";
  if (token.startsWith("sxbet")) return "sxbet";
  if (token.startsWith("gemini")) return "gemini";
  if (token.startsWith("myriad")) return "myriad";
  if (
    token.startsWith("hydromancer") ||
    token === "hip4" ||
    token.startsWith("hip4") ||
    token.startsWith("hyperliquid")
  )
    return "hydromancer";
  if (token.startsWith("matched")) return "matched";

  return null;
}

export function publicTradeProviderSegment(input: unknown): string | null {
  const provider = providerIdFromText(input);
  if (!provider || provider === "matched") return null;

  // Hydromancer is the API adapter. Hyperliquid is the venue users recognize.
  if (provider === "hydromancer") return "hyperliquid";
  return provider;
}
