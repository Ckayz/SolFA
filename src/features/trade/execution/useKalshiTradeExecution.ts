"use client";

import { useToken } from "@privy-io/react-auth";
import { MOCK_TRADING, useMockTrading } from "@/lib/mock/mockTrading";
import { useCallback, useMemo, useRef, useState } from "react";
import { useDflowBalances } from "@/hooks/useDflowBalances";
import { useWallet } from "@/providers/WalletContext";
import { createKalshiExecutionAdapter } from "./adapters/kalshi";
import type {
  TradeExecutionResult,
  TradeInstrumentRef,
  TradeOrderSide,
} from "./types";

const DEFAULT_SETTLEMENT_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type KalshiTradeStatus = "idle" | "submitting" | "success" | "error";

export type KalshiTradeRequest = {
  /** Kalshi MARKET TICKER (e.g. KXWCGAME-26JUN25ECUGER-ECU). */
  ticker: string;
  side: "YES" | "NO";
  orderSide: TradeOrderSide;
  /** dflow YES mint, when already known (usually null for public-API fixtures). */
  yesTokenId?: string | null;
  /** dflow NO mint, when already known. */
  noTokenId?: string | null;
  /** Settlement (USDC) mint override. Defaults to Solana USDC. */
  settlementMint?: string | null;
  /** USD to spend (BUY). Mutually exclusive with `shares`. */
  amountUsd?: number | null;
  /** Outcome shares to trade (SELL, or whole-share BUY). */
  shares?: number | null;
  /** Limit price in cents (1-99). Optional — market order when omitted. */
  limitPriceCents?: number | null;
  /** Display price in cents for tracking/quote context. */
  priceCents?: number | null;
  /** Context keys for backend order tracking. */
  eventKey?: string;
  marketKey?: string;
  optionKey?: string;
  optionLabel?: string;
  /** Outcome shares already held (used for SELL reconciliation). */
  availableShares?: number | null;
  availableCashUsd?: number | null;
};

export type UseKalshiTradeExecution = {
  status: KalshiTradeStatus;
  isSubmitting: boolean;
  signature: string | null;
  error: string | null;
  errorCode: string | null;
  submissionId: string | null;
  submit: (request: KalshiTradeRequest) => Promise<TradeExecutionResult>;
  reset: () => void;
};

/**
 * Minimal Kalshi-only dflow order hook. Resolves dflow mints for a Kalshi
 * ticker at trade time (via the backend `/api/kalshi/markets/batch`), gets a
 * quote, creates the order, signs the returned tx with the Solana wallet,
 * submits it, and tracks the order. Wraps the real Kalshi execution adapter so
 * all the dflow/SOL-fee/route-not-found handling is reused verbatim.
 */
export function useKalshiTradeExecution(): UseKalshiTradeExecution {
  const { solanaAddress, solanaConnection, signSolanaTransaction } =
    useWallet();
  const { getAccessToken } = useToken();
  const { byMint } = useDflowBalances();
  const applyBuy = useMockTrading((s) => s.applyBuy);
  const applySell = useMockTrading((s) => s.applySell);

  const [status, setStatus] = useState<KalshiTradeStatus>("idle");
  const [signature, setSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [submissionId, setSubmissionId] = useState<string | null>(null);

  // Keep a live ref to the balance map so getMintDecimals reads fresh decimals
  // without re-creating the adapter on every balance tick.
  const byMintRef = useRef(byMint);
  byMintRef.current = byMint;

  const getMintDecimals = useCallback((mint: string): number | null => {
    const row = byMintRef.current.get(mint);
    return row?.decimals ?? null;
  }, []);

  const adapter = useMemo(
    () =>
      createKalshiExecutionAdapter({
        connection: solanaConnection,
        publicKeyBase58: solanaAddress,
        signTransaction: signSolanaTransaction,
        getMintDecimals,
        getAccessToken: async () => {
          try {
            return await getAccessToken();
          } catch {
            return null;
          }
        },
      }),
    [
      solanaConnection,
      solanaAddress,
      signSolanaTransaction,
      getMintDecimals,
      getAccessToken,
    ],
  );

  const reset = useCallback(() => {
    setStatus("idle");
    setSignature(null);
    setError(null);
    setErrorCode(null);
    setSubmissionId(null);
  }, []);

  const submit = useCallback(
    async (request: KalshiTradeRequest): Promise<TradeExecutionResult> => {
      setStatus("submitting");
      setError(null);
      setErrorCode(null);
      setSignature(null);
      setSubmissionId(null);

      // DEMO MODE: simulate a fill (the real dflow order path is blocked by the
      // backend Privy mismatch). Updates the mock balance + positions.
      if (MOCK_TRADING) {
        await new Promise((r) => setTimeout(r, 1100));
        const cents = request.limitPriceCents ?? request.priceCents ?? 0;
        const id = `mock-${Date.now()}`;
        if (request.orderSide === "BUY") {
          const cost = Number(request.amountUsd ?? 0);
          const shares = cents > 0 ? cost / (cents / 100) : 0;
          applyBuy({
            ticker: request.ticker,
            outcomeLabel: request.optionLabel ?? request.side,
            matchup: request.optionLabel ?? request.ticker,
            side: request.side,
            shares: Math.round(shares * 100) / 100,
            avgCents: cents,
            costUsd: Math.round(cost * 100) / 100,
          });
        } else {
          const shares = Number(request.shares ?? 0);
          applySell(Math.round(((shares * cents) / 100) * 100) / 100);
        }
        setStatus("success");
        setSignature(id);
        setSubmissionId(id);
        return {
          ok: true,
          orderId: id,
          message: "Demo order filled",
          submissionId: id,
        };
      }

      const settlementMint = request.settlementMint ?? DEFAULT_SETTLEMENT_MINT;
      // Prefer a pre-resolved dflow mint when present; otherwise the adapter
      // resolves it from the ticker at execute time via the backend batch call.
      const tokenId =
        request.side === "YES"
          ? (request.yesTokenId ?? null)
          : (request.noTokenId ?? null);

      const instrument: TradeInstrumentRef = {
        instrumentKey: request.ticker,
        provider: "kalshi",
        side: request.side,
        ticker: request.ticker,
        tokenId,
        settlementMint,
        marketKey: request.marketKey ?? request.ticker,
        optionKey: request.optionKey ?? request.ticker,
      };

      const priceCents =
        request.limitPriceCents ?? request.priceCents ?? 0;

      const result = await adapter.execute({
        eventKey: request.eventKey ?? request.ticker,
        provider: "kalshi",
        marketKey: request.marketKey ?? request.ticker,
        optionKey: request.optionKey ?? request.ticker,
        optionLabel: request.optionLabel ?? request.side,
        side: request.side,
        orderSide: request.orderSide,
        // SolFA panel issues market orders; limit support is wired via
        // limitPriceCents on the request but the dflow adapter executes at the
        // quoted route. Keep orderType "market" so the backend quote path runs.
        orderType: "market",
        shares: Number(request.shares ?? 0),
        amountUsd: Number(request.amountUsd ?? 0),
        availableShares: request.availableShares ?? null,
        availableCashUsd: request.availableCashUsd ?? null,
        priceCents,
        limitPriceCents: request.limitPriceCents ?? null,
        instrument,
      });

      if (result.ok) {
        setStatus("success");
        setSignature(result.orderId ?? null);
        setSubmissionId(result.submissionId ?? null);
      } else {
        setStatus("error");
        setError(result.error);
        setErrorCode(result.code);
        setSubmissionId(result.submissionId ?? null);
      }

      return result;
    },
    [adapter, applyBuy, applySell],
  );

  return {
    status,
    isSubmitting: status === "submitting",
    signature,
    error,
    errorCode,
    submissionId,
    submit,
    reset,
  };
}
