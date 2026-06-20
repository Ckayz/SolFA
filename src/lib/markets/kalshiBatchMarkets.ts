/**
 * Shared parsing for DFlow /api/v1/markets/batch Kalshi payloads (used by Header,
 * portfolio activity, and trade tooling).
 */

function toNum(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clampProb01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function normalizePriceToProb(value: unknown): number | null {
  const n = toNum(value);
  if (n == null) return null;
  if (n >= 0 && n <= 1) return n;
  if (n > 1 && n <= 100) return n / 100;
  if (n > 100 && n <= 10_000) return n / 10_000;
  return null;
}

function readMarketYesProb(row: Record<string, unknown>): number | null {
  const direct =
    normalizePriceToProb(row.lastPrice) ??
    normalizePriceToProb(row.last_price) ??
    normalizePriceToProb(row.yesLastPrice) ??
    normalizePriceToProb(row.yes_last_price) ??
    normalizePriceToProb(row.yesPrice) ??
    normalizePriceToProb(row.yes_price);
  return direct == null ? null : clampProb01(direct);
}

/**
 * DFlow / Kalshi batch rows often expose prices as dollars (0–1), cents (0–100),
 * or bid/ask — not only `lastPrice`. Used for portfolio value + price column.
 */
function readKalshiYesProbability01(
  row: Record<string, unknown>,
): number | null {
  const fromLast = readMarketYesProb(row);
  if (fromLast != null) return fromLast;

  const ld = toNum(
    row.last_price_dollars ??
      row.lastPriceDollars ??
      row.dflow_last_price ??
      row.dflowLastPrice,
  );
  if (ld != null) {
    const p = normalizePriceToProb(ld);
    if (p != null) return clampProb01(p);
  }

  const yesAsk = toNum(
    row.yes_ask_dollars ?? row.yesAskDollars ?? row.yes_ask ?? row.yesAsk,
  );
  const yesBid = toNum(
    row.yes_bid_dollars ?? row.yesBidDollars ?? row.yes_bid ?? row.yesBid,
  );
  const yAP = yesAsk != null ? normalizePriceToProb(yesAsk) : null;
  const yBP = yesBid != null ? normalizePriceToProb(yesBid) : null;
  if (yAP != null && yBP != null) return clampProb01((yAP + yBP) / 2);
  if (yAP != null) return clampProb01(yAP);
  if (yBP != null) return clampProb01(yBP);

  return null;
}

/** Read one side's on-chain ask (0–1) from a DFlow batch row, or null if none. */
function readSideAskRaw(
  row: Record<string, unknown>,
  side: "YES" | "NO",
): number | null {
  const raw =
    side === "YES"
      ? (row.yes_ask_dollars ?? row.yesAskDollars ?? row.yes_ask ?? row.yesAsk)
      : (row.no_ask_dollars ?? row.noAskDollars ?? row.no_ask ?? row.noAsk);
  // Guard null/undefined explicitly: `Number(null)` is 0, which would otherwise
  // misread a missing ask as an ask of 0.
  if (raw == null) return null;
  const ask = toNum(raw);
  return ask == null ? null : normalizePriceToProb(ask);
}

/**
 * DFlow on-chain ask price (0–1) for the given side, or null when there is no
 * ask (i.e. nothing to fill a BUY on that side → DFlow would route_not_found).
 * Checks the top-level market then its `accounts` entries.
 */
export function readKalshiSideAsk(
  market: Record<string, unknown>,
  side: "YES" | "NO",
): number | null {
  const direct = readSideAskRaw(market, side);
  if (direct != null) return direct;

  const accounts =
    market.accounts && typeof market.accounts === "object"
      ? (market.accounts as Record<string, unknown>)
      : null;
  if (!accounts) return null;
  for (const value of Object.values(accounts)) {
    if (!value || typeof value !== "object") continue;
    const ask = readSideAskRaw(value as Record<string, unknown>, side);
    if (ask != null) return ask;
  }
  return null;
}

export function readMintValueProbMapFromMarkets(
  markets: unknown,
): Map<string, number> {
  const map = new Map<string, number>();
  const rows = Array.isArray(markets) ? markets : [];

  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const market = entry as Record<string, unknown>;
    const marketYesProb =
      readKalshiYesProbability01(market) ?? readMarketYesProb(market);

    const directYesMint = String(market.yesMint ?? market.yes_mint ?? "")
      .trim()
      .toLowerCase();
    const directNoMint = String(market.noMint ?? market.no_mint ?? "")
      .trim()
      .toLowerCase();
    if (marketYesProb != null) {
      if (directYesMint) map.set(directYesMint, marketYesProb);
      if (directNoMint) map.set(directNoMint, clampProb01(1 - marketYesProb));
    }

    const accounts =
      market.accounts && typeof market.accounts === "object"
        ? (market.accounts as Record<string, unknown>)
        : null;
    if (!accounts) continue;

    for (const value of Object.values(accounts)) {
      if (!value || typeof value !== "object") continue;
      const account = value as Record<string, unknown>;
      const yesMint = String(account.yesMint ?? account.yes_mint ?? "")
        .trim()
        .toLowerCase();
      const noMint = String(account.noMint ?? account.no_mint ?? "")
        .trim()
        .toLowerCase();
      const yesProbRaw =
        readKalshiYesProbability01(account) ??
        readMarketYesProb(account) ??
        readKalshiYesProbability01(market) ??
        marketYesProb ??
        normalizePriceToProb(account.yesPrice) ??
        normalizePriceToProb(account.yes_price);
      if (yesProbRaw == null) continue;
      const normalizedYesProb = clampProb01(yesProbRaw);
      if (yesMint) map.set(yesMint, normalizedYesProb);
      if (noMint) map.set(noMint, clampProb01(1 - normalizedYesProb));
    }
  }

  return map;
}

function matchMintSideInMarket(
  market: Record<string, unknown>,
  mintLower: string,
): "YES" | "NO" | null {
  const directYes = String(market.yesMint ?? market.yes_mint ?? "")
    .trim()
    .toLowerCase();
  const directNo = String(market.noMint ?? market.no_mint ?? "")
    .trim()
    .toLowerCase();
  if (directYes && directYes === mintLower) return "YES";
  if (directNo && directNo === mintLower) return "NO";

  const accounts =
    market.accounts && typeof market.accounts === "object"
      ? (market.accounts as Record<string, unknown>)
      : null;
  if (!accounts) return null;

  for (const value of Object.values(accounts)) {
    if (!value || typeof value !== "object") continue;
    const account = value as Record<string, unknown>;
    const yesMint = String(account.yesMint ?? account.yes_mint ?? "")
      .trim()
      .toLowerCase();
    const noMint = String(account.noMint ?? account.no_mint ?? "")
      .trim()
      .toLowerCase();
    if (yesMint && yesMint === mintLower) return "YES";
    if (noMint && noMint === mintLower) return "NO";
  }
  return null;
}

/** Full human-readable question / label for UI (prefer event-level title). */
export function pickKalshiPrimaryQuestionLabel(
  m: Record<string, unknown>,
): string {
  const eventTitle = String(m.event_title ?? m.eventTitle ?? "").trim();
  if (eventTitle) return eventTitle;
  return pickKalshiMarketTitle(m);
}

export function pickKalshiMarketTitle(m: Record<string, unknown>): string {
  const eventTitle = String(m.event_title ?? m.eventTitle ?? "").trim();
  const marketTitle = String(
    m.display_title ?? m.displayTitle ?? m.title ?? m.subtitle ?? "",
  ).trim();
  const ticker = String(m.ticker ?? "").trim();

  if (eventTitle && marketTitle && eventTitle !== marketTitle) {
    return `${eventTitle} · ${marketTitle}`;
  }
  if (marketTitle) return marketTitle;
  if (eventTitle) return eventTitle;
  if (ticker) return ticker;
  return "Kalshi";
}

function pickKalshiEventTicker(m: Record<string, unknown>): string {
  const et = String(
    m.event_ticker ??
      m.eventTicker ??
      m.event_event_ticker ??
      m.eventEventTicker ??
      "",
  ).trim();
  const ticker = String(m.ticker ?? "").trim();
  return et || ticker;
}

export function pickKalshiIcon(m: Record<string, unknown>): string | null {
  const raw = String(
    m.event_image_url ??
      m.eventImageUrl ??
      m.event_featured_image_url ??
      m.eventFeaturedImageUrl ??
      m.market_image_url ??
      m.marketImageUrl ??
      "",
  ).trim();
  return raw || null;
}

export type KalshiMintPortfolioMeta = {
  side: "YES" | "NO";
  eventTicker: string;
  marketTicker: string;
  marketTitle: string;
  outcomeDisplay: string;
  iconUrl: string | null;
};

/**
 * Maps outcome mint (lowercase) → market object, following DFlow's batch recipe
 * (index `accounts` yesMint/noMint + top-level mints).
 */
export function buildKalshiMintToMarketMap(
  markets: unknown,
): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  const rows = Array.isArray(markets) ? markets : [];

  const add = (mint: string, market: Record<string, unknown>) => {
    const k = mint.trim().toLowerCase();
    if (k) out.set(k, market);
  };

  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const market = entry as Record<string, unknown>;
    add(String(market.yesMint ?? market.yes_mint ?? ""), market);
    add(String(market.noMint ?? market.no_mint ?? ""), market);

    const accounts =
      market.accounts && typeof market.accounts === "object"
        ? (market.accounts as Record<string, unknown>)
        : null;
    if (!accounts) continue;
    for (const value of Object.values(accounts)) {
      if (!value || typeof value !== "object") continue;
      const account = value as Record<string, unknown>;
      add(String(account.yesMint ?? account.yes_mint ?? ""), market);
      add(String(account.noMint ?? account.no_mint ?? ""), market);
    }
  }
  return out;
}

/**
 * Resolve display metadata for a mint using a pre-built map (call once per batch response).
 */
export function findKalshiMintPortfolioMetaFromMap(
  byMint: Map<string, Record<string, unknown>>,
  mintLookup: string,
): KalshiMintPortfolioMeta | null {
  const mintLower = mintLookup.trim().toLowerCase();
  if (!mintLower) return null;

  const market = byMint.get(mintLower);
  if (!market) return null;

  const side = matchMintSideInMarket(market, mintLower);
  if (!side) return null;

  const marketTicker = String(market.ticker ?? "").trim();
  const eventTicker = pickKalshiEventTicker(market);
  const marketTitle = pickKalshiMarketTitle(market);
  const yesSub = String(
    market.yes_sub_title ?? market.yesSubTitle ?? "",
  ).trim();
  const noSub = String(market.no_sub_title ?? market.noSubTitle ?? "").trim();
  const outcomeDisplay = side === "YES" ? yesSub || "YES" : noSub || "NO";

  return {
    side,
    eventTicker,
    marketTicker,
    marketTitle,
    outcomeDisplay,
    iconUrl: pickKalshiIcon(market),
  };
}

/**
 * Locate the Kalshi market row and outcome side for a wallet mint (Token / Token-2022).
 * `mintLookup` may be canonical base58; matching is case-insensitive.
 */
export function findKalshiMintPortfolioMeta(
  markets: unknown,
  mintLookup: string,
): KalshiMintPortfolioMeta | null {
  return findKalshiMintPortfolioMetaFromMap(
    buildKalshiMintToMarketMap(markets),
    mintLookup,
  );
}
