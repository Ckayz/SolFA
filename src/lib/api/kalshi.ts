/**
 * Kalshi API endpoints (ported from predictefy). SolFA is Kalshi-only, so only
 * the routes the dflow order flow needs are wired here; every method hits the
 * backend `/api/kalshi/*` proxy via the shared ApiClient.
 */
import { api } from "./client";

export interface KalshiMarket {
  id: string;
  ticker: string;
  title: string;
  // Add more fields as needed
}

export interface KalshiOrderParams {
  inputMint: string;
  outputMint: string;
  amount: string;
  userPublicKey: string;
  slippageBps?: string;
  predictionMarketSlippageBps?: string;
  destinationWallet?: string;
  predictionMarketInitPayer?: string;
  // Order tracking fields
  marketTicker?: string;
  orderSide?: "BUY" | "SELL";
  orderType?: "limit" | "market";
  selectionSide?: "YES" | "NO";
  requestedPrice?: number;
  requestedShares?: number;
  requestedAmountUsd?: number;
}

export interface KalshiOrderResponse {
  transaction: string;
  lastValidBlockHeight: number;
  submissionId: string;
}

export interface KalshiOrderTrackingUpdate {
  eoaAddress: string;
  tracking: unknown;
  response?: unknown;
  terminal?: boolean;
}

export const kalshiApi = {
  /**
   * Get Kalshi markets
   */
  getMarkets: (params?: Record<string, unknown>) =>
    api.get<{ success: boolean; data: KalshiMarket[] }>(
      `/kalshi/markets${params ? api.buildQueryString(params) : ""}`,
    ),

  /**
   * Get single Kalshi market
   */
  getMarket: (marketId: string) =>
    api.get<{ success: boolean; data: KalshiMarket }>(
      `/kalshi/markets/${marketId}`,
    ),

  /**
   * Get market orderbook
   */
  getOrderbook: (marketId: string) =>
    api.get<{ success: boolean; data: unknown }>(
      `/kalshi/markets/${marketId}/orderbook`,
    ),

  /**
   * Get market trades
   */
  getTrades: (marketId: string, params?: Record<string, unknown>) =>
    api.get<{ success: boolean; data: unknown[] }>(
      `/kalshi/markets/${marketId}/trades${params ? api.buildQueryString(params) : ""}`,
    ),

  /**
   * Filter outcome mints
   */
  filterOutcomeMints: (addresses: string[]) =>
    api.post<unknown>("/kalshi/filter-outcome-mints", { addresses }),

  /**
   * Batch fetch markets — used to resolve dflow mints for a Kalshi ticker.
   */
  getMarketsBatch: (data: { tickers?: string[]; mints?: string[] }) =>
    api.post<Record<string, unknown>>("/kalshi/markets/batch", data),

  /**
   * Get order quote (GET)
   */
  getOrderQuote: (params: KalshiOrderParams) =>
    api.get<Record<string, unknown>>(
      `/kalshi/order${api.buildQueryString(params)}`,
    ),

  /**
   * Create order (POST)
   */
  createOrder: (data: KalshiOrderParams) =>
    api.post<KalshiOrderResponse>("/kalshi/order", data),

  /**
   * Update order tracking
   */
  updateOrderTracking: (data: {
    submissionId: string;
    walletAddress: string;
    orderSignature?: string;
    state?: string;
    terminalStatus?: string;
    terminalError?: string;
  }) =>
    api.post<{ ok: boolean; submissionId: string; status: string }>(
      "/kalshi/order-tracking",
      data,
    ),

  /**
   * Send Solana transaction
   */
  sendTransaction: (data: {
    transaction: string;
    blockhash?: string;
    lastValidBlockHeight?: number;
  }) =>
    api.post<{
      success: boolean;
      signature?: string;
      error?: string;
      logs?: string[];
    }>("/kalshi/send-transaction", data),
};
