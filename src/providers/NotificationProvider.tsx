"use client";

import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useToast } from "@/components/shared/Toast";
import type {
  AppNotificationInput,
  AppNotificationItem,
  AppNotificationKind,
} from "@/lib/notifications/types";
import { useWallet } from "@/providers/WalletContext";

// SolFA is Kalshi-only. predictefy's NotificationProvider polled the Polymarket
// portfolio + CLOB open-orders via useTrading() — both removed here. This keeps
// the per-wallet notification store + dedupe and listens for the
// `glide:kalshi:*` CustomEvents fired by GlideProvider to surface deposit /
// withdraw toasts + notifications.

declare global {
  interface Window {
    __notifyTest?: (input?: Partial<AppNotificationInput>) => void;
    __notifyClearAll?: () => void;
  }
}

type NotificationContextValue = {
  items: AppNotificationItem[];
  unreadCount: number;
  pushNotification: (input: AppNotificationInput) => void;
  markAllRead: () => void;
  markRead: (id: string) => void;
  clearAll: () => void;
};

const STORAGE_PREFIX = "notifications:v1";
const NOTIFIED_PREFIX = "notifications:v1:notified";
const MAX_ITEMS = 100;
const MAX_NOTIFIED = 5000;
const DEDUPE_COOLDOWN_MS = 60_000;
// These kinds are one-time events: once fired for a given dedupeKey, never re-fire,
// even across sessions.
const PERSISTENT_DEDUPE_KINDS = new Set<AppNotificationKind>([
  "limit_filled",
  "market_resolved",
  "trade_win",
  "trade_loss",
]);

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
);

function safeLower(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function compactText(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function storageKeyForWallet(wallet: string | null): string | null {
  if (!wallet) return null;
  return `${STORAGE_PREFIX}:${safeLower(wallet)}`;
}

function loadItems(wallet: string | null): AppNotificationItem[] {
  const key = storageKeyForWallet(wallet);
  if (!key || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is AppNotificationItem =>
        Boolean(x && typeof x === "object"),
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function saveItems(wallet: string | null, items: AppNotificationItem[]) {
  const key = storageKeyForWallet(wallet);
  if (!key || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // ignore storage failures
  }
}

function notifiedKeyForWallet(wallet: string | null): string | null {
  if (!wallet) return null;
  return `${NOTIFIED_PREFIX}:${safeLower(wallet)}`;
}

function loadNotifiedKeys(wallet: string | null): {
  set: Set<string>;
  existed: boolean;
} {
  const key = notifiedKeyForWallet(wallet);
  if (!key || typeof window === "undefined")
    return { set: new Set(), existed: false };
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) return { set: new Set(), existed: false };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { set: new Set(), existed: true };
    return {
      set: new Set(parsed.filter((x): x is string => typeof x === "string")),
      existed: true,
    };
  } catch {
    return { set: new Set(), existed: false };
  }
}

function saveNotifiedKeys(wallet: string | null, set: Set<string>) {
  const key = notifiedKeyForWallet(wallet);
  if (!key || typeof window === "undefined") return;
  const arr =
    set.size > MAX_NOTIFIED
      ? Array.from(set).slice(-MAX_NOTIFIED)
      : Array.from(set);
  try {
    window.localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    // ignore storage failures
  }
}

function notificationId(prefix: string): string {
  return `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
}

function shortRelativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${Math.max(1, secs)}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const toast = useToast();
  // SolFA's per-wallet store keys on the Solana address (the Kalshi wallet).
  const { solanaAddress } = useWallet();

  const wallet = safeLower(solanaAddress);
  const [items, setItems] = useState<AppNotificationItem[]>([]);

  const itemsRef = useRef<AppNotificationItem[]>([]);
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    const loadedItems = loadItems(wallet);
    setItems(loadedItems);
    const { set, existed } = loadNotifiedKeys(wallet);
    if (!existed) {
      for (const item of loadedItems) {
        if (item.dedupeKey) set.add(item.dedupeKey);
      }
      saveNotifiedKeys(wallet, set);
    }
    notifiedKeysRef.current = set;
  }, [wallet]);

  useEffect(() => {
    saveItems(wallet, items);
  }, [wallet, items]);

  const pushNotification = useCallback(
    (input: AppNotificationInput) => {
      if (!wallet) return;
      const now = Date.now();
      const dedupeKey =
        compactText(
          input.dedupeKey || `${input.kind}|${input.title}|${input.message}`,
        ) || input.kind;

      if (PERSISTENT_DEDUPE_KINDS.has(input.kind)) {
        if (notifiedKeysRef.current.has(dedupeKey)) return;
        notifiedKeysRef.current.add(dedupeKey);
        saveNotifiedKeys(wallet, notifiedKeysRef.current);
      } else {
        const existing = itemsRef.current.find(
          (item) => item.dedupeKey === dedupeKey,
        );
        if (existing && now - existing.createdAt < DEDUPE_COOLDOWN_MS) return;
      }

      const next: AppNotificationItem = {
        id: notificationId(input.kind),
        wallet,
        kind: input.kind,
        title: compactText(input.title) || "Notification",
        message: compactText(input.message) || "",
        createdAt: now,
        read: false,
        dedupeKey,
        meta: input.meta ?? {},
      };

      setItems((prev) => [next, ...prev].slice(0, MAX_ITEMS));
      toast.showInfo(next.message, next.title);
    },
    [toast, wallet],
  );

  const markAllRead = useCallback(() => {
    setItems((prev) =>
      prev.map((item) => (item.read ? item : { ...item, read: true })),
    );
  }, []);

  const markRead = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  const unreadCount = useMemo(
    () => items.reduce((sum, item) => sum + (item.read ? 0 : 1), 0),
    [items],
  );

  // Deposits/withdrawals now go through Privy's native funding modal (Glide
  // removed); balances refresh via the funding flow's onUserExited callback.

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (process.env.NODE_ENV === "production") return;

    window.__notifyTest = (input) => {
      pushNotification({
        kind: input?.kind ?? "trade_placed",
        title: input?.title ?? "Test Notification",
        message:
          input?.message ?? `UI test at ${new Date().toLocaleTimeString()}`,
        dedupeKey: input?.dedupeKey ?? `dev-test|${Date.now()}`,
        meta: input?.meta ?? { source: "dev-console" },
      });
    };

    window.__notifyClearAll = () => {
      clearAll();
    };

    return () => {
      delete window.__notifyTest;
      delete window.__notifyClearAll;
    };
  }, [clearAll, pushNotification]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      items,
      unreadCount,
      pushNotification,
      markAllRead,
      markRead,
      clearAll,
    }),
    [clearAll, items, markAllRead, markRead, pushNotification, unreadCount],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context)
    throw new Error(
      "useNotifications must be used within NotificationProvider",
    );
  return context;
}

export function notificationTimeLabel(createdAt: number): string {
  return shortRelativeTime(createdAt);
}
