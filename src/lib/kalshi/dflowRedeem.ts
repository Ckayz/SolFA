/**
 * DFlow Kalshi redemption: market eligibility + Solana tx parsing for settlement redeems.
 * @see https://pond.dflow.net/build/recipes/prediction-markets/redeem-outcome-tokens
 */

import type { VersionedTransactionResponse } from "@solana/web3.js";

const USDC_MAINNET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function normResult(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

/**
 * Returns whether the user's outcome token can be redeemed for settlement when
 * the market is determined and redemption is funded (open).
 */
export function isDflowOutcomeRedeemable(
  market: Record<string, unknown>,
  outcomeMintCanonical: string,
): { redeemable: boolean; settlementMint: string | null } {
  const status = normResult(market.status);
  if (status !== "determined" && status !== "finalized") {
    return { redeemable: false, settlementMint: null };
  }

  const outcomeLower = outcomeMintCanonical.trim().toLowerCase();
  if (!outcomeLower) return { redeemable: false, settlementMint: null };

  const resultRaw = market.result;
  const result = normResult(resultRaw);

  const accounts =
    market.accounts && typeof market.accounts === "object"
      ? (market.accounts as Record<string, Record<string, unknown>>)
      : null;

  const tryAccount = (
    settlementMint: string,
    account: Record<string, unknown>,
  ): { redeemable: boolean; settlementMint: string | null } => {
    const redemptionStatus = normResult(account.redemptionStatus);
    if (redemptionStatus !== "open") {
      return { redeemable: false, settlementMint: null };
    }

    const yesMint = String(account.yesMint ?? account.yes_mint ?? "")
      .trim()
      .toLowerCase();
    const noMint = String(account.noMint ?? account.no_mint ?? "")
      .trim()
      .toLowerCase();

    if (result === "yes" || result === "no") {
      if (result === "yes" && yesMint === outcomeLower) {
        return { redeemable: true, settlementMint };
      }
      if (result === "no" && noMint === outcomeLower) {
        return { redeemable: true, settlementMint };
      }
      return { redeemable: false, settlementMint: null };
    }

    if (result === "" || result === "scalar") {
      const scalar = account.scalarOutcomePct;
      const scalarNum = scalar == null ? NaN : Number(scalar);
      if (Number.isFinite(scalarNum)) {
        if (yesMint === outcomeLower || noMint === outcomeLower) {
          return { redeemable: true, settlementMint };
        }
      }
    }

    return { redeemable: false, settlementMint: null };
  };

  if (accounts) {
    for (const [settlementMint, raw] of Object.entries(accounts)) {
      if (!raw || typeof raw !== "object") continue;
      const hit = tryAccount(settlementMint, raw as Record<string, unknown>);
      if (hit.redeemable) return hit;
    }
  }

  const settlementHint = String(
    market.settlementMint ?? market.settlement_mint ?? USDC_MAINNET,
  ).trim();
  const syntheticAccount: Record<string, unknown> = {
    redemptionStatus:
      market.redemptionStatus ??
      (market as Record<string, unknown>).redemption_status,
    yesMint: market.yesMint ?? market.yes_mint,
    noMint: market.noMint ?? market.no_mint,
    scalarOutcomePct:
      market.scalarOutcomePct ??
      (market as Record<string, unknown>).scalar_outcome_pct,
  };
  if (
    syntheticAccount.yesMint ||
    syntheticAccount.noMint ||
    syntheticAccount.redemptionStatus
  ) {
    const hit = tryAccount(settlementHint || USDC_MAINNET, syntheticAccount);
    if (hit.redeemable) return hit;
  }

  return { redeemable: false, settlementMint: null };
}

/**
 * True when the market is determined/finalized and `outcomeMint` is on the
 * winning side (YES/NO result or scalar).
 */
export function isDflowWinningOutcomeMint(
  market: Record<string, unknown>,
  outcomeMintCanonical: string,
): boolean {
  const status = normResult(market.status);
  if (status !== "determined" && status !== "finalized") {
    return false;
  }

  const outcomeLower = outcomeMintCanonical.trim().toLowerCase();
  if (!outcomeLower) return false;

  const result = normResult(market.result);

  const accounts =
    market.accounts && typeof market.accounts === "object"
      ? (market.accounts as Record<string, Record<string, unknown>>)
      : null;

  const matchesAccount = (account: Record<string, unknown>): boolean => {
    const yesMint = String(account.yesMint ?? account.yes_mint ?? "")
      .trim()
      .toLowerCase();
    const noMint = String(account.noMint ?? account.no_mint ?? "")
      .trim()
      .toLowerCase();

    if (result === "yes" || result === "no") {
      if (result === "yes" && yesMint === outcomeLower) return true;
      if (result === "no" && noMint === outcomeLower) return true;
      return false;
    }

    if (result === "" || result === "scalar") {
      const scalar = account.scalarOutcomePct;
      const scalarNum = scalar == null ? NaN : Number(scalar);
      if (Number.isFinite(scalarNum)) {
        if (yesMint === outcomeLower || noMint === outcomeLower) return true;
      }
    }

    return false;
  };

  if (accounts) {
    for (const raw of Object.values(accounts)) {
      if (!raw || typeof raw !== "object") continue;
      if (matchesAccount(raw as Record<string, unknown>)) return true;
    }
  }

  const syntheticAccount: Record<string, unknown> = {
    yesMint: market.yesMint ?? market.yes_mint,
    noMint: market.noMint ?? market.no_mint,
    scalarOutcomePct:
      market.scalarOutcomePct ??
      (market as Record<string, unknown>).scalar_outcome_pct,
  };
  if (syntheticAccount.yesMint || syntheticAccount.noMint) {
    if (matchesAccount(syntheticAccount)) return true;
  }

  return false;
}

// --- Solana tx meta (wallet-redeem-txs API) ---

/**
 * DFlow Prediction Market program (redeemMarketOutcomePartial, etc.).
 * @see https://solscan.io/account/pReDicTmksnPfkfiz33ndSdbe2dY43KYPg4U2dbvHvb
 */
export const DFLOW_PREDICTION_MARKET_PROGRAM_ID =
  "pReDicTmksnPfkfiz33ndSdbe2dY43KYPg4U2dbvHvb";

export function dflowLogsSuggestOutcomeRedeem(
  logMessages: readonly string[] | null | undefined,
): boolean {
  if (!logMessages?.length) return false;
  const s = logMessages.join("\n").toLowerCase();
  return (
    s.includes("redeemmarketoutcomepartial") ||
    s.includes("redeem_market_outcome_partial") ||
    s.includes("redeemmarketoutcomefull") ||
    (s.includes("redeem") && s.includes("outcome") && s.includes("partial"))
  );
}

type SplTokenBal = {
  owner?: string;
  mint?: string;
  uiTokenAmount?: {
    uiAmount?: number | string | null;
    uiAmountString?: string;
  };
};

function uiFromSplBalance(b: SplTokenBal): number {
  const raw =
    b.uiTokenAmount?.uiAmountString ??
    (b.uiTokenAmount?.uiAmount != null ? b.uiTokenAmount.uiAmount : "0");
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function sumUsdcForOwner(
  balances: readonly SplTokenBal[] | null | undefined,
  owner: string,
): number {
  const o = owner.trim();
  let t = 0;
  for (const b of balances ?? []) {
    if (String(b.owner ?? "").trim() !== o) continue;
    if (String(b.mint ?? "").trim() !== USDC_MAINNET) continue;
    t += uiFromSplBalance(b);
  }
  return t;
}

export function usdcNetReceivedByOwner(
  pre: readonly SplTokenBal[] | null | undefined,
  post: readonly SplTokenBal[] | null | undefined,
  owner: string,
): number {
  return sumUsdcForOwner(post, owner) - sumUsdcForOwner(pre, owner);
}

function aggregateNonUsdcByMintForOwner(
  balances: readonly SplTokenBal[] | null | undefined,
  owner: string,
): Map<string, number> {
  const o = owner.trim();
  const m = new Map<string, number>();
  for (const b of balances ?? []) {
    if (String(b.owner ?? "").trim() !== o) continue;
    const mint = String(b.mint ?? "").trim();
    if (!mint || mint === USDC_MAINNET) continue;
    m.set(mint, (m.get(mint) ?? 0) + uiFromSplBalance(b));
  }
  return m;
}

type OutcomeRedeemBalanceParse = {
  outcomeMint: string | null;
  outcomeSharesHuman: number | null;
};

export function extractOutcomeRedeemFromBalances(
  pre: readonly SplTokenBal[] | null | undefined,
  post: readonly SplTokenBal[] | null | undefined,
  owner: string,
): OutcomeRedeemBalanceParse {
  const preMap = aggregateNonUsdcByMintForOwner(pre, owner);
  const postMap = aggregateNonUsdcByMintForOwner(post, owner);
  let bestMint: string | null = null;
  let bestBurn = 0;
  for (const [mint, preAmt] of preMap) {
    const postAmt = postMap.get(mint) ?? 0;
    const burn = preAmt - postAmt;
    if (burn > bestBurn + 1e-9) {
      bestBurn = burn;
      bestMint = mint;
    }
  }
  if (!bestMint || bestBurn <= 1e-9) {
    return { outcomeMint: null, outcomeSharesHuman: null };
  }
  return { outcomeMint: bestMint, outcomeSharesHuman: bestBurn };
}

export function redeemLikeFromTokenDeltas(
  pre: readonly SplTokenBal[] | null | undefined,
  post: readonly SplTokenBal[] | null | undefined,
  owner: string,
): boolean {
  if (usdcNetReceivedByOwner(pre, post, owner) <= 1e-6) return false;
  return extractOutcomeRedeemFromBalances(pre, post, owner).outcomeMint != null;
}

export function transactionInvolvesWallet(
  tx: VersionedTransactionResponse,
  wallet: string,
): boolean {
  const w = wallet.trim();
  let fromKeys = false;
  try {
    const msg = tx.transaction.message;
    if ("getAccountKeys" in msg && typeof msg.getAccountKeys === "function") {
      const keys = msg.getAccountKeys();
      for (const k of keys.staticAccountKeys) {
        if (k.toBase58() === w) {
          fromKeys = true;
          break;
        }
      }
      if (!fromKeys) {
        const lookups = keys.accountKeysFromLookups;
        if (lookups) {
          for (const k of lookups.writable) {
            if (k.toBase58() === w) {
              fromKeys = true;
              break;
            }
          }
          if (!fromKeys) {
            for (const k of lookups.readonly) {
              if (k.toBase58() === w) {
                fromKeys = true;
                break;
              }
            }
          }
        }
      }
    }
  } catch {
    fromKeys = false;
  }
  if (fromKeys) return true;

  const meta = tx.meta;
  for (const b of [
    ...(meta?.preTokenBalances ?? []),
    ...(meta?.postTokenBalances ?? []),
  ]) {
    if (String((b as { owner?: string }).owner ?? "").trim() === w) {
      return true;
    }
  }
  return false;
}
