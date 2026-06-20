import type {
  CanonicalMarketModel,
  CanonicalOptionModel,
  MarketProvider,
  ProviderAvailabilityState,
  ProviderInstrumentId,
  TradeSelectionSide,
} from "@/features/trade/model";

export type TradeOrderSide = "BUY" | "SELL";
export type TradeOrderType = "market" | "limit" | "scale" | "pro";

export type TradeScaleOrderDetails = {
  startPriceCents: number;
  endPriceCents: number;
  totalOrders: number;
  sizeSkew: number;
};

export type TradeInstrumentRef = ProviderInstrumentId & {
  provider: MarketProvider;
  marketKey: string;
  optionKey: string;
  side: TradeSelectionSide;
};

export type TradeExecutionIntent = {
  eventKey: string;
  provider: MarketProvider;
  marketKey: string;
  optionKey: string;
  optionLabel: string;
  side: TradeSelectionSide;
  orderSide: TradeOrderSide;
  orderType: TradeOrderType;
  shares: number;
  amountUsd: number;
  availableCashUsd?: number | null;
  availableShares?: number | null;
  priceCents: number;
  limitPriceCents?: number | null;
  scale?: TradeScaleOrderDetails | null;
  instrument: TradeInstrumentRef;
};

export type TradeExecutionReasonCode =
  | "ready"
  | "provider_unsupported"
  | "provider_closed"
  | "missing_instrument"
  | "wallet_required"
  | "geoblocked"
  | "setup_required"
  | "deposit_required"
  | "fee_balance_required"
  | "no_onchain_liquidity"
  | "insufficient_shares"
  | "shares_pending";

export type TradeExecutionCapability = {
  provider: MarketProvider;
  supported: boolean;
  canExecute: boolean;
  supportsMarket: boolean;
  supportsLimit: boolean;
  supportsPro: boolean;
  reasonCode: TradeExecutionReasonCode;
  reason: string | null;
  availabilityState: ProviderAvailabilityState;
  requiresWallet: boolean;
  requiresSetup: boolean;
  requiresDeposit: boolean;
  availableCashUsd: number | null;
  availableShares: number | null;
  minimumOrderUsd: number;
  instrument: TradeInstrumentRef | null;
};

export type TradeExecutionCapabilityInput = {
  eventKey: string;
  provider: MarketProvider;
  market: CanonicalMarketModel | null;
  option: CanonicalOptionModel | null;
  side: TradeSelectionSide;
  orderSide: TradeOrderSide;
  orderType: TradeOrderType;
  isWalletConnected: boolean;
  isSolanaWalletConnected: boolean;
  isGeoblocked: boolean;
  isTradingSessionComplete: boolean;
  isKalshiProofVerified: boolean | null;
  availableCashUsd: number | null;
  availableShares: number | null;
  availableSol: number | null;
  // DFlow on-chain ask for the selected BUY side: true = ask exists,
  // false = confirmed no ask (block), null/undefined = unknown (fail-open).
  onchainAskAvailable?: boolean | null;
  minimumOrderUsd: number;
};

export type TradeExecutionResult =
  | {
      ok: true;
      orderId: string | null;
      orderIds?: string[];
      placedOrderCount?: number;
      message: string | null;
      submissionId?: string;
      /** Optional provider-resolved fields the bridge uses for optimistic UI. */
      resolvedTokenId?: string | null;
      resolvedMarketSlug?: string | null;
      executionMatched?: boolean | null;
      settlementStatus?: string | null;
      executedShares?: number | null;
      executedAmountUsd?: number | null;
    }
  | {
      ok: false;
      error: string;
      code: string;
      orderIds?: string[];
      placedOrderCount?: number;
      submissionId?: string;
    };

export type TradeExecutionPreflightResult =
  | {
      ok: true;
      capability: TradeExecutionCapability;
    }
  | {
      ok: false;
      code: string;
      error: string;
      capability: TradeExecutionCapability;
    };

export type TradeExecutionAdapter = {
  provider: MarketProvider;
  getCapability: (
    input: TradeExecutionCapabilityInput,
  ) => TradeExecutionCapability;
  execute: (intent: TradeExecutionIntent) => Promise<TradeExecutionResult>;
};
