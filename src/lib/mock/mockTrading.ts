"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Demo/mock trading mode. The real Kalshi/dflow order path is blocked by a
 * backend Privy-app mismatch, so this lets the full deposit → buy/sell → fill
 * UX work locally with simulated funds + positions. ON by default; set
 * NEXT_PUBLIC_MOCK_TRADING=false to use the real backend once it's wired.
 */
export const MOCK_TRADING =
  (process.env.NEXT_PUBLIC_MOCK_TRADING ?? "true") !== "false";

export type MockPosition = {
  id: string;
  ticker: string;
  outcomeLabel: string;
  matchup: string;
  side: "YES" | "NO";
  shares: number;
  avgCents: number;
  costUsd: number;
  ts: number;
};

type MockState = {
  usdc: number;
  sol: number;
  positions: MockPosition[];
  deposit: (usdc: number, sol: number) => void;
  applyBuy: (p: Omit<MockPosition, "id" | "ts">) => void;
  applySell: (costUsd: number) => void;
  /** Close a position by id, crediting `proceedsUsd` (shares × current price) to USDC. */
  sellPosition: (id: string, proceedsUsd: number) => void;
  reset: () => void;
};

// Deterministic id (no Math.random in some sandboxes); monotonic-ish via length.
let seq = 0;
const nextId = () => `mockpos_${(seq += 1)}_${Date.now()}`;

export const useMockTrading = create<MockState>()(
  persist(
    (set) => ({
      usdc: 0,
      sol: 0,
      positions: [],
      deposit: (usdc, sol) =>
        set((s) => ({
          usdc: Math.round((s.usdc + usdc) * 100) / 100,
          sol: Math.round((s.sol + sol) * 1000) / 1000,
        })),
      applyBuy: (p) =>
        set((s) => ({
          usdc: Math.max(0, Math.round((s.usdc - p.costUsd) * 100) / 100),
          positions: [{ ...p, id: nextId(), ts: Date.now() }, ...s.positions],
        })),
      applySell: (costUsd) =>
        set((s) => ({
          usdc: Math.round((s.usdc + costUsd) * 100) / 100,
        })),
      sellPosition: (id, proceedsUsd) =>
        set((s) => ({
          usdc: Math.round((s.usdc + Math.max(0, proceedsUsd)) * 100) / 100,
          positions: s.positions.filter((p) => p.id !== id),
        })),
      reset: () => set({ usdc: 0, sol: 0, positions: [] }),
    }),
    { name: "solfa-mock-trading" },
  ),
);
