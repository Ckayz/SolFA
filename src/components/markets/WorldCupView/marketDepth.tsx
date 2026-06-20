"use client";

import { Box, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";
import * as React from "react";

import { SolfaLoader } from "@/components/shared/SolfaLoader";
import { splitSxMarketId } from "@/features/trade/execution/adapters/sxbetOutcome";
import type { MarketProvider } from "@/features/trade/model";
import {
  canonicalBookToOrderbook,
  mirrorBinaryBook,
  useVenueMarketStream,
} from "@/lib/markets/venueMarketStream";
import {
  type WorldCupDepthProviderIds,
  worldCupDepthHoldersEndpoint,
  worldCupDepthLiveOrderbookConfig,
  worldCupDepthOrderbookEndpoint,
  worldCupDepthSxYesIsOutcomeOne,
  worldCupDepthTradesEndpoint,
} from "./marketDepthSources";

// Standalone market-depth dropdown (Order Book / Top Holders / Top Traders) for
// the World Cup list rows. It follows the selected venue, preferring the live
// market-data hub for streamed books and using REST only as a fallback/feed for
// unsupported tabs instead of silently reusing Polymarket.

const HOME_COLOR = "#2dd4bf"; // yes (holders/traders)
const AWAY_COLOR = "#e5484d"; // no (holders/traders)
// Order book — match the detail page's TradeOrderbookPanel (rose/emerald).
const OB_ASK = "#fda4af"; // rose-300 (asks text)
const OB_BID = "#6ee7b7"; // emerald-300 (bids text)
const OB_ASK_BAR = "rgba(251,113,133,0.18)"; // rose-400/18
const OB_BID_BAR = "rgba(52,211,153,0.18)"; // emerald-400/18

function compactNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${Math.round(n)}`;
}
function shortWallet(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;
}

function venueName(provider: MarketProvider): string {
  if (provider === "polymarket") return "Polymarket";
  if (provider === "predictfun") return "Predict.fun";
  if (provider === "limitless") return "Limitless";
  if (provider === "sxbet") return "SX Bet";
  if (provider === "kalshi") return "Kalshi";
  if (provider === "gemini") return "Gemini";
  if (provider === "opinion") return "Opinion";
  if (provider === "myriad") return "Myriad";
  if (provider === "hydromancer") return "Hyperliquid";
  if (provider === "probable") return "Probable";
  if (provider === "alphaarcade") return "AlphaArcade";
  return "this venue";
}

function noOrderBookText(provider: MarketProvider): string {
  return `No live ${venueName(provider)} order book depth for this market.`;
}

function noHoldersFeedText(provider: MarketProvider): string {
  if (provider === "predictfun") {
    return "Top holders are not integrated for Predict.fun yet.";
  }
  if (provider === "limitless") {
    return "Top holders are not integrated for Limitless yet.";
  }
  return `No ${venueName(provider)} holders feed for this market.`;
}

function noTradesFeedText(provider: MarketProvider): string {
  if (provider === "predictfun") {
    return "Top traders are not integrated for Predict.fun yet.";
  }
  return `No ${venueName(provider)} trades feed for this market.`;
}

type DepthLevel = { priceCents?: number; size?: number; totalUsd?: number };
type OrderbookApi = {
  snapshot?: { bids?: DepthLevel[]; asks?: DepthLevel[] };
};
type HolderApiRow = {
  proxyWallet?: string;
  amount?: number;
  outcomeIndex?: number;
  outcome_index?: number;
  name?: string;
  username?: string;
  pseudonym?: string;
};
type HoldersApi = {
  holders?: Array<{ token?: string; holders?: HolderApiRow[] }>;
};
type TradeApiRow = {
  wallet?: string;
  type?: string;
  usd?: number;
  shares?: number;
};
type TradesApi = { trades?: TradeApiRow[] };

async function fetchOrderbook(endpoint: string): Promise<OrderbookApi> {
  const res = await fetch(endpoint, { cache: "no-store" });
  if (!res.ok) throw new Error(`orderbook_${res.status}`);
  return res.json();
}
async function fetchHolders(endpoint: string): Promise<HoldersApi> {
  const res = await fetch(endpoint, { cache: "no-store" });
  if (!res.ok) throw new Error(`holders_${res.status}`);
  return res.json();
}
async function fetchTrades(endpoint: string): Promise<TradesApi> {
  const res = await fetch(endpoint, { cache: "no-store" });
  if (!res.ok) throw new Error(`trades_${res.status}`);
  return res.json();
}

function Empty({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Box sx={{ py: 3, textAlign: "center" }}>
      <Typography
        sx={{
          fontSize: "var(--app-table-body-font-size)",
          color: theme.palette.text.disabled,
        }}
      >
        {text}
      </Typography>
    </Box>
  );
}
function Loading() {
  return (
    <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
      <SolfaLoader size={40} />
    </Box>
  );
}

function MiniOrderBook({
  provider,
  providerIds,
}: {
  provider: MarketProvider;
  providerIds: WorldCupDepthProviderIds;
}) {
  const theme = useTheme();
  const endpoint = worldCupDepthOrderbookEndpoint(provider, providerIds);
  const liveConfig = worldCupDepthLiveOrderbookConfig(provider, providerIds);
  const sxBetMarket =
    provider === "sxbet" ? splitSxMarketId(providerIds.sxbet?.marketId) : null;
  const liveStream = useVenueMarketStream({
    venue: liveConfig.venue,
    market: liveConfig.market,
    enabled: liveConfig.enabled,
  });
  const liveOrderbook = React.useMemo<OrderbookApi | null>(() => {
    if (!liveStream.book) return null;

    if (provider === "sxbet" && sxBetMarket) {
      // The hub emits the outcomeOne YES book. Mirror when the row's YES side is
      // the outcomeTwo doc, matching TradeOrderbookPanel's SX orientation.
      const backsOutcomeTwo =
        (sxBetMarket.outcomeSide === "outcomeTwo") !==
        (liveConfig.side === "no");
      const book = backsOutcomeTwo
        ? mirrorBinaryBook(liveStream.book)
        : liveStream.book;
      return canonicalBookToOrderbook(
        book,
        "sxbet",
        liveConfig.side,
      ) as OrderbookApi;
    }

    if (provider === "predictfun") {
      // Predict.fun streams the YES view; mirror for rows that select NO.
      const book =
        liveConfig.side === "no"
          ? mirrorBinaryBook(liveStream.book)
          : liveStream.book;
      return canonicalBookToOrderbook(
        book,
        "predictfun",
        liveConfig.side,
      ) as OrderbookApi;
    }

    if (provider === "kalshi") {
      // Kalshi streams the YES view. Mirror binary NO rows to match the panel.
      const book =
        liveConfig.side === "no"
          ? mirrorBinaryBook(liveStream.book)
          : liveStream.book;
      return canonicalBookToOrderbook(
        book,
        "kalshi",
        liveConfig.side,
      ) as OrderbookApi;
    }

    if (
      provider === "polymarket" ||
      provider === "opinion" ||
      provider === "limitless"
    ) {
      return canonicalBookToOrderbook(
        liveStream.book,
        provider,
        liveConfig.side,
      ) as OrderbookApi;
    }

    return null;
  }, [liveStream.book, provider, sxBetMarket, liveConfig.side]);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["wc-row-orderbook", provider, endpoint],
    queryFn: () => fetchOrderbook(endpoint as string),
    enabled: !!endpoint && provider !== "sxbet",
    staleTime: 15_000,
    refetchInterval: liveOrderbook ? false : 15_000,
  });
  // Asks render high→low; pin the scroll to the bottom so the best ask sits at
  // the spread (a normal scroll block — flex `justify-end` would clip the top).
  const asksRef = React.useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-pin scroll to the bottom whenever the book refreshes.
  React.useEffect(() => {
    const el = asksRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [data, liveOrderbook]);
  if (provider === "sxbet" && !sxBetMarket) {
    return <Empty text={noOrderBookText(provider)} />;
  }
  if (provider === "sxbet" && !liveOrderbook) {
    return liveStream.state === "error" ? (
      <Empty text={noOrderBookText(provider)} />
    ) : (
      <Loading />
    );
  }
  if (!endpoint && !liveOrderbook) {
    return <Empty text={noOrderBookText(provider)} />;
  }
  if (!liveOrderbook && isLoading) return <Loading />;
  const orderbookData = liveOrderbook ?? data;
  const snap = orderbookData?.snapshot;
  const bids = (snap?.bids ?? []).slice(0, 20);
  const asks = (snap?.asks ?? []).slice(0, 20);
  if (isError || (bids.length === 0 && asks.length === 0))
    return <Empty text={noOrderBookText(provider)} />;
  // Cumulative depth outward from the spread (best level first in each array):
  // the row's CUM. USD is the running sum, and the bar width is the running
  // size share — matching the detail page's TradeOrderbookPanel.
  type CumLevel = DepthLevel & { cumSize: number; cumUsd: number };
  const accumulate = (levels: DepthLevel[]): CumLevel[] => {
    let size = 0;
    let usd = 0;
    return levels.map((l) => {
      size += l.size ?? 0;
      usd += l.totalUsd ?? 0;
      return { ...l, cumSize: size, cumUsd: usd };
    });
  };
  const askCum = accumulate(asks);
  const bidCum = accumulate(bids);
  const maxCum = Math.max(
    1,
    askCum.at(-1)?.cumSize ?? 0,
    bidCum.at(-1)?.cumSize ?? 0,
  );
  // Fixed row height with each half an exact multiple → the pinned scroll
  // never leaves a half-clipped row at the top/bottom edge.
  const ROW_H = 30;
  const HALF_H = ROW_H * 6;
  // Depth steps live in a left gutter (Polymarket-style), capped at 30% width.
  const GUTTER_PCT = 30;
  const bestAsk = asks[0]?.priceCents ?? null;
  const bestBid = bids[0]?.priceCents ?? null;
  const spread =
    bestAsk != null && bestBid != null ? Math.max(0, bestAsk - bestBid) : null;
  const fmtNum = (n?: number) =>
    n != null ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—";
  const fmtUsd = (n?: number) =>
    n != null
      ? `$${n.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : "—";
  const fmtPrice = (c?: number | null) =>
    c != null ? `${Number.isInteger(c) ? c.toFixed(0) : c.toFixed(1)}¢` : "—";
  const head = (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: `${GUTTER_PCT}% 1fr 1fr 1fr`,
        fontSize: "var(--app-table-secondary-font-size)",
        fontWeight: 600,
        letterSpacing: 0,
        textTransform: "uppercase",
        color: theme.palette.text.secondary,
        px: { xs: 1.5, md: 2.5 },
        py: 0.75,
        borderBottom: `1px solid ${theme.palette.divider}`,
      }}
    >
      <span />
      <span style={{ textAlign: "center" }}>Price</span>
      <span style={{ textAlign: "right" }}>Shares</span>
      <span style={{ textAlign: "right" }}>Total</span>
    </Box>
  );
  const row = (lvl: CumLevel, ask: boolean, i: number) => (
    <Box
      key={`${ask ? "a" : "b"}-${i}`}
      sx={{
        position: "relative",
        height: ROW_H,
        display: "flex",
        alignItems: "center",
        px: { xs: 1.5, md: 2.5 },
      }}
    >
      {/* stepped cumulative depth in the left gutter (grows away from spread) */}
      <Box
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: `${(lvl.cumSize / maxCum) * GUTTER_PCT}%`,
          bgcolor: ask ? OB_ASK_BAR : OB_BID_BAR,
        }}
      />
      <Box
        sx={{
          position: "relative",
          flex: 1,
          display: "grid",
          gridTemplateColumns: `${GUTTER_PCT}% 1fr 1fr 1fr`,
          fontSize: "var(--app-table-body-font-size)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span />
        <span
          style={{
            textAlign: "center",
            color: ask ? OB_ASK : OB_BID,
            fontWeight: 650,
          }}
        >
          {fmtPrice(lvl.priceCents)}
        </span>
        <span style={{ textAlign: "right" }}>{fmtNum(lvl.size)}</span>
        <span
          style={{ textAlign: "right", color: theme.palette.text.secondary }}
        >
          {fmtUsd(lvl.cumUsd)}
        </span>
      </Box>
    </Box>
  );
  const scrollSx = {
    overflowY: "auto" as const,
    overscrollBehavior: "contain" as const,
    scrollbarWidth: "none" as const,
    "&::-webkit-scrollbar": { display: "none" },
  };
  const sideBadge = (label: "Asks" | "Bids", color: string) => (
    <Box
      sx={{
        position: "absolute",
        left: 8,
        ...(label === "Asks" ? { bottom: 6 } : { top: 6 }),
        zIndex: 1,
        px: 1,
        py: 0.25,
        borderRadius: "999px",
        bgcolor: color,
        color: "#fff",
        fontSize: "var(--app-table-secondary-font-size)",
        fontWeight: 650,
        pointerEvents: "none",
      }}
    >
      {label}
    </Box>
  );
  return (
    <Box>
      {head}
      {/* Asks (red) on top, bids (green) on bottom, Last/Spread strip fixed in
          the middle — Polymarket-style. Each half is an exact multiple of the
          row height and scrolls on its own; asks pin to the bottom. */}
      <Box sx={{ position: "relative" }}>
        {sideBadge("Asks", "#e5484d")}
        <Box ref={asksRef} sx={{ height: HALF_H, ...scrollSx }}>
          {[...askCum].reverse().map((l, i) => row(l, true, i))}
        </Box>
      </Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center",
          px: { xs: 1.5, md: 2.5 },
          py: 0.625,
          borderTop: `1px solid ${theme.palette.divider}`,
          borderBottom: `1px solid ${theme.palette.divider}`,
          bgcolor:
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.03)"
              : "rgba(0,0,0,0.02)",
          fontSize: "var(--app-table-secondary-font-size)",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          color: theme.palette.text.secondary,
        }}
      >
        <span>{bestBid != null ? `Best Bid: ${fmtPrice(bestBid)}` : ""}</span>
        <span>{spread != null ? `Spread: ${fmtPrice(spread)}` : "—"}</span>
        <span style={{ textAlign: "right" }}>
          {bestAsk != null ? `Best Ask: ${fmtPrice(bestAsk)}` : ""}
        </span>
      </Box>
      <Box sx={{ position: "relative" }}>
        {sideBadge("Bids", "#2f9e63")}
        <Box sx={{ height: HALF_H, ...scrollSx }}>
          {bidCum.map((l, i) => row(l, false, i))}
        </Box>
      </Box>
    </Box>
  );
}

function holderName(r: HolderApiRow): string {
  return (
    r.name || r.username || r.pseudonym || shortWallet(r.proxyWallet ?? "?")
  );
}

/** One holder row: avatar + name/address on the left, shares on the right. */
function HolderRow({ r, color }: { r: HolderApiRow; color: string }) {
  const theme = useTheme();
  const name = holderName(r);
  const wallet = r.proxyWallet ?? "";
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        py: 0.75,
        borderTop: `1px solid ${theme.palette.divider}`,
      }}
    >
      <Box
        sx={{
          width: 28,
          height: 28,
          flexShrink: 0,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 650,
          fontSize: "var(--app-table-body-font-size)",
          color: theme.palette.text.secondary,
          bgcolor:
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.08)"
              : "rgba(0,0,0,0.06)",
        }}
      >
        {(name[0] ?? "?").toUpperCase()}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography
          sx={{
            fontSize: "var(--app-table-body-font-size)",
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {name}
        </Typography>
        {wallet ? (
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: theme.palette.text.disabled,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {shortWallet(wallet)}
          </Typography>
        ) : null}
      </Box>
      <Box sx={{ textAlign: "right" }}>
        <Typography
          sx={{
            fontWeight: 650,
            fontSize: "var(--app-table-body-font-size)",
            fontVariantNumeric: "tabular-nums",
            color,
          }}
        >
          {compactNum(r.amount ?? 0)}
        </Typography>
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            color: theme.palette.text.disabled,
          }}
        >
          shares
        </Typography>
      </Box>
    </Box>
  );
}

/** One YES / NO holder column with a colored header. */
function HoldersColumn({
  title,
  color,
  rows,
}: {
  title: string;
  color: string;
  rows: HolderApiRow[];
}) {
  const theme = useTheme();
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        borderRadius: "0.625rem",
        overflow: "hidden",
        border: `1px solid ${theme.palette.divider}`,
      }}
    >
      <Box
        sx={{
          textAlign: "center",
          py: 0.75,
          fontWeight: 650,
          fontSize: "var(--app-table-body-font-size)",
          letterSpacing: 0,
          color,
          bgcolor: `${color}1a`,
        }}
      >
        {title}
      </Box>
      <Box
        sx={{
          px: 1,
          maxHeight: 240,
          overflowY: "auto",
          overscrollBehavior: "contain",
        }}
      >
        {rows.length ? (
          rows.map((r, i) => (
            <HolderRow key={`${r.proxyWallet}-${i}`} r={r} color={color} />
          ))
        ) : (
          <Empty text="None yet." />
        )}
      </Box>
    </Box>
  );
}

function parseOutcomeIndex(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function HoldersList({
  provider,
  providerIds,
}: {
  provider: MarketProvider;
  providerIds: WorldCupDepthProviderIds;
}) {
  const endpoint = worldCupDepthHoldersEndpoint(provider, providerIds);
  const sxYesIsOutcomeOne = worldCupDepthSxYesIsOutcomeOne(providerIds);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["wc-row-holders", provider, endpoint],
    queryFn: () => fetchHolders(endpoint as string),
    enabled: !!endpoint,
    staleTime: 30_000,
  });
  if (!endpoint) return <Empty text={noHoldersFeedText(provider)} />;
  if (isLoading) return <Loading />;
  const all = (data?.holders ?? [])
    .flatMap((g) => g.holders ?? [])
    .map((r) => {
      const parsed = parseOutcomeIndex(r.outcomeIndex ?? r.outcome_index);
      const outcomeIndex =
        provider === "sxbet" &&
        !sxYesIsOutcomeOne &&
        (parsed === 0 || parsed === 1)
          ? 1 - parsed
          : parsed;
      return { ...r, outcomeIndex: outcomeIndex ?? undefined };
    })
    .filter((r) => (r.amount ?? 0) > 0);
  if (isError || all.length === 0)
    return <Empty text="No holders for this market yet." />;
  const bySide = (idx: number) =>
    all
      .filter((r) => (r.outcomeIndex ?? 0) === idx)
      .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
      .slice(0, 20);
  return (
    <Box sx={{ display: "flex", gap: 1 }}>
      <HoldersColumn title="YES" color={HOME_COLOR} rows={bySide(0)} />
      <HoldersColumn title="NO" color={AWAY_COLOR} rows={bySide(1)} />
    </Box>
  );
}

function TradersList({
  provider,
  providerIds,
}: {
  provider: MarketProvider;
  providerIds: WorldCupDepthProviderIds;
}) {
  const theme = useTheme();
  const endpoint = worldCupDepthTradesEndpoint(provider, providerIds);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["wc-row-traders", provider, endpoint],
    queryFn: () => fetchTrades(endpoint as string),
    enabled: !!endpoint,
    staleTime: 30_000,
  });
  if (!endpoint) return <Empty text={noTradesFeedText(provider)} />;
  if (isLoading) return <Loading />;
  const byWallet = new Map<
    string,
    { wallet: string; vol: number; net: number }
  >();
  for (const t of data?.trades ?? []) {
    const w = t.wallet;
    if (!w) continue;
    const agg = byWallet.get(w) ?? { wallet: w, vol: 0, net: 0 };
    agg.vol += Math.abs(t.usd ?? 0);
    agg.net += (t.type === "Sell" ? -1 : 1) * (t.shares ?? 0);
    byWallet.set(w, agg);
  }
  const rows = Array.from(byWallet.values())
    .sort((a, b) => b.vol - a.vol)
    .slice(0, 30);
  if (isError || rows.length === 0)
    return <Empty text="No trades for this market yet." />;
  return (
    <Box
      sx={{
        borderRadius: "0.625rem",
        overflow: "hidden",
        border: `1px solid ${theme.palette.divider}`,
      }}
    >
      <Box
        sx={{
          px: 1,
          maxHeight: 280,
          overflowY: "auto",
          overscrollBehavior: "contain",
        }}
      >
        {rows.map((r, i) => (
          <Box
            key={r.wallet}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              py: 0.75,
              borderTop:
                i === 0 ? "none" : `1px solid ${theme.palette.divider}`,
            }}
          >
            <Box
              sx={{
                width: 28,
                height: 28,
                flexShrink: 0,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 650,
                fontSize: "var(--app-table-body-font-size)",
                color: theme.palette.text.secondary,
                bgcolor:
                  theme.palette.mode === "dark"
                    ? "rgba(255,255,255,0.08)"
                    : "rgba(0,0,0,0.06)",
              }}
            >
              {(r.wallet[2] ?? "?").toUpperCase()}
            </Box>
            <Typography
              sx={{
                flex: 1,
                minWidth: 0,
                fontWeight: 600,
                fontSize: "var(--app-table-body-font-size)",
                fontVariantNumeric: "tabular-nums",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {shortWallet(r.wallet)}
            </Typography>
            <Box sx={{ textAlign: "right" }}>
              <Typography
                sx={{
                  fontWeight: 650,
                  fontSize: "var(--app-table-body-font-size)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                ${compactNum(r.vol)}
              </Typography>
              <Typography
                sx={{
                  fontSize: "var(--app-table-secondary-font-size)",
                  fontWeight: 700,
                  fontVariantNumeric: "tabular-nums",
                  color: r.net >= 0 ? HOME_COLOR : AWAY_COLOR,
                }}
              >
                {r.net >= 0 ? "+" : ""}
                {compactNum(r.net)} net
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

const ROW_TABS = ["Order Book", "Top Holders", "Top Traders"] as const;

export function RowMarketDepth({
  provider,
  providerIds,
}: {
  provider: MarketProvider;
  providerIds: WorldCupDepthProviderIds;
}) {
  const theme = useTheme();
  const [tab, setTab] = React.useState(0);
  const padX = { xs: 1.5, md: 2.5 };
  return (
    // Borderless + full-bleed — blends into the parent card; the order book
    // runs edge-to-edge while the tabs / holders / traders keep an inset.
    <Box sx={{ pb: 2, pt: 0.5 }}>
      {/* Underline tabs (same style as the trade panel's Market | Limit). */}
      <Box sx={{ display: "flex", gap: 2, mb: 1, px: padX }}>
        {ROW_TABS.map((label, i) => {
          const on = tab === i;
          return (
            <Box
              component="button"
              key={label}
              onClick={() => setTab(i)}
              sx={{
                px: 0.25,
                py: 0.75,
                border: "none",
                borderBottom: `2px solid ${on ? "#c41e3a" : "transparent"}`,
                bgcolor: "transparent",
                cursor: "pointer",
                whiteSpace: "nowrap",
                fontSize: "var(--app-table-body-font-size)",
                fontWeight: on ? 600 : 500,
                color: on
                  ? theme.palette.text.primary
                  : theme.palette.text.secondary,
                transition: "color 0.16s ease, border-color 0.16s ease",
                "&:hover": { color: theme.palette.text.primary },
              }}
            >
              {label}
            </Box>
          );
        })}
      </Box>
      {tab === 0 &&
        (Object.keys(providerIds).length ? (
          <MiniOrderBook provider={provider} providerIds={providerIds} />
        ) : (
          <Empty text="No market linked to this outcome." />
        ))}
      {tab === 1 && (
        <Box sx={{ px: padX }}>
          {Object.keys(providerIds).length ? (
            <HoldersList provider={provider} providerIds={providerIds} />
          ) : (
            <Empty text="No market linked to this outcome." />
          )}
        </Box>
      )}
      {tab === 2 && (
        <Box sx={{ px: padX }}>
          {Object.keys(providerIds).length ? (
            <TradersList provider={provider} providerIds={providerIds} />
          ) : (
            <Empty text="No market linked to this outcome." />
          )}
        </Box>
      )}
    </Box>
  );
}
