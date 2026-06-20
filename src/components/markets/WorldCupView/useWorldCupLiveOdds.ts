"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { getProviderDisplayCents } from "@/features/trade/model";
import type { WorldCupFixtureCluster } from "@/lib/markets/worldCup";

// Per-outcome live cents (0..100), keyed by Kalshi MARKET TICKER (the same value
// stored in `cluster.outcomeTokenIds` by the Kalshi mapper).
export type LiveCentsByToken = Map<string, number>;

// Live Kalshi odds for World Cup outcome tickers.
//
// Polls the local `/api/world-cup/quotes` route, which reads the Kalshi PUBLIC
// market API by ticker (no auth, no backend). This replaced the old backend
// `/quote` poll that timed out (12s) and flooded the dev overlay with errors.
const MAX_STREAM_MARKETS = 40;
const POLL_MS = 12_000;

type QuoteResponse = {
  quotes?: Record<
    string,
    {
      bidCents?: number | null;
      askCents?: number | null;
      lastCents?: number | null;
    }
  >;
};

export function useWorldCupLiveOdds(
  clusters: WorldCupFixtureCluster[],
  marketType: "moneyline" | "spreads" | "totals" = "moneyline",
): LiveCentsByToken {
  // Soonest-first ticker list (clusters arrive pre-sorted by kickoff), capped.
  const tickers = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (token: string | null | undefined): boolean => {
      if (!token || seen.has(token)) return true;
      seen.add(token);
      out.push(token);
      return out.length < MAX_STREAM_MARKETS;
    };
    const addMoneyline = (c: WorldCupFixtureCluster): boolean => {
      for (const token of c.outcomeTokenIds ?? []) {
        if (!add(token)) return false;
      }
      return true;
    };
    const addTotals = (c: WorldCupFixtureCluster): boolean => {
      for (const t of c.totals ?? []) {
        if (!add(t.overToken) || !add(t.underToken)) return false;
      }
      return true;
    };
    const addSpreads = (c: WorldCupFixtureCluster): boolean => {
      for (const s of c.spreads ?? []) {
        if (!add(s.homeToken) || !add(s.awayToken)) return false;
      }
      return true;
    };
    const order =
      marketType === "totals"
        ? [addTotals, addMoneyline, addSpreads]
        : marketType === "spreads"
          ? [addSpreads, addMoneyline, addTotals]
          : [addMoneyline, addTotals, addSpreads];
    for (const addType of order) {
      for (const cluster of clusters) {
        if (!addType(cluster)) return out;
      }
    }
    return out;
  }, [clusters, marketType]);

  const marketsKey = useMemo(() => tickers.slice().sort().join(","), [tickers]);

  const [centsByToken, setCentsByToken] = useState<LiveCentsByToken>(
    () => new Map(),
  );
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const ids = marketsKey ? marketsKey.split(",") : [];
    if (ids.length === 0) {
      setCentsByToken(new Map());
      return;
    }

    let disposed = false;

    const poll = async () => {
      try {
        // Same-origin LOCAL route (Kalshi public prices) — NOT the backend api
        // client, so it never hits the missing backend `/quote`.
        const resp = await fetch(
          `/api/world-cup/quotes?tickers=${encodeURIComponent(ids.join(","))}`,
          { signal: AbortSignal.timeout(8_000) },
        );
        if (!resp.ok) return;
        const res = (await resp.json()) as QuoteResponse;
        if (disposed) return;
        const next = new Map<string, number>();
        for (const [ticker, row] of Object.entries(res?.quotes ?? {})) {
          if (!ticker || !row) continue;
          const cents = getProviderDisplayCents(
            {
              bidCents: row.bidCents ?? null,
              askCents: row.askCents ?? null,
              lastCents: row.lastCents ?? null,
            },
            "kalshi",
          );
          if (cents != null) next.set(ticker, cents);
        }
        if (next.size > 0) setCentsByToken(next);
      } catch {
        // Best-effort; the card falls back to the REST snapshot price.
      }
    };

    void poll();
    timerRef.current = window.setInterval(() => void poll(), POLL_MS);

    return () => {
      disposed = true;
      if (timerRef.current != null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [marketsKey]);

  return centsByToken;
}
