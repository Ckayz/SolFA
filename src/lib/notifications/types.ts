export type AppNotificationKind =
  | "trade_placed"
  | "limit_filled"
  | "market_resolved"
  | "trade_win"
  | "trade_loss";

export type AppNotificationItem = {
  id: string;
  wallet: string;
  kind: AppNotificationKind;
  title: string;
  message: string;
  createdAt: number;
  read: boolean;
  dedupeKey: string;
  meta?: Record<string, unknown>;
};

export type AppNotificationInput = {
  kind: AppNotificationKind;
  title: string;
  message: string;
  dedupeKey?: string | null;
  meta?: Record<string, unknown>;
};
