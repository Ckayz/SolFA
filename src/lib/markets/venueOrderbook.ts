/**
 * Pure (no React, no path aliases) types + mapper for the market-data hub, so
 * the conversion logic is unit-testable under `tsx --test` without a browser.
 * The React hook in venueMarketStream.ts imports from here.
 */
export interface CanonicalBookLevel {
  /** Probability price in [0, 1]. */
  price: number;
  size: number;
}

export interface CanonicalBook {
  venue: string;
  market: string;
  bids: CanonicalBookLevel[];
  asks: CanonicalBookLevel[];
  timestamp: number;
}

export interface LiveOrderbookLevel {
  priceCents: number;
  size: number;
  totalUsd: number;
}

/** Structurally compatible with TradeOrderbookPanel's OrderbookResponse. */
export interface LiveOrderbook {
  provider: string;
  side: "yes" | "no";
  snapshot: {
    bids: LiveOrderbookLevel[];
    asks: LiveOrderbookLevel[];
    timestamp: number;
  };
  bestBidCents: number | null;
  bestAskCents: number | null;
  midCents: number | null;
  spreadCents: number | null;
  lastPriceCents: number | null;
  priceSource: "best_ask" | null;
}

function priceToCents(price: number): number {
  // 0.415 -> 41.5; keep one decimal like the REST orderbook path.
  return Math.round(price * 1000) / 10;
}

/**
 * Mirror a binary (YES/NO) book to the opposite outcome: swap bids/asks and
 * reflect each price p -> 1 - p. The hub publishes Kalshi's YES view, so this
 * derives the NO view (YES asks become NO bids, YES bids become NO asks). The
 * reflection also flips sort order, so the result stays bids-desc / asks-asc.
 */
export function mirrorBinaryBook(book: CanonicalBook): CanonicalBook {
  const flip = (l: CanonicalBookLevel): CanonicalBookLevel => ({
    price: Math.round((1 - l.price) * 1e4) / 1e4,
    size: l.size,
  });
  return {
    ...book,
    bids: book.asks.map(flip),
    asks: book.bids.map(flip),
  };
}

function toLevels(levels: CanonicalBookLevel[]): LiveOrderbookLevel[] {
  return levels.map((l) => ({
    priceCents: priceToCents(l.price),
    size: l.size,
    // Dollar value resting at this level (price is a 0..1 probability).
    totalUsd: l.price * l.size,
  }));
}

/**
 * Convert a hub CanonicalBook into the panel's OrderbookResponse-shaped object.
 * The book is already side-specific (Polymarket YES/NO are distinct token ids,
 * Hyperliquid outcome coins are distinct), so no binary mirroring is needed.
 * Bids/asks arrive pre-sorted from the backend (bids desc, asks asc).
 */
export function canonicalBookToOrderbook(
  book: CanonicalBook,
  provider: string,
  side: "yes" | "no",
): LiveOrderbook {
  const bids = toLevels(book.bids);
  const asks = toLevels(book.asks);
  const bestBidCents = bids.length > 0 ? bids[0].priceCents : null;
  const bestAskCents = asks.length > 0 ? asks[0].priceCents : null;
  const midCents =
    bestBidCents != null && bestAskCents != null
      ? Math.round(((bestBidCents + bestAskCents) / 2) * 10) / 10
      : null;
  const spreadCents =
    bestBidCents != null && bestAskCents != null
      ? Math.round((bestAskCents - bestBidCents) * 10) / 10
      : null;
  return {
    provider,
    side,
    snapshot: { bids, asks, timestamp: book.timestamp },
    bestBidCents,
    bestAskCents,
    midCents,
    spreadCents,
    lastPriceCents: midCents ?? bestBidCents ?? bestAskCents,
    priceSource: "best_ask",
  };
}
