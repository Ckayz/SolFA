import {
  type Connection,
  SendTransactionError,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  getExecutableInstrumentForSide,
  getProviderAvailability,
} from "@/features/trade/model";
import { api } from "@/lib/api/client";
import type {
  TradeExecutionAdapter,
  TradeExecutionCapability,
  TradeExecutionCapabilityInput,
  TradeExecutionIntent,
  TradeExecutionResult,
  TradeInstrumentRef,
} from "../types";
import { getJsonSafe, postWithAuth } from "./kalshiOrderRequest";

const DEFAULT_SETTLEMENT_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEFAULT_SLIPPAGE_BPS = 75;
const ASYNC_POLL_INTERVAL_MS = 900;
const ASYNC_POLL_ATTEMPTS = 120;
const KALSHI_FEE_BALANCE_ERROR =
  "Your USDC is available, but this Kalshi trade also needs SOL for Solana account rent and network fees. Keep about 0.03 SOL in your Kalshi Solana wallet and try again.";
const KALSHI_MARKET_SETUP_SOL_ERROR =
  "Your USDC is available, but this Kalshi market needs more SOL for first-time on-chain setup. Keep about 0.03 SOL in your Kalshi Solana wallet and try again.";
const KALSHI_ROUTE_NOT_FOUND_ERROR =
  "DFlow could not find a route for this Kalshi order. This can happen during Kalshi's Thursday 3:00-5:00 AM ET maintenance window, or when there is no route for this market right now. Try again after maintenance, or try a smaller order.";
const KALSHI_ROUTE_NOT_FOUND_MAINTENANCE_ERROR =
  "Kalshi is in its weekly maintenance window on Thursdays from 3:00-5:00 AM ET, so DFlow cannot route this order right now. Try again after 5:00 AM ET.";

type CreateKalshiExecutionAdapterArgs = {
  connection: Connection | null;
  publicKeyBase58: string | null;
  signTransaction:
    | ((
        tx: VersionedTransaction,
        options?: { showWalletUIs?: boolean },
      ) => Promise<VersionedTransaction>)
    | undefined;
  getMintDecimals: (mint: string) => number | null;
  // Privy access token getter — required because the NestJS backend's
  // /kalshi/order, /send-transaction, /order-tracking routes are guarded
  // by PrivyAuthGuard.
  getAccessToken?: () => Promise<string | null | undefined>;
};

type ResolvedKalshiMints = {
  outcomeMint: string | null;
  settlementMint: string | null;
};

function instrumentForInput(
  input: TradeExecutionCapabilityInput,
): TradeInstrumentRef | null {
  const ids = getExecutableInstrumentForSide({
    market: input.market,
    option: input.option,
    provider: "kalshi",
    side: input.side,
  });
  if (!ids || !input.market || !input.option) return null;

  return {
    ...ids,
    provider: "kalshi",
    side: input.side,
    marketKey: input.market.marketKey,
    optionKey: input.option.optionKey,
  };
}

function capabilityForInput(
  input: TradeExecutionCapabilityInput,
): TradeExecutionCapability {
  const availability = getProviderAvailability(input.market, "kalshi");
  const instrument = instrumentForInput(input);
  const isClosed = availability.state === "closed";

  if (input.orderType === "pro" || input.orderType === "scale") {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "provider_unsupported",
      reason:
        input.orderType === "scale"
          ? "Scale order type is not available on Kalshi."
          : "Pro order type is coming soon.",
      availabilityState: availability.state,
      requiresWallet: false,
      requiresSetup: false,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument,
    };
  }

  if (isClosed) {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "provider_closed",
      reason: availability.reason ?? "Kalshi market is closed.",
      availabilityState: availability.state,
      requiresWallet: false,
      requiresSetup: false,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument: null,
    };
  }

  if (!instrument) {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "missing_instrument",
      reason: "No executable Kalshi instrument for this side.",
      availabilityState: availability.state,
      requiresWallet: false,
      requiresSetup: false,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument: null,
    };
  }

  if (!instrument.tokenId && !instrument.ticker) {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "provider_unsupported",
      reason: "This Kalshi market is not enabled for trading yet.",
      availabilityState: availability.state,
      requiresWallet: false,
      requiresSetup: false,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument,
    };
  }

  if (!input.isSolanaWalletConnected) {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "wallet_required",
      reason: "Connect wallet to trade on Kalshi.",
      availabilityState: availability.state,
      requiresWallet: true,
      requiresSetup: false,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument,
    };
  }

  if (input.orderSide === "BUY" && input.isKalshiProofVerified !== true) {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "setup_required",
      reason:
        "Identity verification is required before buying this Kalshi market.",
      availabilityState: availability.state,
      requiresWallet: true,
      requiresSetup: true,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument,
    };
  }

  // Do not pre-block Kalshi orders on client SOL balance checks here.
  // DFlow/Solana execution should proceed and surface on-chain insufficiency at
  // signing/sending time. (The UI panel applies its own KALSHI_MIN_SOL guard.)

  // Proactively block a BUY when DFlow's on-chain book has no ask on this side
  // (route_not_found). Only blocks on a confirmed `false`; null/undefined =
  // unknown (loading/errored) → fail-open so a data hiccup never stops trading.
  if (input.orderSide === "BUY" && input.onchainAskAvailable === false) {
    return {
      provider: "kalshi",
      supported: true,
      canExecute: false,
      supportsMarket: true,
      supportsLimit: false,
      supportsPro: false,
      reasonCode: "no_onchain_liquidity",
      reason: "No on-chain liquidity to fill this buy right now.",
      availabilityState: availability.state,
      requiresWallet: false,
      requiresSetup: false,
      requiresDeposit: false,
      availableCashUsd: input.availableCashUsd,
      availableShares: input.availableShares,
      minimumOrderUsd: input.minimumOrderUsd,
      instrument,
    };
  }

  if (input.orderSide === "SELL") {
    if (input.availableShares != null && input.availableShares <= 0) {
      return {
        provider: "kalshi",
        supported: true,
        canExecute: false,
        supportsMarket: true,
        supportsLimit: false,
        supportsPro: false,
        reasonCode: "insufficient_shares",
        reason: "No shares available to sell.",
        availabilityState: availability.state,
        requiresWallet: false,
        requiresSetup: false,
        requiresDeposit: false,
        availableCashUsd: input.availableCashUsd,
        availableShares: input.availableShares,
        minimumOrderUsd: input.minimumOrderUsd,
        instrument,
      };
    }
  }

  return {
    provider: "kalshi",
    supported: true,
    canExecute: true,
    supportsMarket: true,
    supportsLimit: false,
    supportsPro: false,
    reasonCode: "ready",
    reason: null,
    availabilityState: availability.state,
    requiresWallet: false,
    requiresSetup: false,
    requiresDeposit: false,
    availableCashUsd: input.availableCashUsd,
    availableShares: input.availableShares,
    minimumOrderUsd: input.minimumOrderUsd,
    instrument,
  };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const decoded = atob(base64);
  const output = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i += 1) {
    output[i] = decoded.charCodeAt(i);
  }
  return output;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function toAtomicAmount(args: { value: number; decimals: number }): string {
  const scaled = Math.floor(args.value * 10 ** args.decimals);
  return String(Math.max(scaled, 0));
}

function atomicAmountToUiAmount(
  value: unknown,
  decimals: number,
): number | null {
  const raw = asNonEmptyString(value);
  if (!raw) return null;
  const atomic = Number(raw);
  const scale = 10 ** decimals;
  if (!Number.isFinite(atomic) || !Number.isFinite(scale) || scale <= 0) {
    return null;
  }
  return atomic / scale;
}

function shouldRetryWithRequote(message: string): boolean {
  const text = message.toLowerCase();
  return (
    text.includes("block height exceeded") ||
    text.includes("blockhash not found") ||
    text.includes("transaction expired") ||
    text.includes("order ended with status: expired") ||
    text.includes("lastvalidblockheight")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readErrorMessage(
  payload: Record<string, unknown>,
  fallback: string,
): string {
  const nested = parseNestedErrorPayload(payload);
  if (nested) {
    const nestedCode = nested.code;
    if (
      typeof nestedCode === "string" &&
      nestedCode.trim().toLowerCase() === "route_not_found"
    ) {
      return formatRouteNotFoundMessage();
    }

    const nestedMsg = nested.msg;
    if (
      typeof nestedMsg === "string" &&
      nestedMsg.trim().toLowerCase() === "route not found"
    ) {
      return formatRouteNotFoundMessage();
    }
    if (typeof nestedMsg === "string" && nestedMsg.trim()) return nestedMsg;
    const nestedMessage = nested.message;
    if (typeof nestedMessage === "string" && nestedMessage.trim())
      return nestedMessage;
    const nestedError = nested.error;
    if (typeof nestedError === "string" && nestedError.trim())
      return nestedError;
  }

  const msg = payload.msg;
  const code = payload.code;
  if (
    typeof code === "string" &&
    code.trim().toLowerCase() === "route_not_found"
  ) {
    return formatRouteNotFoundMessage();
  }
  if (
    typeof msg === "string" &&
    msg.trim().toLowerCase() === "route not found"
  ) {
    return formatRouteNotFoundMessage();
  }
  if (typeof msg === "string" && msg.trim()) return msg;
  const message = payload.message;
  if (typeof message === "string" && message.trim()) return message;
  const error = payload.error;
  if (typeof error === "string" && error.trim()) return error;
  const details = payload.details;
  if (typeof details === "string" && details.trim()) return details;
  return fallback;
}

function formatRouteNotFoundMessage(now = new Date()): string {
  return isKalshiMaintenanceWindow(now)
    ? KALSHI_ROUTE_NOT_FOUND_MAINTENANCE_ERROR
    : KALSHI_ROUTE_NOT_FOUND_ERROR;
}

function isKalshiMaintenanceWindow(now: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone: "America/New_York",
    weekday: "short",
  }).formatToParts(now);

  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  return weekday === "Thu" && Number.isFinite(hour) && hour >= 3 && hour < 5;
}

function parseNestedErrorPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> | null {
  const details = payload.details;
  if (typeof details !== "string") return null;
  const trimmed = details.trim();
  if (!trimmed.startsWith("{")) return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function postKalshiTrackingUpdate(
  payload: {
    error?: string;
    orderSignature?: string;
    state?: "signed" | "sent" | "confirmed";
    submissionId: string;
    terminalError?: string;
    terminalStatus?:
      | "confirmed"
      | "failed"
      | "expired"
      | "rejected"
      | "canceled"
      | "timeout";
    walletAddress: string;
  },
  accessToken: string | null,
): Promise<void> {
  try {
    const { ok, status } = await postWithAuth(
      "/kalshi/order-tracking",
      payload,
      accessToken,
    );
    if (!ok) {
      console.warn("[kalshi] tracking update non-ok status", status);
    }
  } catch (error) {
    console.warn("[kalshi] tracking update failed", error);
  }
}

function readErrorCode(payload: Record<string, unknown>): string | null {
  const nested = parseNestedErrorPayload(payload);
  if (nested && typeof nested.code === "string" && nested.code.trim()) {
    return nested.code.trim();
  }

  const code = payload.code;
  if (typeof code === "string" && code.trim()) return code.trim();
  return null;
}

async function extractSendTransactionLogs(
  error: unknown,
  connection: Connection,
): Promise<string[]> {
  if (error instanceof SendTransactionError) {
    if (Array.isArray(error.logs) && error.logs.length > 0) return error.logs;
    if (typeof error.getLogs === "function") {
      try {
        const logs = await error.getLogs(connection);
        if (Array.isArray(logs) && logs.length > 0) return logs;
      } catch {
        // Ignore getLogs failures and fall back to message parsing.
      }
    }
  }

  const maybe = error as { logs?: unknown } | null;
  if (maybe && Array.isArray(maybe.logs)) {
    return maybe.logs.filter(
      (line): line is string => typeof line === "string",
    );
  }

  return [];
}

function normalizeExecutionFailure(args: { message: string; logs: string[] }): {
  code: string;
  error: string;
} {
  const blob = `${args.message}\n${args.logs.join("\n")}`.toLowerCase();

  if (
    blob.includes("unverified_wallet_not_allowed") ||
    blob.includes("wallet must be verified")
  ) {
    return {
      code: "setup_required",
      error:
        "Wallet verification is required before buying this Kalshi market.",
    };
  }

  const insufficientFunds =
    blob.includes("insufficient funds") ||
    blob.includes("error: insufficient funds") ||
    blob.includes("instruction: transferchecked");
  if (insufficientFunds) {
    return {
      code: "insufficient_funds",
      error:
        "Insufficient USDC balance in your connected Solana wallet for this order.",
    };
  }

  if (
    blob.includes("insufficient lamports") ||
    blob.includes("insufficient funds for fee") ||
    blob.includes("insufficientfundsforrent")
  ) {
    if (
      blob.includes("insufficientfundsforrent") ||
      blob.includes("initmarketledger") ||
      blob.includes("create_outcome_mints")
    ) {
      return {
        code: "fee_balance_required",
        error: KALSHI_MARKET_SETUP_SOL_ERROR,
      };
    }

    return {
      code: "fee_balance_required",
      error: KALSHI_FEE_BALANCE_ERROR,
    };
  }

  if (
    blob.includes(
      "attempt to debit an account but found no record of a prior credit",
    ) ||
    blob.includes("no record of a prior credit")
  ) {
    return {
      code: "fee_balance_required",
      error: KALSHI_FEE_BALANCE_ERROR,
    };
  }

  if (blob.includes("invalid account owner") && blob.includes("user_outcome")) {
    return {
      code: "stale_position",
      error:
        "Those Kalshi shares are no longer available to sell. Refreshing your wallet balance.",
    };
  }

  // Privy embedded-wallet authentication timeouts surface as
  // `[POST] "/api/v1/wallets/authenticate": <no response> [TimeoutError]: …`
  // — typically transient. The authenticate step happens BEFORE the transaction
  // is signed, so it's safe to retry without risking a double-spend.
  if (
    (blob.includes("/api/v1/wallets/authenticate") ||
      blob.includes("wallets/authenticate")) &&
    (blob.includes("timeout") || blob.includes("aborted"))
  ) {
    return {
      code: "wallet_signing_timeout",
      error:
        "Your wallet timed out while authorizing this trade. Please try again — your order was not submitted.",
    };
  }

  return {
    code: "execution_error",
    error: args.message,
  };
}

async function simulateBeforeSigning(args: {
  connection: Connection;
  transaction: VersionedTransaction;
}): Promise<{ code: string; error: string } | null> {
  try {
    const result = await args.connection.simulateTransaction(args.transaction, {
      replaceRecentBlockhash: true,
      sigVerify: false,
    });
    if (!result.value.err) return null;

    return normalizeExecutionFailure({
      message: `Solana simulation failed: ${JSON.stringify(result.value.err)}`,
      logs: result.value.logs ?? [],
    });
  } catch (error) {
    console.warn("[kalshi] pre-sign simulation failed", error);
    return null;
  }
}

async function sendSignedKalshiTransaction(
  transaction: VersionedTransaction,
  accessToken: string | null,
  confirmation?: { lastValidBlockHeight?: number | null },
): Promise<string> {
  const {
    ok,
    status,
    json: payload,
  } = await postWithAuth(
    "/kalshi/send-transaction",
    {
      blockhash: transaction.message.recentBlockhash,
      lastValidBlockHeight: confirmation?.lastValidBlockHeight ?? null,
      transaction: uint8ArrayToBase64(transaction.serialize()),
    },
    accessToken,
  );

  if (!ok) {
    if (status === 401) {
      throw new Error("Please sign in again to broadcast this Kalshi order.");
    }
    throw new Error(
      readErrorMessage(payload, "Kalshi transaction broadcast failed."),
    );
  }

  const signature = asNonEmptyString(payload.signature);
  if (!signature) {
    throw new Error("Kalshi transaction broadcast did not return a signature.");
  }
  return signature;
}

async function fetchWalletMintAmount(args: {
  mint: string;
  walletAddress: string;
}): Promise<number | null> {
  try {
    const params = new URLSearchParams({
      mint: args.mint,
      wallet: args.walletAddress,
    });
    const payload = await api
      .get<Record<string, unknown>>(`/kalshi/balances?${params.toString()}`, {
        cache: "no-store",
      })
      .catch(() => null);
    if (!payload) return null;
    const balances = Array.isArray(payload.byMint) ? payload.byMint : [];
    const row = balances.find((token) => {
      if (!token || typeof token !== "object") return false;
      return (
        String((token as Record<string, unknown>).mint ?? "") === args.mint
      );
    }) as Record<string, unknown> | undefined;
    const amount = Number(row?.uiAmount ?? 0);
    return Number.isFinite(amount) ? amount : null;
  } catch {
    return null;
  }
}

async function reconcileFailedAsyncStatus(args: {
  expectedOutcomeShares?: number | null;
  intent: TradeExecutionIntent;
  outcomeMint: string;
  signature: string;
  startingShares?: number | null;
  walletAddress: string;
}): Promise<TradeExecutionResult | null> {
  const currentShares = await fetchWalletMintAmount({
    mint: args.outcomeMint,
    walletAddress: args.walletAddress,
  });
  if (currentShares == null) return null;

  const startingShares = Number(
    args.startingShares ?? args.intent.availableShares ?? NaN,
  );
  const requestedShares = Number(args.intent.shares);
  if (!Number.isFinite(startingShares) || !Number.isFinite(requestedShares)) {
    return null;
  }

  if (args.intent.orderSide === "BUY") {
    const expectedDelta = Number(args.expectedOutcomeShares ?? requestedShares);
    const minimumDelta =
      Number.isFinite(expectedDelta) && expectedDelta > 0
        ? Math.min(0.01, expectedDelta * 0.01)
        : 1e-6;
    if (currentShares <= startingShares + minimumDelta) return null;

    return {
      ok: true,
      orderId: args.signature,
      message: "Kalshi buy settled on-chain.",
    };
  }

  if (args.intent.orderSide !== "SELL") return null;

  const expectedRemaining = Math.max(0, startingShares - requestedShares);
  if (currentShares > expectedRemaining + 1e-6) return null;

  return {
    ok: true,
    orderId: args.signature,
    message: "Kalshi sell settled on-chain.",
  };
}

function asNonEmptyString(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text ? text : null;
}

function pickAccountBySettlement(
  accounts: Record<string, unknown>,
  preferredSettlementMint: string,
): Record<string, unknown> | null {
  if (preferredSettlementMint && preferredSettlementMint in accounts) {
    const preferred = accounts[preferredSettlementMint];
    return preferred && typeof preferred === "object"
      ? (preferred as Record<string, unknown>)
      : null;
  }

  const first = Object.values(accounts)[0];
  return first && typeof first === "object"
    ? (first as Record<string, unknown>)
    : null;
}

// Resolve dflow YES/NO mints + settlement mint from a Kalshi MARKET TICKER via
// the backend batch endpoint. Fixtures sourced from the Kalshi public API carry
// no mints, so this backend round-trip is the authoritative resolution at trade
// time.
// TODO(solfa): verify dflow mint resolution shape — the parse below handles
// both the flat `{ markets: [{ yesMint, noMint, settlementMint }] }` form and a
// nested `{ accounts: { <settlementMint>: { yesMint, noMint } } }` form. If the
// live `/api/kalshi/markets/batch` response differs, adjust the field reads.
async function resolveOutcomeMintFromTicker(args: {
  ticker: string | null;
  side: "YES" | "NO";
  settlementMint: string;
}): Promise<ResolvedKalshiMints> {
  const ticker = asNonEmptyString(args.ticker)?.toUpperCase();
  if (!ticker) return { outcomeMint: null, settlementMint: null };

  const payload = await api
    .post<Record<string, unknown>>(
      "/kalshi/markets/batch",
      {
        tickers: [ticker],
      },
      { cache: "no-store" },
    )
    .catch(() => null);
  if (!payload) return { outcomeMint: null, settlementMint: null };
  const markets = Array.isArray(payload.markets)
    ? (payload.markets as unknown[])
    : [];
  const market = markets.find((row) => {
    if (!row || typeof row !== "object") return false;
    const rowTicker = asNonEmptyString(
      (row as Record<string, unknown>).ticker,
    )?.toUpperCase();
    return rowTicker === ticker;
  }) as Record<string, unknown> | undefined;
  if (!market) return { outcomeMint: null, settlementMint: null };

  const directYes = asNonEmptyString(market.yesMint);
  const directNo = asNonEmptyString(market.noMint);
  const directSettlement = asNonEmptyString(market.settlementMint);
  if ((args.side === "YES" && directYes) || (args.side === "NO" && directNo)) {
    return {
      outcomeMint: args.side === "YES" ? directYes : directNo,
      settlementMint: directSettlement ?? args.settlementMint,
    };
  }

  const accounts = market.accounts;
  if (!accounts || typeof accounts !== "object") {
    return { outcomeMint: null, settlementMint: directSettlement ?? null };
  }

  const accountRecord = accounts as Record<string, unknown>;
  const selectedAccount = pickAccountBySettlement(
    accountRecord,
    args.settlementMint,
  );
  if (!selectedAccount) return { outcomeMint: null, settlementMint: null };

  const yesMint = asNonEmptyString(selectedAccount.yesMint);
  const noMint = asNonEmptyString(selectedAccount.noMint);

  const settlementMint =
    asNonEmptyString(
      Object.entries(accountRecord).find(
        ([, value]) => value === selectedAccount,
      )?.[0],
    ) ?? directSettlement;

  return {
    outcomeMint: args.side === "YES" ? yesMint : noMint,
    settlementMint: settlementMint ?? args.settlementMint,
  };
}

export function createKalshiExecutionAdapter(
  args: CreateKalshiExecutionAdapterArgs,
): TradeExecutionAdapter {
  return {
    provider: "kalshi",
    getCapability: capabilityForInput,
    async execute(intent: TradeExecutionIntent): Promise<TradeExecutionResult> {
      if (intent.provider !== "kalshi") {
        return {
          ok: false,
          code: "provider_mismatch",
          error: "Kalshi adapter received non-kalshi intent.",
        };
      }

      let outcomeMint = intent.instrument.tokenId ?? null;
      let settlementMint =
        intent.instrument.settlementMint ?? DEFAULT_SETTLEMENT_MINT;

      if (!outcomeMint) {
        const resolved = await resolveOutcomeMintFromTicker({
          ticker: intent.instrument.ticker ?? null,
          side: intent.side,
          settlementMint,
        });
        outcomeMint = resolved.outcomeMint;
        settlementMint = resolved.settlementMint ?? settlementMint;
      }

      if (!outcomeMint) {
        return {
          ok: false,
          code: "missing_token_id",
          error:
            "Outcome mint is unavailable for this Kalshi market right now.",
        };
      }

      if (!args.connection || !args.publicKeyBase58 || !args.signTransaction) {
        return {
          ok: false,
          code: "wallet_required",
          error: "Connect wallet to trade on Kalshi.",
        };
      }
      const connection = args.connection;
      const publicKeyBase58 = args.publicKeyBase58;
      const signTransaction = args.signTransaction;

      // Fetch the Privy access token once per execute() — the NestJS backend's
      // /kalshi/order, /kalshi/send-transaction, and /kalshi/order-tracking
      // routes are all PrivyAuthGuard-protected. Falls through to a clean
      // `auth_required` error below if the user is signed out.
      const accessToken =
        (await args.getAccessToken?.().catch(() => null)) ?? null;

      // Bind accessToken to the tracking call once, so call sites stay terse.
      const trackUpdate = (
        payload: Parameters<typeof postKalshiTrackingUpdate>[0],
      ) => postKalshiTrackingUpdate(payload, accessToken);

      const executeOnce = async (): Promise<TradeExecutionResult> => {
        const settlementDecimals = args.getMintDecimals(settlementMint) ?? 6;
        const outcomeDecimals = args.getMintDecimals(outcomeMint) ?? 6;

        const buy = intent.orderSide === "BUY";
        const inputMint = buy ? settlementMint : outcomeMint;
        const outputMint = buy ? outcomeMint : settlementMint;
        const amountAtomic = buy
          ? toAtomicAmount({
              value: intent.amountUsd,
              decimals: settlementDecimals,
            })
          : toAtomicAmount({ value: intent.shares, decimals: outcomeDecimals });

        if (
          !Number.isFinite(Number(amountAtomic)) ||
          Number(amountAtomic) <= 0
        ) {
          return {
            ok: false,
            code: "invalid_amount",
            error: "Order amount must be greater than 0.",
          };
        }

        const {
          ok: quoteOk,
          status: quoteStatus,
          json: quoteJson,
        } = await postWithAuth(
          "/kalshi/order",
          {
            userPublicKey: publicKeyBase58,
            inputMint,
            outputMint,
            amount: amountAtomic,
            slippageBps: String(DEFAULT_SLIPPAGE_BPS),
            destinationWallet: publicKeyBase58,
            predictionMarketInitPayer: publicKeyBase58,
            eventKey: intent.eventKey,
            marketKey: intent.marketKey,
            optionKey: intent.optionKey,
            selectionSide: intent.side,
            orderSide: intent.orderSide,
            orderType: intent.orderType,
            requestedAmountUsd: intent.amountUsd,
            requestedShares: intent.shares,
            requestedPrice: intent.priceCents / 100,
            marketTicker: intent.instrument.ticker ?? null,
            outcomeMint,
            settlementMint,
          },
          accessToken,
        );
        const submissionId = asNonEmptyString(quoteJson.submissionId);

        // Surface backend errors with their real shape — same `!ok` +
        // parseJsonSafe pattern as predictefy.
        if (!quoteOk) {
          if (quoteStatus === 401) {
            return {
              ok: false,
              code: "auth_required",
              error: "Please sign in again to place this Kalshi order.",
              submissionId: submissionId ?? undefined,
            };
          }
          const upstreamCode = readErrorCode(quoteJson);
          if (upstreamCode === "unverified_wallet_not_allowed") {
            return {
              ok: false,
              code: "setup_required",
              error:
                "Wallet verification is required before buying this Kalshi market.",
              submissionId: submissionId ?? undefined,
            };
          }

          return {
            ok: false,
            code: upstreamCode
              ? `order_quote_failed:${upstreamCode}`
              : "order_quote_failed",
            error: readErrorMessage(quoteJson, "Failed to create order quote."),
            submissionId: submissionId ?? undefined,
          };
        }

        const txBase64 = String(quoteJson?.transaction ?? "");
        if (!txBase64) {
          if (submissionId) {
            await trackUpdate({
              submissionId,
              walletAddress: publicKeyBase58,
              terminalStatus: "failed",
              terminalError:
                "Order quote did not return a transaction payload.",
            });
          }
          return {
            ok: false,
            code: "missing_transaction",
            error: "Order quote did not return a transaction payload.",
            submissionId: submissionId ?? undefined,
          };
        }

        const startingOutcomeShares = Number.isFinite(
          Number(intent.availableShares),
        )
          ? Number(intent.availableShares)
          : await fetchWalletMintAmount({
              mint: outcomeMint,
              walletAddress: publicKeyBase58,
            });

        let signature: string | undefined;
        let signedTx: VersionedTransaction | undefined;
        try {
          const unsignedTx = VersionedTransaction.deserialize(
            base64ToUint8Array(txBase64),
          );
          const simulationFailure = await simulateBeforeSigning({
            connection,
            transaction: unsignedTx,
          });
          if (simulationFailure) {
            if (submissionId) {
              await trackUpdate({
                submissionId,
                walletAddress: publicKeyBase58,
                terminalStatus: "failed",
                terminalError: simulationFailure.error,
              });
            }
            return {
              ok: false,
              code: simulationFailure.code,
              error: simulationFailure.error,
              submissionId: submissionId ?? undefined,
            };
          }

          signedTx = await signTransaction(unsignedTx);
          if (submissionId) {
            await trackUpdate({
              submissionId,
              walletAddress: publicKeyBase58,
              state: "signed",
            });
          }
          signature = await sendSignedKalshiTransaction(signedTx, accessToken, {
            lastValidBlockHeight: Number.isFinite(
              Number(quoteJson?.lastValidBlockHeight),
            )
              ? Number(quoteJson.lastValidBlockHeight)
              : null,
          });
          if (submissionId) {
            await trackUpdate({
              submissionId,
              walletAddress: publicKeyBase58,
              orderSignature: signature,
              state: "sent",
            });
          }
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Kalshi execution failed unexpectedly.";
          const logs = await extractSendTransactionLogs(error, connection);
          const normalized = normalizeExecutionFailure({ message, logs });
          if (submissionId) {
            await trackUpdate({
              submissionId,
              walletAddress: publicKeyBase58,
              ...(signature ? { orderSignature: signature } : {}),
              terminalStatus: shouldRetryWithRequote(message)
                ? "expired"
                : "failed",
              terminalError: normalized.error,
            });
          }
          return {
            ok: false,
            code: normalized.code,
            error: normalized.error,
            submissionId: submissionId ?? undefined,
          };
        }

        if (!signature || !signedTx) {
          return {
            ok: false,
            code: "missing_signature",
            error: "Transaction was not sent.",
            submissionId: submissionId ?? undefined,
          };
        }

        const executionMode = String(
          quoteJson?.executionMode ?? "sync",
        ).toLowerCase();
        const expectedOutcomeShares = buy
          ? atomicAmountToUiAmount(quoteJson.outAmount, outcomeDecimals)
          : null;
        const lastValidBlockHeight = Number(
          quoteJson?.lastValidBlockHeight ?? NaN,
        );

        if (executionMode !== "async") {
          if (submissionId) {
            await trackUpdate({
              submissionId,
              walletAddress: publicKeyBase58,
              orderSignature: signature,
              state: "confirmed",
              terminalStatus: "confirmed",
            });
          }

          return {
            ok: true,
            orderId: signature,
            message: "Kalshi order confirmed.",
            submissionId: submissionId ?? undefined,
          };
        }

        for (let i = 0; i < ASYNC_POLL_ATTEMPTS; i += 1) {
          const statusParams = new URLSearchParams({ signature });
          if (submissionId) statusParams.set("submissionId", submissionId);
          if (Number.isFinite(lastValidBlockHeight)) {
            statusParams.set(
              "lastValidBlockHeight",
              String(lastValidBlockHeight),
            );
          }
          const { ok: statusOk, json: statusJson } = await getJsonSafe(
            `/kalshi/order-status?${statusParams.toString()}`,
          );
          if (!statusOk) {
            const error = readErrorMessage(
              statusJson,
              "Failed to fetch order status.",
            );
            if (submissionId) {
              await trackUpdate({
                submissionId,
                walletAddress: publicKeyBase58,
                orderSignature: signature,
                terminalStatus: "failed",
                terminalError: error,
              });
            }
            return {
              ok: false,
              code: "order_status_failed",
              error,
              submissionId: submissionId ?? undefined,
            };
          }

          const status = String(statusJson?.status ?? "").toLowerCase();
          if (status === "closed") {
            // DFlow reports `closed` when the order is processed — including
            // when the Kalshi on-chain matcher refunded with zero fill
            // (orderbook moved between quote and fill, or market too thin).
            // Verify outcome share balance actually changed before reporting
            // success; otherwise surface a no-fill error instead of a
            // misleading "Trade Placed" toast.
            const currentShares = await fetchWalletMintAmount({
              mint: outcomeMint,
              walletAddress: publicKeyBase58,
            });
            const startingShares = Number(startingOutcomeShares ?? NaN);
            let noFill = false;
            if (currentShares != null && Number.isFinite(startingShares)) {
              if (intent.orderSide === "BUY") {
                const expectedDelta = Number(
                  expectedOutcomeShares ?? intent.shares ?? NaN,
                );
                const minimumDelta =
                  Number.isFinite(expectedDelta) && expectedDelta > 0
                    ? Math.min(0.01, expectedDelta * 0.01)
                    : 1e-6;
                noFill = currentShares <= startingShares + minimumDelta;
              } else if (intent.orderSide === "SELL") {
                const requested = Number(intent.shares ?? NaN);
                if (Number.isFinite(requested) && requested > 0) {
                  const expectedRemaining = Math.max(
                    0,
                    startingShares - requested,
                  );
                  noFill = currentShares > expectedRemaining + 1e-6;
                }
              }
            }

            if (noFill) {
              const terminalError =
                intent.orderSide === "BUY"
                  ? "Order processed but no shares filled. The on-chain Kalshi orderbook may have moved between quote and fill, or this market is too thin. Try a more liquid Kalshi market."
                  : "Order processed but the sell did not execute on-chain. Try again or pick a more liquid Kalshi market.";
              if (submissionId) {
                await trackUpdate({
                  submissionId,
                  walletAddress: publicKeyBase58,
                  orderSignature: signature,
                  terminalStatus: "failed",
                  terminalError,
                });
              }
              return {
                ok: false,
                code: "no_fill",
                error: terminalError,
                submissionId: submissionId ?? undefined,
              };
            }

            if (submissionId) {
              await trackUpdate({
                submissionId,
                walletAddress: publicKeyBase58,
                orderSignature: signature,
                state: "confirmed",
                terminalStatus: "confirmed",
              });
            }
            return {
              ok: true,
              orderId: signature,
              message: "Kalshi order filled.",
              submissionId: submissionId ?? undefined,
            };
          }
          if (status === "failed" || status === "expired") {
            const reconciled = await reconcileFailedAsyncStatus({
              expectedOutcomeShares,
              intent,
              outcomeMint,
              signature,
              startingShares: startingOutcomeShares,
              walletAddress: publicKeyBase58,
            });
            if (reconciled) {
              if (submissionId) {
                await trackUpdate({
                  submissionId,
                  walletAddress: publicKeyBase58,
                  orderSignature: signature,
                  state: "confirmed",
                  terminalStatus: "confirmed",
                });
              }
              return {
                ...reconciled,
                submissionId: submissionId ?? undefined,
              };
            }

            const terminalError =
              status === "expired"
                ? "Kalshi order expired before it could fill. Try again."
                : "Kalshi reported this order as failed, and no matching wallet balance change was found.";
            if (submissionId) {
              await trackUpdate({
                submissionId,
                walletAddress: publicKeyBase58,
                orderSignature: signature,
                terminalStatus: status === "expired" ? "expired" : "failed",
                terminalError,
              });
            }
            return {
              ok: false,
              code: `order_${status}`,
              error: terminalError,
              submissionId: submissionId ?? undefined,
            };
          }

          await sleep(ASYNC_POLL_INTERVAL_MS);
        }

        if (submissionId) {
          await trackUpdate({
            submissionId,
            walletAddress: publicKeyBase58,
            ...(signature ? { orderSignature: signature } : {}),
            terminalStatus: "timeout",
            terminalError:
              "Timed out while waiting for Kalshi order completion.",
          });
        }
        return {
          ok: false,
          code: "order_timeout",
          error: "Timed out while waiting for Kalshi order completion.",
          submissionId: submissionId ?? undefined,
        };
      };

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const result = await executeOnce();
          if (result.ok) return result;
          if (attempt === 0 && shouldRetryWithRequote(result.error)) {
            continue;
          }
          return result;
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Kalshi execution failed unexpectedly.";
          if (attempt === 0 && shouldRetryWithRequote(message)) {
            continue;
          }
          const logs = await extractSendTransactionLogs(error, connection);
          const normalized = normalizeExecutionFailure({ message, logs });
          return {
            ok: false,
            code: normalized.code,
            error: normalized.error,
          };
        }
      }

      return {
        ok: false,
        code: "execution_error",
        error: "Kalshi execution failed after re-quote retry.",
      };
    },
  };
}
