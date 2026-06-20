/**
 * Frontend client for the backend market-data hub (SSE).
 *
 * The browser opens an EventSource to `/api/market-data/stream?venue&market`
 * and receives the cached snapshot immediately (instant first paint) followed
 * by live order-book updates. The backend holds ONE upstream venue connection
 * per market shared across all clients, so this scales without each browser
 * opening its own venue socket. EventSource gives free auto-reconnect.
 *
 * Pure types + the CanonicalBook -> OrderbookResponse mapper live in
 * ./venueOrderbook (unit-tested in venueOrderbook.test.mts).
 */
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api/client";
import type { CanonicalBook } from "@/lib/markets/venueOrderbook";

export type {
  CanonicalBook,
  CanonicalBookLevel,
  LiveOrderbook,
  LiveOrderbookLevel,
} from "@/lib/markets/venueOrderbook";
export {
  canonicalBookToOrderbook,
  mirrorBinaryBook,
} from "@/lib/markets/venueOrderbook";

export type VenueStreamState = "connecting" | "live" | "error";

interface UseVenueMarketStreamArgs {
  venue: string;
  /** Venue market id (Polymarket asset_id / Hyperliquid coin). */
  market: string | null | undefined;
  enabled: boolean;
}

interface UseVenueMarketStreamResult {
  book: CanonicalBook | null;
  state: VenueStreamState;
}

/**
 * Subscribe to one (venue, market) book via the hub SSE endpoint. Returns the
 * latest CanonicalBook and a coarse connection state. Closes/reopens the
 * EventSource when the venue/market/enabled inputs change.
 */
export function useVenueMarketStream({
  venue,
  market,
  enabled,
}: UseVenueMarketStreamArgs): UseVenueMarketStreamResult {
  const [book, setBook] = useState<CanonicalBook | null>(null);
  const [state, setState] = useState<VenueStreamState>("connecting");
  // Track the active topic so a stale EventSource (from a previous market)
  // can't write into the new market's state after an async close.
  const topicRef = useRef<string>("");

  useEffect(() => {
    if (!enabled || !market) {
      setBook(null);
      setState("connecting");
      return;
    }

    const topic = `${venue}:${market}`;
    topicRef.current = topic;
    setBook(null);
    setState("connecting");

    const base = api.getBackendUrl().replace(/\/+$/, "");
    const url = `${base}/market-data/stream?venue=${encodeURIComponent(
      venue,
    )}&market=${encodeURIComponent(market)}`;

    let es: EventSource | null = null;
    try {
      es = new EventSource(url);
    } catch {
      setState("error");
      return;
    }

    es.onmessage = (event) => {
      if (topicRef.current !== topic) return;
      try {
        const parsed = JSON.parse(event.data) as
          | { type: "book"; book: CanonicalBook }
          | { type: "error"; error: string };
        if (parsed.type === "book") {
          setBook(parsed.book);
          setState("live");
        } else if (parsed.type === "error") {
          setState("error");
        }
      } catch {
        // Ignore malformed frames; keep the last good book on screen.
      }
    };
    es.onerror = () => {
      // EventSource auto-reconnects; surface a transient error state without
      // dropping the last book (the REST fallback also remains available).
      if (topicRef.current === topic) setState("error");
    };

    return () => {
      es?.close();
    };
  }, [venue, market, enabled]);

  return { book, state };
}
