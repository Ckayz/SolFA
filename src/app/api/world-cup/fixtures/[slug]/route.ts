import { NextResponse } from "next/server";

import { kalshiEventToCluster } from "@/lib/markets/kalshiWorldCup";
import { fetchKalshiWorldCupFixtureBundle } from "@/lib/markets/kalshiWorldCupFetch";
import {
  enrichClusterTeams,
  fetchWorldCupTeamMap,
} from "@/lib/markets/worldCupApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_HEADER = "public, s-maxage=30, stale-while-revalidate=60";

// Full single-fixture cluster (incl. heavy companion data — exact scores,
// corners, team totals, etc.) that the list endpoint strips. Loaded lazily by
// the match detail view so the grid never ships the heavy data for all fixtures.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slug) {
    return NextResponse.json({ error: "missing_slug" }, { status: 400 });
  }

  try {
    const [{ anchor, companions }, teamMap] = await Promise.all([
      fetchKalshiWorldCupFixtureBundle(slug),
      fetchWorldCupTeamMap(),
    ]);
    if (!anchor) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    const built = kalshiEventToCluster(anchor, companions);
    if (!built) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    const cluster = enrichClusterTeams(built, teamMap);

    return NextResponse.json(
      { cluster },
      { headers: { "Cache-Control": CACHE_HEADER } },
    );
  } catch {
    return NextResponse.json(
      { error: "world_cup_fixture_fetch_failed" },
      { status: 502 },
    );
  }
}
