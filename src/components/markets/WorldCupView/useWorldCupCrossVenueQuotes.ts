"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { TradeProvider } from "@/features/trade/model";
import { api } from "@/lib/api/client";
import type { WorldCupProviderQuote } from "./worldCupCrossMatching";

export type WorldCupQuoteSubscription = {
  key: string;
  provider: TradeProvider;
  market: string;
};

type BackendQuoteFrame = {
  type?: string;
  key?: unknown;
  provider?: unknown;
  market?: unknown;
  bidCents?: unknown;
  askCents?: unknown;
  lastCents?: unknown;
  asOfISO?: unknown;
};

const QUOTES_STREAM_PATH = "/market-data/quotes-stream";
const RECONNECT_DELAY_MS = 2_500;

function asProvider(value: unknown): TradeProvider | null {
  const provider = String(value ?? "").trim() as TradeProvider;
  return provider ? provider : null;
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asText(value: unknown): string {
  return String(value ?? "").trim();
}

export function encodeWorldCupQuoteSubscriptions(
  subscriptions: readonly WorldCupQuoteSubscription[],
): string {
  const seen = new Set<string>();
  const rows: WorldCupQuoteSubscription[] = [];
  for (const sub of subscriptions) {
    // Kalshi-only build: never subscribe non-Kalshi venues.
    if (sub.provider !== "kalshi") continue;
    const key = `${sub.key}|${sub.provider}|${sub.market}`;
    if (!sub.key || !sub.provider || !sub.market || seen.has(key)) continue;
    seen.add(key);
    rows.push(sub);
  }
  return encodeURIComponent(JSON.stringify(rows));
}

function normalizeFrame(
  frame: BackendQuoteFrame,
): WorldCupProviderQuote | null {
  if (frame.type !== "quote") return null;

  const key = asText(frame.key);
  const provider = asProvider(frame.provider);
  const market = asText(frame.market);
  if (!key || !provider || !market) return null;

  return {
    key,
    provider,
    market,
    bidCents: asNumber(frame.bidCents),
    askCents: asNumber(frame.askCents),
    lastCents: asNumber(frame.lastCents),
    asOfISO: asText(frame.asOfISO) || null,
    receivedAtMs: Date.now(),
  };
}

export function useWorldCupCrossVenueQuotes(
  subscriptions: readonly WorldCupQuoteSubscription[],
): Map<string, Map<TradeProvider, WorldCupProviderQuote>> {
  const encoded = useMemo(
    () => encodeWorldCupQuoteSubscriptions(subscriptions),
    [subscriptions],
  );
  const [quotes, setQuotes] = useState<
    Map<string, Map<TradeProvider, WorldCupProviderQuote>>
  >(() => new Map());
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!encoded || encoded === "%5B%5D") {
      setQuotes(new Map());
      return;
    }

    let disposed = false;
    let es: EventSource | null = null;

    const connect = () => {
      if (disposed) return;

      const base = api.getBackendUrl().replace(/\/+$/, "");
      es = new EventSource(
        `${base}${QUOTES_STREAM_PATH}?subscriptions=${encoded}`,
      );

      es.onmessage = (event) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse(
            String(event.data ?? ""),
          ) as BackendQuoteFrame;
          const quote = normalizeFrame(parsed);
          if (!quote) return;

          setQuotes((previous) => {
            const next = new Map(previous);
            const byProvider = new Map(next.get(quote.key) ?? []);
            byProvider.set(quote.provider, quote);
            next.set(quote.key, byProvider);
            return next;
          });
        } catch {
          // Ignore malformed frames and keep the stream open.
        }
      };

      es.onerror = () => {
        if (disposed) return;
        if (es && es.readyState === EventSource.CLOSED) {
          es.close();
          es = null;
          if (reconnectTimerRef.current == null) {
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              connect();
            }, RECONNECT_DELAY_MS);
          }
        }
      };
    };

    // SolFA has no `/market-data/quotes-stream` backend — opening it 404s and the
    // reconnect loop floods the console. Live Kalshi prices come from
    // `useWorldCupLiveOdds` (Kalshi public) instead. Stay a no-op unless an
    // explicit quotes-stream backend is enabled.
    if (process.env.NEXT_PUBLIC_WC_QUOTES_STREAM_ENABLED === "true") {
      connect();
    }

    return () => {
      disposed = true;
      if (reconnectTimerRef.current != null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      es?.close();
    };
  }, [encoded]);

  return quotes;
}
