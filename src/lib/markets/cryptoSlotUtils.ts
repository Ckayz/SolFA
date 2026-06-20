/**
 * Shared pure utilities for parsing crypto up-or-down time-slot markets.
 * Extracted from `src/app/api/live-markets/route.ts` so both server routes
 * and client code can reuse them without importing Node-only modules.
 */

export type IntervalKey = string;

export const CRYPTO_TOKEN_REGISTRY = {
  btc: {
    label: "Bitcoin",
    aliases: ["btc", "bitcoin"],
    binanceSymbol: "BTCUSDT",
    subcategoryKey: "bitcoin",
    icon: "CurrencyBitcoin",
  },
  eth: {
    label: "Ethereum",
    aliases: ["eth", "ethereum"],
    binanceSymbol: "ETHUSDT",
    subcategoryKey: "ethereum",
    icon: "Token",
  },
  xrp: {
    label: "XRP",
    aliases: ["xrp", "ripple"],
    binanceSymbol: "XRPUSDT",
    subcategoryKey: "xrp",
    icon: "Token",
  },
  sol: {
    label: "Solana",
    aliases: ["sol", "solana"],
    binanceSymbol: "SOLUSDT",
    subcategoryKey: "solana",
    icon: "Token",
  },
  doge: {
    label: "Dogecoin",
    aliases: ["doge", "dogecoin"],
    binanceSymbol: "DOGEUSDT",
    subcategoryKey: "dogecoin",
    icon: "Token",
  },
  bnb: {
    label: "BNB",
    aliases: ["bnb", "binancecoin", "binance-coin"],
    binanceSymbol: "BNBUSDT",
    subcategoryKey: "bnb",
    icon: "Token",
  },
  hype: {
    label: "Hyperliquid",
    aliases: ["hype", "hyperliquid"],
    binanceSymbol: "HYPEUSDT",
    subcategoryKey: "hyperliquid",
    icon: "Token",
  },
} as const;

export type TokenKey = keyof typeof CRYPTO_TOKEN_REGISTRY;

export const CRYPTO_TOKEN_KEYS = Object.keys(
  CRYPTO_TOKEN_REGISTRY,
) as TokenKey[];

type TokenRegistryEntry = (typeof CRYPTO_TOKEN_REGISTRY)[TokenKey];

const INTERVAL_SLUG_RE = /-up(?:-or-)?down-([0-9]+[mhd])-/i;
const INTERVAL_TEXT_RE =
  /\b(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)\b/i;

function compactToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeInterval(input: string): IntervalKey | null {
  const raw = String(input ?? "")
    .trim()
    .toLowerCase();
  if (!raw) return null;

  if (raw === "hourly") return "1h";
  if (raw === "daily") return "1d";

  const compact = raw.replace(/\s+/g, "");
  let match = compact.match(
    /^(\d+)(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/i,
  );
  if (!match) {
    match = raw.match(INTERVAL_TEXT_RE);
  }
  if (!match?.[1] || !match[2]) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = match[2].toLowerCase();
  if (unit.startsWith("h") && amount === 24) return "1d";
  if (unit.startsWith("h")) return `${amount}h`;
  if (unit.startsWith("d")) return `${amount}d`;
  return `${amount}m`;
}

export function intervalToMinutes(interval: string): number | null {
  const normalized = normalizeInterval(interval);
  if (!normalized) return null;
  const match = normalized.match(/^(\d+)([mhd])$/i);
  if (!match?.[1] || !match[2]) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = match[2].toLowerCase();
  if (unit === "h") return amount * 60;
  if (unit === "d") return amount * 24 * 60;
  return amount;
}

export function intervalSortValue(interval: string): number {
  return intervalToMinutes(interval) ?? Number.MAX_SAFE_INTEGER;
}

export function formatIntervalLabel(
  interval: string,
  style: "long" | "short" = "long",
): string {
  const normalized = normalizeInterval(interval);
  if (!normalized) return String(interval ?? "").trim();
  const match = normalized.match(/^(\d+)([mhd])$/i);
  if (!match?.[1] || !match[2]) return normalized;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (style === "short") {
    if (unit === "h") return `${amount} ${amount === 1 ? "hr" : "hrs"}`;
    if (unit === "d") return amount === 1 ? "24 hr" : `${amount} days`;
    return `${amount} min`;
  }

  if (unit === "h") return `${amount} Hour${amount === 1 ? "" : "s"}`;
  if (unit === "d") return amount === 1 ? "24 Hours" : `${amount} Days`;
  return `${amount} Minute${amount === 1 ? "" : "s"}`;
}

export function isCryptoSlotSlug(value: string): boolean {
  return INTERVAL_SLUG_RE.test(String(value ?? "").trim());
}

const TOKEN_ALIAS_ENTRIES: Array<{
  token: TokenKey;
  entry: TokenRegistryEntry;
  compactAliases: string[];
  slugAliases: string[];
  upDownPattern: RegExp;
}> = CRYPTO_TOKEN_KEYS.map((token) => {
  const entry = CRYPTO_TOKEN_REGISTRY[token];
  return {
    token,
    entry,
    compactAliases: entry.aliases.map(compactToken),
    slugAliases: entry.aliases.map((alias) => alias.toLowerCase()),
    upDownPattern: new RegExp(
      `\\b(?:${entry.aliases.map(escapeRegex).join("|")})\\b\\s+up\\s+or\\s+down\\b`,
      "i",
    ),
  };
});

export function normalizeToken(input: string): TokenKey | null {
  const compact = compactToken(input);
  if (!compact) return null;

  for (const entry of TOKEN_ALIAS_ENTRIES) {
    if (entry.compactAliases.includes(compact)) return entry.token;
  }

  return null;
}

export function parseTokenFromUpDownText(text: string): TokenKey | null {
  const source = String(text ?? "");
  for (const entry of TOKEN_ALIAS_ENTRIES) {
    if (entry.upDownPattern.test(source)) return entry.token;
  }
  return null;
}

export function getTokenLabel(token: TokenKey): string {
  return CRYPTO_TOKEN_REGISTRY[token].label;
}

export function getTokenBinanceSymbol(token: TokenKey): string {
  return CRYPTO_TOKEN_REGISTRY[token].binanceSymbol;
}

export function getTokenSubcategoryKey(token: TokenKey): string {
  return CRYPTO_TOKEN_REGISTRY[token].subcategoryKey;
}

export function getTokenIcon(token: TokenKey): string {
  return CRYPTO_TOKEN_REGISTRY[token].icon;
}

export function getTokenRank(token: TokenKey): number {
  const index = CRYPTO_TOKEN_KEYS.indexOf(token);
  return index >= 0 ? index : CRYPTO_TOKEN_KEYS.length;
}

export function parseTokenFromMarket(
  market: Record<string, unknown>,
): TokenKey | null {
  const slug = String(market.slug ?? "").toLowerCase();
  for (const entry of TOKEN_ALIAS_ENTRIES) {
    if (
      entry.slugAliases.some(
        (alias) =>
          slug.includes(`${alias}-updown-`) ||
          slug.includes(`${alias}-up-or-down-`),
      )
    ) {
      return entry.token;
    }
  }

  const question = String(market.question ?? "");
  return parseTokenFromUpDownText(question);
}

export function parseIntervalFromMarket(
  market: Record<string, unknown>,
): IntervalKey | null {
  const slug = String(market.slug ?? "").toLowerCase();
  const slugMatch = slug.match(INTERVAL_SLUG_RE);
  if (slugMatch?.[1]) return normalizeInterval(slugMatch[1]);

  const events = Array.isArray(market.events) ? market.events : [];
  for (const event of events) {
    const series = Array.isArray(event?.series) ? event.series : [];
    for (const s of series) {
      const recurrence = normalizeInterval(String(s?.recurrence ?? ""));
      if (recurrence) return recurrence;
    }
  }

  const question = String(market.question ?? "").toLowerCase();
  const questionMatch = question.match(INTERVAL_TEXT_RE);
  if (questionMatch?.[0]) return normalizeInterval(questionMatch[0]);
  if (question.includes("hourly")) return "1h";
  if (question.includes("daily")) return "1d";

  return null;
}

export function isUpDownMarket(market: Record<string, unknown>): boolean {
  const question = String(market.question ?? "").toLowerCase();
  const slug = String(market.slug ?? "").toLowerCase();
  return (
    question.includes("up or down") ||
    slug.includes("updown") ||
    slug.includes("up-or-down")
  );
}

export function parseBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  if (typeof value === "string") {
    const s = value.trim().toLowerCase();
    if (!s) return null;
    if (s === "true" || s === "1" || s === "yes") return true;
    if (s === "false" || s === "0" || s === "no") return false;
  }
  return null;
}

export function boolOr(value: boolean | null, fallback: boolean): boolean {
  return value === null ? fallback : value;
}

export function isLiveMarket(market: Record<string, unknown>): boolean {
  const active = boolOr(parseBool(market.active), true);
  const closed = boolOr(parseBool(market.closed), false);
  const archived = boolOr(parseBool(market.archived), false);
  return active && !closed && !archived;
}

export function parseEndDate(market: Record<string, unknown>): string {
  return (
    String(market.endDate ?? "") ||
    String(market.enddate ?? "") ||
    String(market.end_date ?? "") ||
    String(market.closeTime ?? "") ||
    String(market.close_time ?? "") ||
    String(market.resolutionDate ?? "") ||
    ""
  );
}

export function parseTimeMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1_000_000_000_000 ? value : value * 1000;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    if (/^\d+(\.\d+)?$/.test(text)) {
      const n = Number(text);
      if (Number.isFinite(n)) return n > 1_000_000_000_000 ? n : n * 1000;
    }
    const parsed = Date.parse(text);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}
