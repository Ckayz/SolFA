"use client";

import { useQuery } from "@tanstack/react-query";

export type OutcomeHistoryPoint = { t: number; p: number };

export type OutcomeHistoryVenueIds = {
  polyIds?: Array<string | null | undefined>;
  kalshiIds?: Array<string | null | undefined>;
  sxbetIds?: Array<string | null | undefined>;
  opinionIds?: Array<string | null | undefined>;
  predictfunIds?: Array<string | null | undefined>;
  limitlessIds?: Array<string | null | undefined>;
  geminiIds?: Array<string | null | undefined>;
};

const clean = (xs: Array<string | null | undefined> | undefined): string[] =>
  (xs ?? []).filter((x): x is string => Boolean(x));

// Per-venue price history for a fixture's outcome instruments, fetched in ONE
// call via the backend `/compare-timeseries` route (the same source the trade
// detail chart uses). Returns a Map of `id -> [{t, p}]` (p = 0..1 probability),
// keyed by the bare instrument id (poly token / kalshi ticker / sxbet hash) —
// the route echoes ids back prefixed as `<provider>:<id>`, which is stripped.
export function useWorldCupOutcomeHistory(req: OutcomeHistoryVenueIds): {
  historyByToken: Map<string, OutcomeHistoryPoint[]>;
  loading: boolean;
} {
  const polyIds = clean(req.polyIds);
  const kalshiIds = clean(req.kalshiIds);
  const sxbetIds = clean(req.sxbetIds);
  const opinionIds = clean(req.opinionIds);
  const predictfunIds = clean(req.predictfunIds);
  const limitlessIds = clean(req.limitlessIds);
  const geminiIds = clean(req.geminiIds);
  const all = [
    ...polyIds,
    ...kalshiIds,
    ...sxbetIds,
    ...opinionIds,
    ...predictfunIds,
    ...limitlessIds,
    ...geminiIds,
  ];
  const total = all.length;
  const key = all.slice().sort().join(",");

  const query = useQuery<Map<string, OutcomeHistoryPoint[]>>({
    queryKey: ["wc-outcome-history", key],
    queryFn: async () => {
      // Same-origin local route backed by the Kalshi public candlesticks API
      // (the backend `/compare-timeseries` doesn't exist for SolFA).
      const res = await fetch(`/api/world-cup/timeseries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          polyIds,
          kalshiIds,
          geminiIds,
          myriadRefs: [],
          opinionIds,
          predictfunIds,
          limitlessIds,
          sxbetIds,
          hydromancerIds: [],
          interval: "max",
          fidelity: 60,
          hours: 720,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const results: Array<{ id?: unknown; history?: unknown }> = Array.isArray(
        json?.results,
      )
        ? json.results
        : [];
      const map = new Map<string, OutcomeHistoryPoint[]>();
      for (const r of results) {
        // Strip the `<provider>:` prefix → key by the bare instrument id.
        const id = String(r.id ?? "").replace(/^[a-z]+:/i, "");
        if (!id) continue;
        const pts = (Array.isArray(r.history) ? r.history : [])
          .map((row: { t?: unknown; p?: unknown }) => ({
            t: Number(row.t),
            p: Number(row.p),
          }))
          .filter(
            (row: OutcomeHistoryPoint) =>
              Number.isFinite(row.t) && row.t > 0 && Number.isFinite(row.p),
          );
        map.set(id, pts);
      }
      return map;
    },
    enabled: total > 0,
    staleTime: 10_000,
    refetchInterval: total > 0 ? 30_000 : false,
    refetchOnWindowFocus: false,
  });

  return {
    historyByToken: query.data ?? new Map(),
    loading: query.isLoading && total > 0,
  };
}
