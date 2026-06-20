import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Real outcome price history from the Kalshi PUBLIC candlesticks API (no auth),
// shaped like the old backend `/compare-timeseries` response so the WC outcome
// chart draws a line. Replaces the dead backend route for SolFA.
const KALSHI_PUBLIC_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const FETCH_TIMEOUT_MS = 8_000;
const MAX_TICKERS = 16; // a fixture chart needs a handful (moneyline + a few)
const CONCURRENCY = 4;
const CACHE_HEADER = "public, s-maxage=60, stale-while-revalidate=120";

type Point = { t: number; p: number };

async function fetchHistory(
  ticker: string,
  startTs: number,
  endTs: number,
  interval: number,
): Promise<Point[]> {
  const series = ticker.split("-")[0];
  if (!series) return [];
  const url =
    `${KALSHI_PUBLIC_BASE}/series/${encodeURIComponent(series)}/markets/` +
    `${encodeURIComponent(ticker)}/candlesticks` +
    `?start_ts=${startTs}&end_ts=${endTs}&period_interval=${interval}`;
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      candlesticks?: Array<Record<string, unknown>>;
    };
    const out: Point[] = [];
    for (const c of json.candlesticks ?? []) {
      const price = (c.price ?? {}) as Record<string, unknown>;
      const close = price.close_dollars ?? price.mean_dollars;
      const p = Number(close);
      const t = Number(c.end_period_ts) * 1000;
      if (Number.isFinite(t) && t > 0 && Number.isFinite(p) && p > 0) {
        out.push({ t, p });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return out;
}

export async function POST(req: Request) {
  let body: { kalshiIds?: unknown; hours?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    // empty body → no history
  }
  const tickers = Array.from(
    new Set(
      (Array.isArray(body.kalshiIds) ? body.kalshiIds : [])
        .filter((x): x is string => typeof x === "string" && x.length > 0)
        .slice(0, MAX_TICKERS),
    ),
  );
  if (tickers.length === 0) {
    return NextResponse.json(
      { results: [] },
      { headers: { "Cache-Control": CACHE_HEADER } },
    );
  }

  const endTs = Math.floor(Date.now() / 1000);
  const hours = Math.min(Math.max(Number(body.hours) || 720, 24), 720);
  const startTs = endTs - hours * 3600;

  const histories = await mapLimit(tickers, CONCURRENCY, (t) =>
    fetchHistory(t, startTs, endTs, 60),
  );
  const results = tickers.map((id, i) => ({ id, history: histories[i] }));

  return NextResponse.json(
    { results },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
