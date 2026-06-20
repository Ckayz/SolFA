import { NextResponse } from "next/server";

import { fetchWorldCupScorePayloads } from "@/lib/markets/worldCupApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Live World Cup match scores from the open World Cup data API (worldcup26.ir),
// polled by `useWorldCupScores`. Replaces the TxOdds SSE SolFA had no backend for.
const CACHE_HEADER = "public, s-maxage=15, stale-while-revalidate=30";

export async function GET() {
  const scores = await fetchWorldCupScorePayloads();
  return NextResponse.json(
    { scores },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
