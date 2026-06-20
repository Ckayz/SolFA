export const PROVIDER_COLORS = {
  polymarket: "#2E5CFF",
  kalshi: "#09C285",
  opinion: "#F59E0B",
} as const;

export type Timeframe =
  | "1m"
  | "3m"
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "2h"
  | "4h"
  | "8h"
  | "12h"
  | "1d"
  | "3d"
  | "1w"
  | "1M";
export type LegacyTimeframe = "24H" | "7D" | "All";
export type SupportedTimeframe = Timeframe | LegacyTimeframe;
export type TimeframeGroup = "minutes" | "hours" | "days";
export type TradingShellVisibleRangeTimeframe = Timeframe | "All";

type TimeframeConfig = {
  shortLabel: string;
  menuLabel: string;
  group: TimeframeGroup;
  displayHours: number;
  requestHours: number;
  fidelityMinutes: number;
  refreshMs: number;
  cryptoInterval: "1m" | "5m" | "15m" | "1h" | "4h" | "1d" | "1w";
  cryptoLimit: number;
};

export const DEFAULT_DETAIL_TIMEFRAME: Timeframe = "1w";

export const DETAIL_CHART_TIMEFRAME_CONFIG: Record<
  SupportedTimeframe,
  TimeframeConfig
> = {
  "1m": {
    shortLabel: "1m",
    menuLabel: "1 minute",
    group: "minutes",
    displayHours: 1 / 60,
    requestHours: 30 * 24,
    fidelityMinutes: 1,
    refreshMs: 10_000,
    cryptoInterval: "1m",
    cryptoLimit: 60,
  },
  "3m": {
    shortLabel: "3m",
    menuLabel: "3 minutes",
    group: "minutes",
    displayHours: 3 / 60,
    requestHours: 90 * 24,
    fidelityMinutes: 3,
    refreshMs: 10_000,
    cryptoInterval: "1m",
    cryptoLimit: 60,
  },
  "5m": {
    shortLabel: "5m",
    menuLabel: "5 minutes",
    group: "minutes",
    displayHours: 5 / 60,
    requestHours: 180 * 24,
    fidelityMinutes: 1,
    refreshMs: 10_000,
    cryptoInterval: "1m",
    cryptoLimit: 60,
  },
  "15m": {
    shortLabel: "15m",
    menuLabel: "15 minutes",
    group: "minutes",
    displayHours: 15 / 60,
    requestHours: 365 * 24,
    fidelityMinutes: 15,
    refreshMs: 15_000,
    cryptoInterval: "15m",
    cryptoLimit: 48,
  },
  "30m": {
    shortLabel: "30m",
    menuLabel: "30 minutes",
    group: "minutes",
    displayHours: 30 / 60,
    requestHours: 2 * 365 * 24,
    fidelityMinutes: 30,
    refreshMs: 20_000,
    cryptoInterval: "15m",
    cryptoLimit: 48,
  },
  "1h": {
    shortLabel: "1h",
    menuLabel: "1 hour",
    group: "hours",
    displayHours: 1,
    requestHours: 5 * 365 * 24,
    fidelityMinutes: 1,
    refreshMs: 10_000,
    cryptoInterval: "1m",
    cryptoLimit: 60,
  },
  "2h": {
    shortLabel: "2h",
    menuLabel: "2 hours",
    group: "hours",
    displayHours: 2,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 5,
    refreshMs: 15_000,
    cryptoInterval: "5m",
    cryptoLimit: 24,
  },
  "4h": {
    shortLabel: "4h",
    menuLabel: "4 hours",
    group: "hours",
    displayHours: 4,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 5,
    refreshMs: 20_000,
    cryptoInterval: "5m",
    cryptoLimit: 48,
  },
  "8h": {
    shortLabel: "8h",
    menuLabel: "8 hours",
    group: "hours",
    displayHours: 8,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 5,
    refreshMs: 30_000,
    cryptoInterval: "5m",
    cryptoLimit: 96,
  },
  "12h": {
    shortLabel: "12h",
    menuLabel: "12 hours",
    group: "hours",
    displayHours: 12,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 15,
    refreshMs: 30_000,
    cryptoInterval: "15m",
    cryptoLimit: 48,
  },
  "1d": {
    shortLabel: "D",
    menuLabel: "1 day",
    group: "days",
    displayHours: 24,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 5,
    refreshMs: 60_000,
    cryptoInterval: "5m",
    cryptoLimit: 288,
  },
  "3d": {
    shortLabel: "3d",
    menuLabel: "3 days",
    group: "days",
    displayHours: 72,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 15,
    refreshMs: 90_000,
    cryptoInterval: "1h",
    cryptoLimit: 72,
  },
  "1w": {
    shortLabel: "1w",
    menuLabel: "1 week",
    group: "days",
    displayHours: 7 * 24,
    requestHours: 7 * 24,
    fidelityMinutes: 60,
    refreshMs: 120_000,
    cryptoInterval: "1h",
    cryptoLimit: 168,
  },
  "1M": {
    shortLabel: "1M",
    menuLabel: "1 month",
    group: "days",
    displayHours: 30 * 24,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 60,
    refreshMs: 300_000,
    cryptoInterval: "1d",
    cryptoLimit: 30,
  },
  "24H": {
    shortLabel: "24H",
    menuLabel: "24 hours",
    group: "days",
    displayHours: 24,
    requestHours: 24,
    fidelityMinutes: 1,
    refreshMs: 10_000,
    cryptoInterval: "5m",
    cryptoLimit: 288,
  },
  "7D": {
    shortLabel: "7D",
    menuLabel: "7 days",
    group: "days",
    displayHours: 7 * 24,
    requestHours: 7 * 24,
    fidelityMinutes: 60,
    refreshMs: 30_000,
    cryptoInterval: "1h",
    cryptoLimit: 168,
  },
  All: {
    shortLabel: "All",
    menuLabel: "All time",
    group: "days",
    displayHours: 10 * 365 * 24,
    requestHours: 10 * 365 * 24,
    fidelityMinutes: 1440,
    refreshMs: 300_000,
    cryptoInterval: "1d",
    cryptoLimit: 1000,
  },
} as const;

export const DETAIL_CHART_TIMEFRAME_QUICK_KEYS = ["5m", "1h", "1d"] as const;
export const TRADING_SHELL_VISIBLE_RANGE_TIMEFRAME_KEYS = [
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "4h",
  "8h",
  "12h",
  "1d",
  "3d",
  "1w",
  "1M",
] as const satisfies readonly TradingShellVisibleRangeTimeframe[];
export const TRADING_SHELL_FOOTER_TIMEFRAME_KEYS = [
  "All",
  "1m",
  "1h",
  "1d",
] as const satisfies readonly TradingShellVisibleRangeTimeframe[];
export const DEFAULT_TRADING_SHELL_VISIBLE_RANGE_TIMEFRAME: TradingShellVisibleRangeTimeframe =
  "1w";

export function getTradingShellVisibleWindowHours(
  timeframe: TradingShellVisibleRangeTimeframe,
): number {
  switch (timeframe) {
    case "1m":
      return 1 / 60;
    case "3m":
      return 3 / 60;
    case "5m":
      return 5 / 60;
    case "15m":
      return 15 / 60;
    case "30m":
      return 30 / 60;
    case "1h":
      return 1;
    case "2h":
      return 2;
    case "4h":
      return 4;
    case "8h":
      return 8;
    case "12h":
      return 12;
    case "1d":
      return 24;
    case "3d":
      return 3 * 24;
    case "1w":
      return 7 * 24;
    case "1M":
      return 30 * 24;
    case "All":
      return Number.POSITIVE_INFINITY;
  }
}

export const DETAIL_CHART_MENU_GROUPS: ReadonlyArray<{
  key: TimeframeGroup;
  label: string;
  items: readonly Timeframe[];
}> = [
  {
    key: "minutes",
    label: "Minutes",
    items: ["1m", "3m", "5m", "15m", "30m"],
  },
  { key: "hours", label: "Hours", items: ["1h", "2h", "4h", "8h", "12h"] },
  { key: "days", label: "Days", items: ["1d", "3d", "1w", "1M"] },
] as const;

export const LEGACY_CHART_TIMEFRAME_KEYS = ["24H", "7D", "1M", "All"] as const;

export function toVisibleTimeframe(timeframe: SupportedTimeframe): Timeframe {
  if (timeframe === "24H") return "1d";
  if (timeframe === "7D") return "1w";
  if (timeframe === "All") return "1M";
  return timeframe;
}
