import { type NextRequest, NextResponse } from "next/server";

import { fetchKalshiWorldCupFixtureBundle } from "@/lib/markets/kalshiWorldCupFetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Kalshi-only event-markets shim. The trade infra's `fetchCompareEventModel`
// calls `/api/event-markets?source=compare-cluster&eventKey=<ticker>`. We answer
// with a Kalshi compare envelope built from the fixture bundle so the World Cup
// trade panel renders real Kalshi prices.
//
// TODO(solfa): this only covers the World Cup KXWC* fixture path. A full
// single/compare event-markets proxy (other sources) is Phase D work.

function backendBase(): string {
  return (process.env.BACKEND_URL || "http://localhost:3135/api").replace(
    /\/+$/,
    "",
  );
}

function str(value: unknown): string {
  return String(value ?? "").trim();
}

function eventMarkets(e: Record<string, unknown> | null): Record<string, unknown>[] {
  if (!e) return [];
  const direct = Array.isArray(e.markets) ? e.markets : null;
  const nested = Array.isArray(
    (e.event as Record<string, unknown> | undefined)?.markets,
  )
    ? ((e.event as Record<string, unknown>).markets as unknown[])
    : null;
  const rows = (direct ?? nested ?? []) as unknown[];
  return rows.filter(
    (row): row is Record<string, unknown> =>
      !!row && typeof row === "object" && !Array.isArray(row),
  );
}

async function kalshiCompareEnvelope(
  eventKey: string,
): Promise<Record<string, unknown> | null> {
  const { anchor } = await fetchKalshiWorldCupFixtureBundle(eventKey);
  if (!anchor) return null;

  const markets = eventMarkets(anchor);
  if (markets.length === 0) return null;

  const eventTitle = str(
    anchor.title ??
      anchor.event_title ??
      (anchor.event as Record<string, unknown> | undefined)?.title,
  );

  const rows = markets.map((m) => ({
    poly_market_key: str(m.ticker),
    poly_question_raw: str(m.yes_sub_title ?? m.title),
    kalshi_market: m,
  }));

  return {
    cluster: {
      cluster_id: eventKey,
      cluster_title: eventTitle || eventKey,
      category: str(anchor.event_category) || null,
    },
    rows,
  };
}

async function proxyBackend(request: NextRequest): Promise<Response> {
  const target = `${backendBase()}/event-markets${new URL(request.url).search}`;
  try {
    const res = await fetch(target, {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: { "content-type": "application/json" },
    });
  } catch {
    return NextResponse.json({ error: "backend_timeout" }, { status: 504 });
  }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const source = url.searchParams.get("source") ?? "";
  const eventKey = url.searchParams.get("eventKey") ?? "";

  if (
    (source === "compare-cluster" || source === "single-kalshi") &&
    /^KXWC/i.test(eventKey)
  ) {
    try {
      const envelope = await kalshiCompareEnvelope(eventKey);
      if (envelope) return NextResponse.json(envelope);
    } catch {
      // fall through to backend proxy
    }
  }

  return proxyBackend(request);
}

export async function POST(request: NextRequest) {
  return proxyBackend(request);
}
