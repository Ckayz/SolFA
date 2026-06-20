"use client";

import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import type { ActivePositionRow } from "@/components/activity/tables/ActivePositionsTable";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { MOCK_TRADING, useMockTrading } from "@/lib/mock/mockTrading";
import type { WorldCupFixtureCluster } from "@/lib/markets/worldCup";

// TODO(solfa): Kalshi/dflow positions. The full predictefy hook layered in the
// Polymarket portfolio wallet (Safe/deposit/legacy) addresses + cross-venue
// conditionId matching. This Kalshi-only version reads the connected user's
// `/api/portfolio` active positions keyed by Kalshi market ticker. Phase D
// should verify the backend portfolio shape for dflow Kalshi positions.

type PortfolioResponse = {
  tables?: {
    activePositions?: ActivePositionRow[];
  };
};

export type WorldCupPositions = {
  rows: ActivePositionRow[];
  totalValue: number;
  totalPnl: number;
  isAuthenticated: boolean;
  isLoading: boolean;
};

export function useWorldCupPositions(
  clusters: WorldCupFixtureCluster[],
): WorldCupPositions {
  const { isAuthenticated, address } = useRequireAuth();
  const mockPositions = useMockTrading((s) => s.positions);

  // Map ticker → live price (0..1) + flag + matchup from the loaded fixtures,
  // so mock positions show real-time value/PnL.
  const tickerMeta = React.useMemo(() => {
    const map = new Map<
      string,
      { price: number; image: string | null; matchup: string }
    >();
    for (const c of clusters) {
      const tokens = c.outcomeTokenIds ?? [];
      const prices = c.outcomePricesJson ?? [];
      const last = tokens.length - 1;
      tokens.forEach((t, i) => {
        const key = t?.trim().toLowerCase();
        if (!key) return;
        const image =
          i === 0
            ? (c.wcHome?.logo ?? null)
            : i === last
              ? (c.wcAway?.logo ?? null)
              : null;
        map.set(key, {
          price: Number(prices[i] ?? 0),
          image,
          matchup: c.title ?? "",
        });
      });
    }
    return map;
  }, [clusters]);

  const mockRows = React.useMemo<ActivePositionRow[]>(() => {
    return mockPositions.map((p) => {
      const meta = tickerMeta.get(p.ticker.toLowerCase());
      const curPrice = meta ? meta.price : p.avgCents / 100;
      const currentValue = p.shares * curPrice;
      const cashPnl = currentValue - p.costUsd;
      return {
        // Use the unique mock id so Sell targets THIS position (not the ticker,
        // which can repeat across multiple buys).
        eventId: p.id,
        marketId: p.id,
        conditionId: p.id,
        title: meta?.matchup || p.matchup,
        marketTitle: p.outcomeLabel,
        outcome: p.outcomeLabel,
        outcomeSide: p.side,
        provider: "kalshi",
        size: p.shares,
        avgPrice: p.avgCents / 100,
        curPrice,
        initialValue: p.costUsd,
        currentValue,
        cashPnl,
        percentPnl: p.costUsd > 0 ? (cashPnl / p.costUsd) * 100 : 0,
        image: meta?.image ?? null,
        icon: meta?.image ?? null,
      } satisfies ActivePositionRow;
    });
  }, [mockPositions, tickerMeta]);

  const { data, isLoading } = useQuery({
    queryKey: ["wc-positions", address],
    enabled: !!isAuthenticated && !!address,
    staleTime: 10_000,
    refetchInterval: 15_000,
    queryFn: async (): Promise<PortfolioResponse> => {
      const params = new URLSearchParams({
        sections: "active_positions",
        positionsLimit: "200",
        closedLimit: "0",
        activityLimit: "0",
      });
      if (address) params.set("wallet", address);
      const res = await fetch(`/api/portfolio?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`portfolio_${res.status}`);
      return (await res.json()) as PortfolioResponse;
    },
  });

  // Set of WC Kalshi market tickers (lower-cased) from the loaded fixtures.
  // outcomeTokenIds holds Kalshi market tickers in the Kalshi mapper.
  const wcTickers = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of clusters) {
      for (const t of c.outcomeTokenIds ?? []) {
        const v = t?.trim().toLowerCase();
        if (v) set.add(v);
      }
    }
    return set;
  }, [clusters]);

  const realRows = React.useMemo<ActivePositionRow[]>(() => {
    const all = (data?.tables?.activePositions ?? []) as ActivePositionRow[];
    if (wcTickers.size === 0) return [];
    return all.filter((r) => {
      const ticker = String(r.marketId ?? r.conditionId ?? "")
        .trim()
        .toLowerCase();
      return !!ticker && wcTickers.has(ticker);
    });
  }, [data, wcTickers]);

  const rows = MOCK_TRADING ? mockRows : realRows;

  const totalValue = React.useMemo(
    () => rows.reduce((sum, r) => sum + (r.currentValue ?? 0), 0),
    [rows],
  );
  const totalPnl = React.useMemo(
    () => rows.reduce((sum, r) => sum + (r.cashPnl ?? 0), 0),
    [rows],
  );

  return {
    rows,
    totalValue,
    totalPnl,
    // Demo mode: always "authenticated" so positions render after a mock buy.
    isAuthenticated: MOCK_TRADING ? true : !!isAuthenticated,
    isLoading: MOCK_TRADING ? false : isLoading,
  };
}
