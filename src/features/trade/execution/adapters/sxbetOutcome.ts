// SX Bet outcome mapping — the single source of truth for translating the
// canonical YES/NO trade side into SX's `isTakerBettingOutcomeOne` boolean.
//
// ── Why this is load-bearing ────────────────────────────────────────────────
// A taker fill bets REAL money on a specific outcome side. If YES/NO maps to
// the wrong SX outcome, the user backs the opposite team. So the mapping is
// derived from the real data path, not guessed.
//
// ── The data path (verified against markets_unified + the FE adapter) ───────
// 1. predictefy-backend/src/sxbet/sxbet.conversions.ts is the read-side
//    convention:
//      • a TAKER betting OUTCOME ONE hits the `outcomeOne` book side;
//      • `outcomeOnePrice` / `outcomeTwoPrice` are the two displayed taker
//        prices (best price to back outcomeOne / outcomeTwo respectively).
//
// 2. In MongoDB `markets_unified`, each SX market is exploded into TWO
//    per-outcome "side" docs, one per outcome:
//        _id:  sxbet:<hash>:outcomeOne   sx_outcome_side: "outcomeOne"
//        _id:  sxbet:<hash>:outcomeTwo   sx_outcome_side: "outcomeTwo"
//    Each side doc is a *binary Yes/No* market: outcomes_json = ["Yes","No"],
//    and `yes_price` is the price to BACK that doc's outcome side
//    (i.e. the outcomeOne doc's yes_price === outcomeOnePrice; the outcomeTwo
//    doc's yes_price === outcomeTwoPrice — verified live: a real market's two
//    side docs carried complementary prices, e.g. 0.09375 + 0.9375).
//
// 3. The FE adapter (features/trade/adapters/adapt.ts → buildSxbetMarket) reads
//    each side doc and seeds a binary Yes/No book whose `marketId` keeps the
//    suffixed id `<hash>:outcomeOne|outcomeTwo`. The YES option (order 0) backs
//    THIS doc's outcome; the NO option (order 1) backs the complement.
//
// ── The resulting mapping ───────────────────────────────────────────────────
//    side === "YES"  → back this doc's outcome side
//                      → isTakerBettingOutcomeOne = (outcomeSide === "outcomeOne")
//    side === "NO"   → back the complementary outcome side
//                      → isTakerBettingOutcomeOne = (outcomeSide === "outcomeTwo")
//
// The fill's `market` field must be the BARE hash (the suffix stripped); the
// outcome side is the ONLY place the FE carries which SX outcome a doc is, so
// we recover both from the suffixed marketId via splitSxMarketId().

export type SxOutcomeSide = "outcomeOne" | "outcomeTwo";

export type SplitSxMarketId = {
  /** Bare SX marketHash (bytes32) used as the fill `market`. */
  marketHash: string;
  /** Which SX outcome this option/doc represents. */
  outcomeSide: SxOutcomeSide;
};

const MARKET_HASH_RE = /^0x[0-9a-fA-F]{64}$/;

/**
 * Split a canonical SX option id (`<hash>:outcomeOne|outcomeTwo`) into the bare
 * marketHash + the outcome side. Returns null when the id is not a recognizable
 * SX per-outcome id (e.g. a bare hash with no suffix, or malformed input) so
 * callers fail closed rather than send a bad `market`.
 */
export function splitSxMarketId(
  rawMarketId: string | null | undefined,
): SplitSxMarketId | null {
  if (!rawMarketId) return null;
  // Tolerate an accidental `sxbet:` prefix; the canonical marketId does not
  // carry it, but the _id does — be defensive.
  const withoutProvider = rawMarketId.startsWith("sxbet:")
    ? rawMarketId.slice("sxbet:".length)
    : rawMarketId;

  const colon = withoutProvider.lastIndexOf(":");
  if (colon <= 0) return null;

  const marketHash = withoutProvider.slice(0, colon);
  const sideRaw = withoutProvider.slice(colon + 1);
  if (!MARKET_HASH_RE.test(marketHash)) return null;
  if (sideRaw !== "outcomeOne" && sideRaw !== "outcomeTwo") return null;

  return { marketHash, outcomeSide: sideRaw };
}

/**
 * Resolve SX's `isTakerBettingOutcomeOne` for the option the user is trading.
 * See the file header for the full derivation. YES backs the option's own
 * outcome side; NO backs the complement.
 */
export function resolveSxOutcomeOne(args: {
  outcomeSide: SxOutcomeSide;
  side: "YES" | "NO";
}): boolean {
  const backsThisOutcome = args.side === "YES";
  const thisOutcomeIsOne = args.outcomeSide === "outcomeOne";
  // YES → back this outcome (true iff this doc IS outcomeOne).
  // NO  → back the other outcome (true iff this doc is outcomeTwo, i.e. the
  //        complement is outcomeOne).
  return backsThisOutcome ? thisOutcomeIsOne : !thisOutcomeIsOne;
}
