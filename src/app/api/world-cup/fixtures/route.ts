import { NextResponse } from "next/server";

import { buildKalshiWorldCupData } from "@/lib/markets/kalshiWorldCup";
import { fetchKalshiWorldCupEvents } from "@/lib/markets/kalshiWorldCupFetch";
import {
  enrichClusterTeams,
  fetchWorldCupStandings,
  fetchWorldCupTeamMap,
} from "@/lib/markets/worldCupApi";
import { toListCluster } from "@/lib/markets/worldCup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Revalidate the Kalshi fan-out at most every 30s; live odds come from the
// streaming/poll layer, not this structural payload.
const CACHE_HEADER = "public, s-maxage=30, stale-while-revalidate=60";

type FixturesPayload = {
  clusters: ReturnType<typeof toListCluster>[];
  standings: ReturnType<typeof buildKalshiWorldCupData>["standings"];
  outrights: ReturnType<typeof buildKalshiWorldCupData>["outrights"];
  count: number;
};

// Last successful (non-empty) payload, kept in module memory. The 9-series Kalshi
// public fan-out occasionally throttles and a single bad fetch would otherwise
// surface as "No fixtures". Serving the last-good payload on a transient failure
// keeps the grid stable. (Survives across requests within a warm server; the
// s-maxage CDN cache covers cold starts in prod.)
let lastGood: { payload: FixturesPayload; ts: number } | null = null;
const LAST_GOOD_TTL_MS = 5 * 60_000;

function freshLastGood(): FixturesPayload | null {
  if (!lastGood) return null;
  // Date.now() in a route handler is fine (not a workflow script).
  return Date.now() - lastGood.ts < LAST_GOOD_TTL_MS ? lastGood.payload : null;
}

export async function GET() {
  try {
    // Kalshi fan-out (fixtures/odds) + the World Cup API standings in parallel.
    // Standings degrade to {} on failure, so a slow/down upstream never breaks
    // the fixtures payload.
    const [events, apiStandings, teamMap] = await Promise.all([
      fetchKalshiWorldCupEvents(),
      fetchWorldCupStandings(),
      fetchWorldCupTeamMap(),
    ]);
    const { clusters, outrights } = buildKalshiWorldCupData(events);
    const standings = apiStandings;
    const listClusters = clusters
      .map(toListCluster)
      .map((c) => enrichClusterTeams(c, teamMap));

    if (listClusters.length > 0) {
      const payload: FixturesPayload = {
        clusters: listClusters,
        standings,
        outrights,
        count: listClusters.length,
      };
      lastGood = { payload, ts: Date.now() };
      return NextResponse.json(payload, {
        headers: { "Cache-Control": CACHE_HEADER },
      });
    }

    // Zero anchors this round (likely a throttled KXWCGAME fetch) — serve the
    // last good payload rather than flashing an empty grid.
    const stale = freshLastGood();
    if (stale) {
      return NextResponse.json(
        { ...stale, stale: true },
        { headers: { "Cache-Control": CACHE_HEADER } },
      );
    }
    return NextResponse.json(
      { clusters: [], standings, outrights, count: 0 },
      { headers: { "Cache-Control": CACHE_HEADER } },
    );
  } catch {
    const stale = freshLastGood();
    if (stale) {
      return NextResponse.json(
        { ...stale, stale: true },
        { headers: { "Cache-Control": CACHE_HEADER } },
      );
    }
    return NextResponse.json(
      {
        clusters: [],
        standings: {},
        outrights: [],
        count: 0,
        error: "world_cup_fetch_failed",
      },
      { status: 502 },
    );
  }
}
