import {
  type Connection,
  SendTransactionError,
  VersionedTransaction,
} from "@solana/web3.js";

const DEFAULT_SETTLEMENT_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEFAULT_SLIPPAGE_BPS = 75;
const ASYNC_POLL_INTERVAL_MS = 900;
const ASYNC_POLL_ATTEMPTS = 120;

function base64ToUint8Array(base64: string): Uint8Array {
  const decoded = atob(base64);
  const output = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i += 1) {
    output[i] = decoded.charCodeAt(i);
  }
  return output;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseJsonSafe(
  response: Response,
): Promise<Record<string, unknown>> {
  const text = await response.text();
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return { raw: text };
  }
}

function readErrorMessage(
  payload: Record<string, unknown>,
  fallback: string,
): string {
  const msg = payload.msg;
  if (typeof msg === "string" && msg.trim()) return msg;
  const message = payload.message;
  if (typeof message === "string" && message.trim()) return message;
  const error = payload.error;
  if (typeof error === "string" && error.trim()) return error;
  const details = payload.details;
  if (typeof details === "string" && details.trim()) return details;
  return fallback;
}

export type DflowKalshiRedeemArgs = {
  connection: Connection;
  publicKeyBase58: string;
  signTransaction: (tx: VersionedTransaction) => Promise<VersionedTransaction>;
  outcomeMint: string;
  settlementMint?: string | null;
  /** Raw token amount (base units, string) — preferred over uiAmount. */
  amountRaw?: string | null;
  /** Used when amountRaw is missing. */
  outcomeUiAmount?: number | null;
  outcomeDecimals?: number | null;
};

/** Amounts from the DFlow /order quote (6-decimal atomics as strings when present). */
export type DflowKalshiRedeemQuoteSnapshot = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
};

export type DflowKalshiRedeemResult =
  | { ok: true; signature: string; quote: DflowKalshiRedeemQuoteSnapshot }
  | { ok: false; error: string };

function toAtomicFromUi(value: number, decimals: number): string {
  const scaled = Math.floor(value * 10 ** decimals);
  return String(Math.max(scaled, 0));
}

export async function executeDflowKalshiRedeem(
  args: DflowKalshiRedeemArgs,
): Promise<DflowKalshiRedeemResult> {
  const settlementMint = args.settlementMint?.trim() || DEFAULT_SETTLEMENT_MINT;
  const outcomeMint = args.outcomeMint.trim();
  const decimals = args.outcomeDecimals ?? 6;
  let amountAtomic: string;
  if (args.amountRaw && /^\d+$/.test(args.amountRaw.trim())) {
    amountAtomic = args.amountRaw.trim();
  } else if (
    args.outcomeUiAmount != null &&
    Number.isFinite(args.outcomeUiAmount) &&
    args.outcomeUiAmount > 0
  ) {
    amountAtomic = toAtomicFromUi(args.outcomeUiAmount, decimals);
  } else {
    return { ok: false, error: "No outcome amount to redeem." };
  }

  if (!Number.isFinite(Number(amountAtomic)) || Number(amountAtomic) <= 0) {
    return { ok: false, error: "Redeem amount must be greater than 0." };
  }

  const orderParams = new URLSearchParams();
  orderParams.set("userPublicKey", args.publicKeyBase58);
  orderParams.set("inputMint", outcomeMint);
  orderParams.set("outputMint", settlementMint);
  orderParams.set("amount", amountAtomic);
  orderParams.set("slippageBps", String(DEFAULT_SLIPPAGE_BPS));
  orderParams.set("destinationWallet", args.publicKeyBase58);
  orderParams.set("predictionMarketInitPayer", args.publicKeyBase58);

  const quoteRes = await fetch(`/api/kalshi/order?${orderParams.toString()}`, {
    method: "GET",
    cache: "no-store",
  });
  const quoteJson = await parseJsonSafe(quoteRes);
  if (!quoteRes.ok) {
    return {
      ok: false,
      error: readErrorMessage(quoteJson, "Failed to request redemption order."),
    };
  }

  const quoteSnapshot: DflowKalshiRedeemQuoteSnapshot = {
    inputMint: outcomeMint,
    outputMint: settlementMint,
    inAmount: String(
      (quoteJson as Record<string, unknown>).inAmount ??
        (quoteJson as Record<string, unknown>).in_amount ??
        amountAtomic,
    ),
    outAmount: String(
      (quoteJson as Record<string, unknown>).outAmount ??
        (quoteJson as Record<string, unknown>).out_amount ??
        "",
    ),
  };

  const txBase64 = String(quoteJson?.transaction ?? "");
  if (!txBase64) {
    return {
      ok: false,
      error: "Redemption order did not return a transaction.",
    };
  }

  const unsignedTx = VersionedTransaction.deserialize(
    base64ToUint8Array(txBase64),
  );
  const signedTx = await args.signTransaction(unsignedTx);
  const signature = await args.connection.sendRawTransaction(
    signedTx.serialize(),
    {
      skipPreflight: false,
      maxRetries: 3,
    },
  );

  const executionMode = String(
    quoteJson?.executionMode ?? "sync",
  ).toLowerCase();
  const lastValidBlockHeight = Number(quoteJson?.lastValidBlockHeight ?? NaN);

  if (executionMode !== "async") {
    if (Number.isFinite(lastValidBlockHeight)) {
      await args.connection.confirmTransaction(
        {
          signature,
          blockhash: signedTx.message.recentBlockhash,
          lastValidBlockHeight,
        },
        "confirmed",
      );
    } else {
      await args.connection.confirmTransaction(signature, "confirmed");
    }
    return { ok: true, signature, quote: quoteSnapshot };
  }

  for (let i = 0; i < ASYNC_POLL_ATTEMPTS; i += 1) {
    const statusParams = new URLSearchParams({ signature });
    if (Number.isFinite(lastValidBlockHeight)) {
      statusParams.set("lastValidBlockHeight", String(lastValidBlockHeight));
    }
    const statusRes = await fetch(
      `/api/kalshi/order-status?${statusParams.toString()}`,
      {
        method: "GET",
        cache: "no-store",
      },
    );
    const statusJson = await parseJsonSafe(statusRes);
    if (!statusRes.ok) {
      return {
        ok: false,
        error: readErrorMessage(
          statusJson,
          "Failed to fetch redemption status.",
        ),
      };
    }

    const status = String(statusJson?.status ?? "").toLowerCase();
    if (status === "closed") {
      return { ok: true, signature, quote: quoteSnapshot };
    }
    if (status === "failed" || status === "expired") {
      return { ok: false, error: `Redemption ended with status: ${status}.` };
    }

    await sleep(ASYNC_POLL_INTERVAL_MS);
  }

  return { ok: false, error: "Timed out waiting for redemption to complete." };
}

export async function extractSendTransactionLogs(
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
        // ignore
      }
    }
  }
  return [];
}
