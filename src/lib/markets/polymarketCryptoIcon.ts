// Maps a crypto ticker symbol to the canonical Polymarket S3 image URL.
// These are the icons Polymarket uses on its own "<COIN> Up or Down" markets,
// so reusing them keeps Hyperliquid (and any other venue lacking image_url)
// visually consistent with Polymarket.
const POLYMARKET_CRYPTO_ICON: Record<string, string> = {
  BTC: "https://polymarket-upload.s3.us-east-2.amazonaws.com/BTC+fullsize.png",
  ETH: "https://polymarket-upload.s3.us-east-2.amazonaws.com/ETH+fullsize.jpg",
  SOL: "https://polymarket-upload.s3.us-east-2.amazonaws.com/SOL+fullsize.png",
  XRP: "https://polymarket-upload.s3.us-east-2.amazonaws.com/XRP-logo.png",
  DOGE: "https://polymarket-upload.s3.us-east-2.amazonaws.com/dogecoin-9ae840dfa3.png",
  HYPE: "https://polymarket-upload.s3.us-east-2.amazonaws.com/hyperliquid-16f0eafaeb.png",
  BNB: "https://polymarket-upload.s3.us-east-2.amazonaws.com/bnb%20logo-247a9f7a39.png",
};

const QUOTE_SUFFIXES = ["USDT", "USDC", "USD", "PERP"];

function normalizeSymbol(value: string | null | undefined): string {
  let s = String(value ?? "")
    .trim()
    .toUpperCase();
  if (!s) return "";
  const colon = s.lastIndexOf(":");
  if (colon >= 0 && colon < s.length - 1) s = s.slice(colon + 1);
  const slash = s.indexOf("/");
  if (slash > 0) s = s.slice(0, slash);
  s = s.replace(/[^A-Z0-9]/g, "");
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of QUOTE_SUFFIXES) {
      if (s.length > suffix.length + 1 && s.endsWith(suffix)) {
        s = s.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return s;
}

export function polymarketCryptoIconUrl(
  symbol: string | null | undefined,
): string | null {
  const base = normalizeSymbol(symbol);
  if (!base) return null;
  return POLYMARKET_CRYPTO_ICON[base] ?? null;
}

export function polymarketCryptoIconUrlFromSymbols(
  symbols: ReadonlyArray<string | null | undefined> | null | undefined,
): string | null {
  if (!Array.isArray(symbols)) return null;
  for (const symbol of symbols) {
    const url = polymarketCryptoIconUrl(symbol);
    if (url) return url;
  }
  return null;
}

const SUPPORTED_TICKER_RE = new RegExp(
  `\\b(${Object.keys(POLYMARKET_CRYPTO_ICON).join("|")})\\b`,
  "i",
);

// Pulls the first supported ticker out of arbitrary text (e.g. a market title
// like "BTC above $78,213 on May 3, 2026"). Used as a final-line fallback
// when no structured underlying symbol is available on the cluster.
export function polymarketCryptoIconUrlFromText(
  ...texts: Array<string | null | undefined>
): string | null {
  for (const text of texts) {
    if (!text) continue;
    const match = String(text).match(SUPPORTED_TICKER_RE);
    if (match && match[1]) {
      const url = polymarketCryptoIconUrl(match[1]);
      if (url) return url;
    }
  }
  return null;
}
