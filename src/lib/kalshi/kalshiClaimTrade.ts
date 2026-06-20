/**
 * Optimistic Kalshi claim fills in React Query until DFlow onchain-trades indexes them.
 * Used for Activity history + FIFO PnL / Portfolio overview alignment.
 */

import type { QueryClient } from "@tanstack/react-query";
import type { DflowKalshiRedeemQuoteSnapshot } from "@/lib/kalshi/executeDflowKalshiRedeem";

export function extractKalshiTradeSignature(tr: unknown): string | null {
  if (!tr || typeof tr !== "object") return null;
  const o = tr as Record<string, unknown>;
  const sig = String(
    o.transactionSignature ?? o.transaction_signature ?? o.signature ?? "",
  ).trim();
  return sig || null;
}

/** First occurrence wins (prefers indexer row over duplicate optimistic). */
export function dedupeKalshiTradesBySignature(trades: unknown[]): unknown[] {
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const t of trades) {
    const s = extractKalshiTradeSignature(t);
    if (s) {
      if (seen.has(s)) continue;
      seen.add(s);
    }
    out.push(t);
  }
  return out;
}

type KalshiOnchainCache = {
  trades: unknown[];
  markets: unknown | null;
  chainRedeems?: Array<{
    signature: string;
    blockTimeMs: number | null;
    usdcHuman: number;
    outcomeMint: string | null;
    outcomeSharesHuman?: number | null;
  }>;
};

export function prependKalshiClaimToOnchainCache(
  queryClient: QueryClient,
  solanaAddress: string,
  record: Record<string, unknown>,
) {
  queryClient.setQueryData(
    ["kalshi-onchain-trades", solanaAddress],
    (old: KalshiOnchainCache | undefined) => {
      if (!old) {
        return {
          trades: [record],
          markets: null,
          chainRedeems: [],
        } satisfies KalshiOnchainCache;
      }
      return {
        ...old,
        trades: dedupeKalshiTradesBySignature([record, ...old.trades]),
        chainRedeems: old.chainRedeems ?? [],
      };
    },
  );
}

/**
 * Shape compatible with `parseKalshiVenueFill` / `mapKalshiTradesToActivityRows`
 * (outcome mint → USDC, sell side).
 */
export function buildKalshiClaimTradeRecord(input: {
  signature: string;
  createdAtMs: number;
  quote: DflowKalshiRedeemQuoteSnapshot;
  marketTicker: string | null;
}): Record<string, unknown> {
  const inAmt = Number(input.quote.inAmount);
  let outStr = String(input.quote.outAmount ?? "").trim();
  if (!outStr || !Number.isFinite(Number(outStr)) || Number(outStr) <= 0) {
    outStr = "0";
  }
  const outAmt = Number(outStr);
  return {
    transactionSignature: input.signature,
    transaction_signature: input.signature,
    signature: input.signature,
    createdAt: input.createdAtMs,
    created_at: input.createdAtMs,
    timestamp: input.createdAtMs,
    inputMint: input.quote.inputMint,
    outputMint: input.quote.outputMint,
    inputAmount: Number.isFinite(inAmt) ? inAmt : input.quote.inAmount,
    outputAmount: Number.isFinite(outAmt) ? outAmt : outStr,
    input_amount: Number.isFinite(inAmt) ? inAmt : input.quote.inAmount,
    output_amount: Number.isFinite(outAmt) ? outAmt : outStr,
    marketTicker: input.marketTicker ?? undefined,
    market_ticker: input.marketTicker ?? undefined,
    kalshiActivityKind: "claim",
  };
}
