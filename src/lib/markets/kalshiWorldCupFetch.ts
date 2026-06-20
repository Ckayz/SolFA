/**
 * Server-side fetch helpers for the Kalshi World Cup feed.
 *
 * Source of truth = the Kalshi public REST API (`api.elections.kalshi.com`),
 * which serves FIFA World Cup events/markets with NO auth for reads (verified
 * live). We fan out the KXWC* series with `with_nested_markets=true` so each
 * event arrives with its child markets inlined, then `buildKalshiWorldCupData`
 * maps them to fixtures.
 *
 * The predictefy NestJS backend is still used for everything that needs the
 * platform DB / dflow (trade execution, balances, portfolio, mints). To route
 * the READ feed through the backend instead (e.g. to serve from the platform
 * DB), set KALSHI_EVENTS_VIA_BACKEND=true and ensure the backend exposes
 * `/kalshi/events?series_ticker=...&with_nested_markets=true`; we fall back to
 * the public API automatically if the backend returns nothing.
 */
import {
  kalshiCompanionEventTickers,
  WORLD_CUP_COMPANION_SUFFIXES,
} from "./worldCupCompanionResolvers";
import {
  type KalshiEventRecord,
  KALSHI_WORLD_CUP_SERIES,
  suffixFromAnchorTicker,
} from "./kalshiWorldCup";

const FETCH_TIMEOUT_MS = 12_000;
const KALSHI_PUBLIC_BASE = "https://api.elections.kalshi.com/trade-api/v2";
// Cap pages per series so a runaway cursor can't loop forever (200/page × 6 ≈
// 1200 events, far above the ~104 fixtures + companions per series).
const MAX_PAGES_PER_SERIES = 6;

function backendBase(): string {
  return (process.env.BACKEND_URL || "http://localhost:3135/api").replace(
    /\/+$/,
    "",
  );
}

function useBackendFeed(): boolean {
  return String(process.env.KALSHI_EVENTS_VIA_BACKEND ?? "").toLowerCase() ===
    "true";
}

function toRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toRecordArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          !!row && typeof row === "object" && !Array.isArray(row),
      )
    : [];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch + parse JSON with retry. Kalshi's public API rate-limits bursts (429)
 * and occasionally drops a connection; without retry a throttled anchor-series
 * request silently yields an empty feed. Retries on network error AND on
 * retryable HTTP (429/5xx) with linear backoff.
 */
async function fetchJson(
  url: string,
  attempts = 3,
): Promise<Record<string, unknown> | null> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) return toRecord(await res.json());
      // Retry throttles / transient server errors; give up on 4xx (except 429).
      if (res.status !== 429 && res.status < 500) return null;
    } catch {
      // network/timeout → retry
    }
    if (i < attempts - 1) await sleep(250 * (i + 1));
  }
  return null;
}

/** Run async tasks with bounded concurrency (gentle on the Kalshi rate limit). */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const idx = next++;
      out[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return out;
}

/** Pull the events array out of whatever envelope the source returns. */
function eventsFromPayload(
  payload: Record<string, unknown> | null,
): KalshiEventRecord[] {
  if (!payload) return [];
  const events = toRecordArray(payload.events);
  if (events.length > 0) return events as KalshiEventRecord[];
  const single = toRecord(payload.event);
  if (single) return [single as KalshiEventRecord];
  const data = toRecord(payload.data);
  if (data) {
    const nested = toRecordArray(data.events);
    if (nested.length > 0) return nested as KalshiEventRecord[];
  }
  if (Array.isArray(payload.data)) {
    return toRecordArray(payload.data) as KalshiEventRecord[];
  }
  const markets = toRecordArray(payload.markets);
  if (markets.length > 0) return groupMarketsIntoEvents(markets);
  return [];
}

/** Group a flat market list into nested-market events keyed by event_ticker. */
function groupMarketsIntoEvents(
  markets: Record<string, unknown>[],
): KalshiEventRecord[] {
  const byEvent = new Map<string, KalshiEventRecord>();
  for (const m of markets) {
    const ticker = String(
      m.event_ticker ?? m.eventTicker ?? m.event_event_ticker ?? "",
    ).trim();
    if (!ticker) continue;
    const existing = byEvent.get(ticker);
    if (existing) {
      (existing.markets as Record<string, unknown>[]).push(m);
    } else {
      byEvent.set(ticker, {
        event_ticker: ticker,
        title: String(m.event_title ?? m.title ?? ""),
        event_title: String(m.event_title ?? ""),
        markets: [m],
      });
    }
  }
  return Array.from(byEvent.values());
}

// ── Public Kalshi API (primary) ──

function publicSeriesUrl(series: string, cursor?: string): string {
  const params = new URLSearchParams({
    series_ticker: series,
    with_nested_markets: "true",
    status: "open",
    limit: "200",
  });
  if (cursor) params.set("cursor", cursor);
  return `${KALSHI_PUBLIC_BASE}/events?${params.toString()}`;
}

function publicEventDetailUrl(eventTicker: string): string {
  const params = new URLSearchParams({ with_nested_markets: "true" });
  return `${KALSHI_PUBLIC_BASE}/events/${encodeURIComponent(
    eventTicker,
  )}?${params.toString()}`;
}

/** Fetch every open event for one series, following the Kalshi cursor. */
async function fetchSeriesEventsPublic(
  series: string,
): Promise<KalshiEventRecord[]> {
  const out: KalshiEventRecord[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES_PER_SERIES; page++) {
    const payload = await fetchJson(publicSeriesUrl(series, cursor));
    if (!payload) break;
    out.push(...eventsFromPayload(payload));
    const next = String(payload.cursor ?? "").trim();
    if (!next) break;
    cursor = next;
  }
  return out;
}

// ── Backend feed (optional, platform-DB) ──

function backendSeriesUrl(series: string): string {
  const params = new URLSearchParams({
    series_ticker: series,
    with_nested_markets: "true",
    status: "open",
    limit: "200",
  });
  return `${backendBase()}/kalshi/events?${params.toString()}`;
}

function backendEventDetailUrl(eventTicker: string): string {
  const params = new URLSearchParams({ with_nested_markets: "true" });
  return `${backendBase()}/kalshi/events/${encodeURIComponent(
    eventTicker,
  )}?${params.toString()}`;
}

async function fetchSeriesEvents(series: string): Promise<KalshiEventRecord[]> {
  if (useBackendFeed()) {
    const payload = await fetchJson(backendSeriesUrl(series));
    const rows = eventsFromPayload(payload);
    if (rows.length > 0) return rows;
    // backend had nothing / route missing → fall back to public API
  }
  return fetchSeriesEventsPublic(series);
}

async function fetchEventDetail(
  eventTicker: string,
): Promise<KalshiEventRecord[]> {
  if (useBackendFeed()) {
    const payload = await fetchJson(backendEventDetailUrl(eventTicker));
    const rows = eventsFromPayload(payload);
    if (rows.length > 0) return rows;
  }
  return eventsFromPayload(await fetchJson(publicEventDetailUrl(eventTicker)));
}

/**
 * Fan out every KXWC* series and return a flat list of events (anchors +
 * companions), each carrying its nested child markets.
 */
export async function fetchKalshiWorldCupEvents(): Promise<KalshiEventRecord[]> {
  // Bounded concurrency (3) instead of a 9-way burst — Kalshi throttles bursts,
  // and a dropped anchor-series (KXWCGAME) request would empty the whole feed.
  const perSeries = await mapLimit(KALSHI_WORLD_CUP_SERIES, 3, (series) =>
    fetchSeriesEvents(series),
  );

  const seen = new Set<string>();
  const out: KalshiEventRecord[] = [];
  for (const rows of perSeries) {
    for (const event of rows) {
      const ticker = String(
        event.event_ticker ?? event.eventTicker ?? "",
      ).trim();
      const key = ticker || JSON.stringify(event).slice(0, 64);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(event);
    }
  }
  return out;
}

/**
 * Fetch ONE fixture: the `KXWCGAME-<suffix>` anchor event plus all its companion
 * events (resolved via `kalshiCompanionEventTickers`).
 */
export async function fetchKalshiWorldCupFixtureBundle(slug: string): Promise<{
  anchor: KalshiEventRecord | null;
  companions: KalshiEventRecord[];
}> {
  const anchorTicker = String(slug ?? "").trim();
  if (!anchorTicker) return { anchor: null, companions: [] };

  const anchorEvents = await fetchEventDetail(anchorTicker);
  const anchor =
    anchorEvents.find(
      (e) =>
        String(e.event_ticker ?? e.eventTicker ?? "").trim() === anchorTicker,
    ) ??
    anchorEvents[0] ??
    null;

  // Resolve every companion event ticker for this fixture across all suffixes.
  const companionTickers = new Set<string>();
  const baseSuffix = suffixFromAnchorTicker(anchorTicker);
  if (baseSuffix) {
    for (const suffix of WORLD_CUP_COMPANION_SUFFIXES) {
      for (const ticker of kalshiCompanionEventTickers([anchorTicker], suffix)) {
        companionTickers.add(ticker);
      }
    }
  }

  const companionLists = await mapLimit(
    Array.from(companionTickers),
    3,
    (ticker) => fetchEventDetail(ticker),
  );
  const companions: KalshiEventRecord[] = [];
  for (const rows of companionLists) companions.push(...rows);

  return { anchor: anchor ?? null, companions };
}
