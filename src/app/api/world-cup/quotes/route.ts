import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Live World Cup outcome prices straight from the Kalshi PUBLIC API (no auth,
// no backend). Polled by `useWorldCupLiveOdds` keyed by market ticker. Replaces
// the old backend `/quote` poll that timed out and flooded the dev overlay.
const KALSHI_PUBLIC_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const FETCH_TIMEOUT_MS = 8_000;
const CHUNK = 20; // keep the ?tickers= query string short
// Live prices change fast; allow a brief CDN cache but keep it tight.
const CACHE_HEADER = "public, s-maxage=5, stale-while-revalidate=10";

function toCents(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  // Kalshi public returns dollars (0..1); normalize to cents (0..100).
  if (n >= 0 && n <= 1) return Math.round(n * 100);
  if (n > 1 && n <= 100) return Math.round(n);
  return null;
}

async function fetchChunk(
  tickers: string[],
): Promise<Record<string, { bidCents: number | null; askCents: number | null; lastCents: number | null }>> {
  const out: Record<
    string,
    { bidCents: number | null; askCents: number | null; lastCents: number | null }
  > = {};
  const url = `${KALSHI_PUBLIC_BASE}/markets?tickers=${encodeURIComponent(
    tickers.join(","),
  )}`;
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return out;
    const json = (await res.json()) as {
      markets?: Array<Record<string, unknown>>;
    };
    for (const m of json.markets ?? []) {
      const ticker = String(m.ticker ?? "").trim();
      if (!ticker) continue;
      out[ticker] = {
        askCents: toCents(m.yes_ask_dollars ?? m.yes_ask),
        bidCents: toCents(m.yes_bid_dollars ?? m.yes_bid),
        lastCents: toCents(m.last_price_dollars ?? m.last_price),
      };
    }
  } catch {
    // best-effort; caller falls back to the REST snapshot price
  }
  return out;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get("tickers") ?? "").trim();
  const tickers = raw
    ? Array.from(new Set(raw.split(",").map((t) => t.trim()).filter(Boolean)))
    : [];
  if (tickers.length === 0) {
    return NextResponse.json({ quotes: {} }, { headers: { "Cache-Control": CACHE_HEADER } });
  }

  const chunks: string[][] = [];
  for (let i = 0; i < tickers.length; i += CHUNK) {
    chunks.push(tickers.slice(i, i + CHUNK));
  }
  const results = await Promise.all(chunks.map((c) => fetchChunk(c)));
  const quotes = Object.assign({}, ...results) as Record<
    string,
    { bidCents: number | null; askCents: number | null; lastCents: number | null }
  >;

  return NextResponse.json(
    { quotes },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
