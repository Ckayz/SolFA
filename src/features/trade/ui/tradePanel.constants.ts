import type { TradeProvider } from "@/features/trade/model";

export const TRADE_PANEL_PROVIDER_ORDER: TradeProvider[] = [
  "polymarket",
  "kalshi",
  "opinion",
  "predictfun",
  "probable",
  "limitless",
  "sxbet",
  "gemini",
  "alphaarcade",
  "myriad",
  "hydromancer",
];

export const TRADE_PANEL_BUY_QUICK_AMOUNTS = [20, 100, 250, 500] as const;
export const TRADE_PANEL_SELL_QUICK_PCTS = [0.25, 0.5, 1] as const;

export const TRADE_PANEL_PLATFORM_FEE_BPS = 25;
export const TRADE_PANEL_SLIPPAGE_PCT = 2.0;
export const TRADE_PANEL_MIN_ORDER_USD = 1;
export const TRADE_PANEL_MAX_AMOUNT_USD = 9_999_999.99;
