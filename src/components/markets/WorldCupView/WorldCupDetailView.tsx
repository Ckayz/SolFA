"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import BarChartIcon from "@mui/icons-material/BarChart";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import OutlinedFlagIcon from "@mui/icons-material/OutlinedFlag";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import SportsSoccerIcon from "@mui/icons-material/SportsSoccer";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import { Box, Menu, MenuItem, Tooltip, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { SolfaLoader } from "@/components/shared/SolfaLoader";
import {
  type ProviderId,
  ProviderSquareIcon,
  providerLabel,
} from "@/components/shared/ProviderPill";
import {
  type CanonicalEventModel,
  getProviderDisplayCents,
  type MarketProvider,
  type ProviderInstrumentId,
  type TradeSelectionSide,
} from "@/features/trade/model";
import { useTradeDetailSelection } from "@/features/trade/ui/TradeDetailView/useTradeDetailSelection";
import { TradeOrderPanel } from "@/features/trade/ui/TradeOrderPanel";
import { convertOdds } from "@/lib/markets/oddsFormat";
import { useOddsFormatStore } from "@/lib/markets/useOddsFormatStore";
import { useWorldCupVenueStore } from "@/lib/markets/useWorldCupVenueStore";
import type {
  GroupResult,
  PlayerPropLeg,
  WorldCupFixtureCluster,
  WorldCupMarketLeg,
  WorldCupOutright,
  WorldCupStanding,
  WorldCupStandings,
  WorldCupTotalLine,
} from "@/lib/markets/worldCup";
import { computeStandings } from "@/lib/markets/worldCup";
import { TeamAvatar as TeamAvatarBase } from "../SportsbookView/TeamAvatar";
import { deriveMatchAction } from "./matchAction";
import { StadiumPitch } from "./StadiumPitch";
import { WorldCupMatchPositions } from "./WorldCupMatchPositions";

// World Cup surfaces render raw flag artwork (no circle crop / backdrop).
const TeamAvatar = (props: React.ComponentProps<typeof TeamAvatarBase>) => (
  <TeamAvatarBase shape="flag" {...props} />
);

import {
  MarketCard,
  type MarketTab,
  MarketTabBar,
  type WcOutcomeRow,
} from "./detailMarkets";
import { OddsFormatDropdown } from "./OddsFormatDropdown";
import {
  type ChartSeries,
  DRAW_COLOR,
  FIFA_GREEN,
  OutcomeProbChart,
  resolveSeriesColors,
} from "./OutcomeProbChart";
import {
  useWorldCupCrossVenueQuotes,
  type WorldCupQuoteSubscription,
} from "./useWorldCupCrossVenueQuotes";
import {
  type OutcomeHistoryPoint,
  useWorldCupOutcomeHistory,
} from "./useWorldCupOutcomeHistory";
import {
  buildMockScores,
  isFinishedScore,
  type LineupPlayer,
  type PlayerLine,
  resolveScore,
  type TeamLineup,
  useMockClock,
  useWorldCupScores,
  type WorldCupLiveScore,
  type WorldCupMatchEvent,
} from "./useWorldCupScores";
import {
  bestWorldCupProvider,
  isWorldCupLiveQuoteProvider,
  mergeWorldCupProviderQuotes,
  type WorldCupProviderQuote,
  worldCupOptionRestQuotes,
} from "./worldCupCrossMatching";

// Theme-aware FIFA logo: white "26" on dark, black "26" on light.

// DEV ONLY — preview the live scoreboard + STATS before kickoff. Mirrors the
// Simulated live score for the OPENED fixture (mirrors the list's WC_MOCK_SCORES).
// The real worldcup26.ir feed is opt-in (NEXT_PUBLIC_WC_SCORES_ENABLED) since its
// /get/games endpoint is unreliable. Set false to rely solely on the real feed.
const WC_MOCK_LIVE = true;
const WORLD_CUP_FIXTURES_STALE_MS = 30_000;
const WORLD_CUP_FIXTURES_GC_MS = 5 * 60_000;

async function fetchWorldCupFixtures(): Promise<{
  clusters: WorldCupFixtureCluster[];
  outrights?: WorldCupOutright[];
  standings?: WorldCupStandings;
}> {
  const res = await fetch("/api/world-cup/fixtures");
  if (!res.ok) throw new Error(`world_cup_fixtures_${res.status}`);
  return res.json();
}

// The list endpoint strips heavy companion data (player props, exact scores,
// corners, …) to keep the grid payload small. Fetch the full single cluster here,
// lazily, only for the match being viewed.
async function fetchWorldCupFixtureDetail(slug: string): Promise<{
  cluster: WorldCupFixtureCluster | null;
}> {
  const res = await fetch(
    `/api/world-cup/fixtures/${encodeURIComponent(slug)}`,
  );
  if (!res.ok) throw new Error(`world_cup_fixture_detail_${res.status}`);
  return res.json();
}

function formatVol(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n) || n <= 0) return null;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}

function abbr(
  team: WorldCupFixtureCluster["wcHome"] | undefined,
  name: string,
) {
  return (team?.abbreviation ?? name.slice(0, 3)).toUpperCase();
}

function fmtLine(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

type MarketRow = {
  label: string;
  marketKey: string | null;
  optionKey: string | null;
  cents: number | null;
  /** REST snapshot probability (0..1) — display fallback before the live model loads. */
  snapProb?: number | null;
  /** Country flag for outright outcome rows. */
  logo?: string | null;
  /** 1X2 tag for moneyline rows (1=home, X=draw, 2=away). */
  tag?: string;
  /** True when this outcome won (finished match) — highlight as the result. */
  won?: boolean;
  /** False when the active venue doesn't offer this outcome (hidden from cards). */
  available?: boolean;
  /** Per-provider instruments for row-level orderbook/holders/traders. */
  providerIds?: Partial<Record<MarketProvider, ProviderInstrumentId>>;
};

/**
 * Locate the tradeable market+option in a model by its Polymarket YES token.
 * The option is matched by its Polymarket token (the cluster snapshot is
 * Poly-keyed), but the PRICE + availability come from the active venue's quote
 * so the cards reflect the selected venue. `available` = the venue offers this
 * outcome (used to hide markets a venue doesn't list).
 */
function findByToken(
  model: CanonicalEventModel | null | undefined,
  token: string | null | undefined,
  provider: MarketProvider = "polymarket",
): Omit<MarketRow, "label" | "snapProb"> & {
  conditionId: string | null;
  available: boolean;
  providerIds: Partial<Record<MarketProvider, ProviderInstrumentId>>;
} {
  if (model && token) {
    for (const m of model.markets) {
      // Provider-aware token match. The cluster's tokens are the ACTIVE venue's
      // ids (for Kalshi: market tickers), not Polymarket token ids — so match
      // across the provider's id fields (ticker/tokenId) with a fallback scan.
      const opt = m.options.find((o) => {
        const ids = o.providerIds;
        return (
          ids[provider]?.ticker === token ||
          ids[provider]?.tokenId === token ||
          ids.polymarket?.tokenId === token ||
          Object.values(ids).some(
            (p) => p?.ticker === token || p?.tokenId === token,
          )
        );
      });
      if (opt) {
        const quote = opt.providerQuotes[provider] ?? null;
        return {
          marketKey: m.marketKey,
          optionKey: opt.optionKey,
          // Follow the trade panel: executable buy (ask) price, not the mid.
          cents: getProviderDisplayCents(quote, provider),
          conditionId:
            opt.providerIds[provider]?.conditionId ??
            opt.providerIds.polymarket?.conditionId ??
            null,
          providerIds: opt.providerIds,
          // The venue offers this outcome if the option exists in the model —
          // don't require a live quote (the cluster snapshot price shows otherwise).
          available: true,
        };
      }
    }
  }
  return {
    marketKey: null,
    optionKey: null,
    cents: null,
    conditionId: null,
    providerIds: {},
    available: false,
  };
}

function normVenueLabel(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Find an outcome (price + ids) in a venue's OWN single-venue model, matched by
 * outcome identity (team name / draw) rather than a Polymarket token. Used when a
 * specific venue is fixed, so legs the Poly-keyed compare matcher dropped (e.g.
 * Kalshi's "USA win") still render. Handles both shapes a venue model takes:
 * one binary market per outcome (match on `shortLabel`) or one market with N
 * options (match on each option `label`).
 */
function findVenueOutcome(
  model: CanonicalEventModel | null | undefined,
  match: { side: "home" | "away" | "draw"; names: string[] },
  provider: MarketProvider,
): Omit<MarketRow, "label" | "snapProb"> & {
  conditionId: string | null;
  available: boolean;
  providerIds: Partial<Record<MarketProvider, ProviderInstrumentId>>;
} {
  const empty = {
    marketKey: null,
    optionKey: null,
    cents: null,
    conditionId: null,
    providerIds: {} as Partial<Record<MarketProvider, ProviderInstrumentId>>,
    available: false,
  };
  if (!model) return empty;
  const wanted = match.names.map(normVenueLabel).filter(Boolean);
  const isDrawLabel = (l: string) => /\b(draw|tie)\b/.test(l);
  // Skip spread/total/handicap/period legs — moneyline only.
  const isOtherMarket = (l: string) =>
    /\bover\b|\bunder\b|\bo\/u\b|cover|handicap|[-+]\s*\d|\bcorners?\b|\bhalf\b|\bhalftime\b/.test(
      l,
    );

  type Cell = { label: string; option: (typeof model.markets)[number]["options"][number] };
  const build = (m: (typeof model.markets)[number], cell: Cell) => {
    const quote = cell.option.providerQuotes[provider] ?? null;
    return {
      marketKey: m.marketKey,
      optionKey: cell.option.optionKey,
      cents: getProviderDisplayCents(quote, provider),
      conditionId: cell.option.providerIds.polymarket?.conditionId ?? null,
      providerIds: cell.option.providerIds,
      available: quote != null,
    };
  };

  let best: { m: (typeof model.markets)[number]; cell: Cell } | null = null;
  let bestIdx = Number.POSITIVE_INFINITY;

  for (const m of model.markets) {
    const opts = m.options;
    const isBinary =
      opts.length <= 2 && opts.some((o) => /^yes$/i.test(o.label));
    const yes = opts.find((o) => /^yes$/i.test(o.label)) ?? opts[0];
    const cells: Cell[] = isBinary
      ? yes
        ? [
            {
              label: normVenueLabel(
                m.shortLabel ?? m.displayTitle ?? m.question,
              ),
              option: yes,
            },
          ]
        : []
      : opts.map((o) => ({ label: normVenueLabel(o.label), option: o }));

    for (const cell of cells) {
      if (isOtherMarket(cell.label)) continue;
      if (match.side === "draw") {
        if (isDrawLabel(cell.label)) return build(m, cell);
        continue;
      }
      if (isDrawLabel(cell.label)) continue;
      // Pick the cell where the target team appears EARLIEST — disambiguates
      // sentence labels that name both teams ("Will USA win? (USA vs Australia)").
      let idx = Number.POSITIVE_INFINITY;
      for (const n of wanted) {
        const k = cell.label.indexOf(n);
        if (k >= 0) idx = Math.min(idx, k);
      }
      if (idx < bestIdx) {
        bestIdx = idx;
        best = { m, cell };
      }
    }
  }
  return best ? build(best.m, best.cell) : empty;
}

/**
 * Per-venue source id for each moneyline outcome (aligned with `tokens`), read
 * off the compare event model. Feeds the multi-venue history graph: polymarket
 * = token, kalshi = ticker, sxbet = marketId. Null when a venue lacks the market.
 */
function moneylineVenueIds(
  model: CanonicalEventModel | null | undefined,
  tokens: Array<string | null | undefined>,
): MoneylineVenueIds {
  const out: MoneylineVenueIds = {
    polymarket: [],
    kalshi: [],
    sxbet: [],
    opinion: [],
    predictfun: [],
    limitless: [],
    gemini: [],
  };
  for (const tok of tokens) {
    const ids = findByToken(model, tok).providerIds;
    // id field per venue — must match `/compare-timeseries` expectations.
    out.polymarket.push(ids.polymarket?.tokenId ?? (tok ? String(tok) : null));
    out.kalshi.push(ids.kalshi?.ticker ?? null);
    out.sxbet.push(ids.sxbet?.marketId ?? null);
    out.opinion.push(ids.opinion?.tokenId ?? null);
    out.predictfun.push(
      ids.predictfun?.tokenId ?? ids.predictfun?.marketId ?? null,
    );
    out.limitless.push(ids.limitless?.marketId ?? null);
    out.gemini.push(ids.gemini?.ticker ?? null);
  }
  return out;
}

/**
 * Locate the tradeable YES market+option for an outright outcome by its team
 * name (Polymarket `shortLabel`/`groupItemTitle`). Used for the outright detail
 * view where each team is its own binary market.
 */
function findMarketByName(
  model: CanonicalEventModel | null | undefined,
  name: string,
  provider: MarketProvider = "polymarket",
): Omit<MarketRow, "label" | "snapProb" | "logo"> & { available: boolean } {
  const target = name.trim().toLowerCase();
  if (model && target) {
    for (const m of model.markets) {
      const label = String(m.shortLabel ?? m.displayTitle ?? m.question ?? "")
        .trim()
        .toLowerCase();
      if (label !== target) continue;
      const yes = m.options.find((o) => /^yes$/i.test(o.label)) ?? m.options[0];
      if (yes) {
        const quote = yes.providerQuotes[provider] ?? null;
        return {
          marketKey: m.marketKey,
          optionKey: yes.optionKey,
          // Follow the trade panel: executable buy (ask) price, not the mid.
          cents: getProviderDisplayCents(quote, provider),
          available: quote != null,
        };
      }
    }
  }
  return { marketKey: null, optionKey: null, cents: null, available: false };
}

type WcEventType = WorldCupLiveScore["events"][number]["type"];

const EVENT_LABEL: Record<WcEventType, string> = {
  goal: "Goal",
  penalty: "Penalty",
  yellow: "Yellow Card",
  red: "Red Card",
  var: "VAR",
  corner: "Corner",
  substitution: "Substitution",
};

/** Proper event glyph (MUI icon / card chip) instead of emoji. */
function EventIcon({ type }: { type: WcEventType }) {
  const theme = useTheme();
  const iconColor = theme.palette.text.primary;
  const iconShadow =
    theme.palette.mode === "dark"
      ? "drop-shadow(0 1px 2px rgba(0,0,0,0.75))"
      : "drop-shadow(0 1px 1px rgba(255,255,255,0.7))";
  if (type === "goal")
    return (
      <SportsSoccerIcon
        aria-label="Goal"
        sx={{ fontSize: "1.1875rem", color: iconColor, filter: iconShadow }}
      />
    );
  if (type === "penalty")
    return (
      <Box
        aria-label="Penalty"
        sx={{
          width: 18,
          height: 18,
          borderRadius: "999px",
          border: `2px solid ${iconColor}`,
          position: "relative",
          color: iconColor,
          filter: iconShadow,
          "&::before": {
            content: '""',
            position: "absolute",
            inset: 3,
            borderRadius: "999px",
            border: `1px solid ${iconColor}`,
          },
          "&::after": {
            content: '""',
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: 4,
            height: 4,
            borderRadius: "999px",
            bgcolor: "currentColor",
          },
        }}
      />
    );
  const sx = { fontSize: "1.0625rem" } as const;
  if (type === "corner")
    return (
      <OutlinedFlagIcon
        sx={{
          ...sx,
          color: iconColor,
          filter: iconShadow,
        }}
      />
    );
  if (type === "substitution")
    return <SwapHorizIcon sx={{ ...sx, color: "#22c55e" }} />;
  if (type === "var")
    return (
      <Box
        sx={{
          px: 0.5,
          py: 0.125,
          borderRadius: "0.25rem",
          fontSize: "var(--app-table-secondary-font-size)",
          fontWeight: 650,
          bgcolor: "rgba(127,127,127,0.25)",
        }}
      >
        VAR
      </Box>
    );
  // yellow / red card → a small colored card rectangle
  return (
    <Box
      sx={{
        width: 12,
        height: 16,
        borderRadius: "2px",
        bgcolor: type === "yellow" ? "#f4c430" : "#e53935",
      }}
    />
  );
}

/**
 * Horizontal event timeline (0'→max') built from the TxOdds score-update
 * sequence: home events sit above the centre line, away below, each icon
 * positioned at its minute, with a half-time divider at 45'.
 */
function MatchTimeline({
  events,
  homeName,
  awayName,
  homeFlag,
  awayFlag,
  currentMinute,
}: {
  events: WorldCupMatchEvent[];
  homeName: string;
  awayName: string;
  homeFlag?: string | null;
  awayFlag?: string | null;
  currentMinute?: number | null;
}) {
  const theme = useTheme();
  const timelineGuide = alpha(theme.palette.text.primary, 0.13);
  const timelineMinorGuide = alpha(theme.palette.text.primary, 0.1);
  // Render the rail even with no events (pre-kickoff) — markers fill in as the
  // match produces goals/cards.
  const maxMinute = Math.max(90, ...events.map((e) => e.minute ?? 0));
  const max = Math.ceil(maxMinute / 5) * 5;
  const neutralRail = alpha(
    theme.palette.text.primary,
    theme.palette.mode === "dark" ? 0.06 : 0.055,
  );
  const clockMinute =
    currentMinute != null
      ? currentMinute
      : events.length > 0
        ? Math.min(max, maxMinute)
        : 0;
  const leftPct = (m: number | null) =>
    Math.min(100, Math.max(0, ((m ?? 0) / max) * 100));
  // De-collide clustered markers: per team row, push each marker right so
  // consecutive icons keep a minimum horizontal gap instead of overlapping.
  const MARKER_GAP = 4; // percent of the rail
  const adjustedLeft = (() => {
    const map = new Map<number, number>();
    for (const team of ["home", "away"] as const) {
      let last = Number.NEGATIVE_INFINITY;
      events
        .map((e, i) => ({ e, i }))
        .filter((x) => x.e.team === team)
        .sort((a, b) => (a.e.minute ?? 0) - (b.e.minute ?? 0))
        .forEach(({ e, i }) => {
          let l = leftPct(e.minute);
          if (l - last < MARKER_GAP) l = last + MARKER_GAP;
          l = Math.min(100, l);
          map.set(i, l);
          last = l;
        });
    }
    return map;
  })();
  return (
    <Box
      sx={{
        px: 2,
        py: 1.5,
      }}
    >
      <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
        {/* flag column — home top, away bottom */}
        <Box
          sx={{
            position: "relative",
            width: 24,
            flexShrink: 0,
            height: 44,
            mt: 2.75,
          }}
        >
          <Box
            sx={{
              position: "absolute",
              top: "25%",
              transform: "translateY(-50%)",
            }}
          >
            <TeamAvatar
              teamName={homeName}
              logoUrl={homeFlag ?? null}
              color={null}
              size={22}
            />
          </Box>
          <Box
            sx={{
              position: "absolute",
              top: "75%",
              transform: "translateY(-50%)",
            }}
          >
            <TeamAvatar
              teamName={awayName}
              logoUrl={awayFlag ?? null}
              color={null}
              size={22}
            />
          </Box>
        </Box>
        {/* track */}
        <Box sx={{ position: "relative", flex: 1, minWidth: 0, pt: 2.75 }}>
          <Box
            sx={{
              position: "absolute",
              top: 0,
              left: "50%",
              transform: "translateX(-50%)",
              color: theme.palette.text.disabled,
              fontSize: "var(--app-table-secondary-font-size)",
              fontWeight: 600,
              fontVariantNumeric: "tabular-nums",
              lineHeight: 1,
            }}
          >
            {clockMinute}'
          </Box>
          <Box
            sx={{
              position: "relative",
              height: 44,
              overflow: "hidden",
              bgcolor: neutralRail,
            }}
          >
            {[25, 50, 75].map((top) => (
              <Box
                key={top}
                sx={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: `${top}%`,
                  borderTop: `1px dashed ${timelineGuide}`,
                }}
              />
            ))}
            {[15, 30, 60, 75].map((minute) => (
              <Box
                key={minute}
                sx={{
                  position: "absolute",
                  left: `${leftPct(minute)}%`,
                  top: 0,
                  bottom: 0,
                  borderLeft: `1px dotted ${timelineMinorGuide}`,
                }}
              />
            ))}
            {/* centre line */}
            <Box
              sx={{
                position: "absolute",
                left: 0,
                right: 0,
                top: "50%",
                height: 2,
                transform: "translateY(-50%)",
                bgcolor: theme.palette.divider,
              }}
            />
            {/* half-time divider */}
            <Box
              sx={{
                position: "absolute",
                left: `${leftPct(45)}%`,
                top: 0,
                bottom: 0,
                width: "1px",
                bgcolor: theme.palette.divider,
              }}
            />
            {events.map((e, i) => (
              <Tooltip
                key={`${e.minute}-${e.type}-${e.team}-${i}`}
                arrow
                placement="top"
                title={
                  <Box sx={{ textAlign: "center", py: 0.25 }}>
                    <Box
                      sx={{
                        fontWeight: 600,
                        fontSize: "var(--app-table-body-font-size)",
                      }}
                    >
                      {EVENT_LABEL[e.type]}
                      {e.minute != null ? ` · ${e.minute}'` : ""}
                    </Box>
                    <Box
                      sx={{
                        fontSize: "var(--app-table-secondary-font-size)",
                        opacity: 0.85,
                      }}
                    >
                      {e.player ?? (e.team === "home" ? homeName : awayName)}
                    </Box>
                  </Box>
                }
              >
                <Box
                  sx={{
                    position: "absolute",
                    left: `${adjustedLeft.get(i) ?? leftPct(e.minute)}%`,
                    transform: "translateX(-50%)",
                    top: e.team === "home" ? 0 : "50%",
                    height: "50%",
                    display: "flex",
                    flexDirection:
                      e.team === "home" ? "column-reverse" : "column",
                    alignItems: "center",
                    justifyContent: "flex-start",
                    color: theme.palette.text.primary,
                    fontSize: "0.5625rem",
                    cursor: "pointer",
                  }}
                >
                  <EventIcon type={e.type} />
                </Box>
              </Tooltip>
            ))}
          </Box>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              mt: 0.5,
              fontSize: "var(--app-table-secondary-font-size)",
              color: theme.palette.text.disabled,
            }}
          >
            <span>0'</span>
            <span>45'</span>
            <span>{max}'</span>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

const HOME_STAT_COLOR = "#2dd4bf"; // teal (home)
const AWAY_STAT_COLOR = "#e5484d"; // red (away)

type ScoreTeam = { name: string; logo: string | null; color: string | null };

// Live ticking match clock: seconds counter seeded from the feed minute and
// resynced whenever a new minute arrives (only while the match is live).
function useMatchSeconds(
  minute: number | null,
  isLive: boolean,
): number | null {
  const [sec, setSec] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!isLive || minute == null) {
      setSec(null);
      return;
    }
    setSec(minute * 60);
    const id = setInterval(() => {
      setSec((s) => (s == null ? null : s + 1));
    }, 1000);
    return () => clearInterval(id);
  }, [minute, isLive]);
  return sec;
}

function formatMatchClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function LiveScoreboardPanel({
  score,
  home,
  away,
  volStr,
  kickoffISO,
  provider,
  venues,
  onSelectVenue,
  embedded = false,
  notStarted = false,
}: {
  score: WorldCupLiveScore | null;
  home: ScoreTeam;
  away: ScoreTeam;
  volStr: string | null;
  kickoffISO: string | null;
  provider: ProviderId;
  /** Available venues for this match — enables the source dropdown when >1. */
  venues?: ProviderId[];
  /** Switch the active venue (drives the market cards below). */
  onSelectVenue?: (id: ProviderId) => void;
  /** Render without its own card chrome (nested inside the merged card). */
  embedded?: boolean;
  /** Pre-match: show a 0-0 board + "Reg Time", no pill/timeline. */
  notStarted?: boolean;
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const textPrimary = theme.palette.text.primary;
  const textSecondary = theme.palette.text.secondary;
  const homeName = home.name;
  const awayName = away.name;
  // Venue (market-source) dropdown — shown when the match has >1 venue.
  const [venueAnchor, setVenueAnchor] = React.useState<HTMLElement | null>(
    null,
  );
  const canSwitchVenue = !!onSelectVenue && (venues?.length ?? 0) > 1;
  // Shared "Control Room": derives the broadcast action (event/side/possession)
  // from the live feed — drives the bg glow, possession bar, chip + takeover.
  const action = deriveMatchAction(score, notStarted);
  const live = action.mode === "live" && (score?.isLive ?? false);
  const ended = action.mode === "ended";

  const homeWin = ended && action.winner === "home";
  const awayWin = ended && action.winner === "away";
  const draw = ended && action.winner === "draw";
  // Full-time: dim the non-winner; a draw keeps both at full opacity.
  const homeDim = ended && !draw && !homeWin;
  const awayDim = ended && !draw && !awayWin;
  const homeColor = home.color || "#2dd4bf";
  const awayColor = away.color || "#e5484d";

  // Live ticking clock (M:SS); resyncs to the feed minute on each update.
  const matchSec = useMatchSeconds(
    score?.minute ?? null,
    score?.isLive ?? false,
  );

  // Kickoff date + time (e.g. "Jun 14" · "3:08 PM"); empty when unparseable.
  const kickoffMs = kickoffISO ? Date.parse(kickoffISO) : Number.NaN;
  const kickoffDate = Number.isFinite(kickoffMs)
    ? new Date(kickoffMs).toLocaleDateString([], {
        month: "short",
        day: "numeric",
      })
    : "";
  const kickoffTime = Number.isFinite(kickoffMs)
    ? new Date(kickoffMs).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  const metaParts = [
    volStr ? `${volStr} Vol` : "",
    kickoffDate,
    kickoffTime,
  ].filter(Boolean);

  const scoreCell = (
    n: number | null,
    opts?: { dim?: boolean; winGlow?: string },
  ) => (
    <Box
      sx={{
        position: "relative",
        zIndex: 2,
        minWidth: "2.5rem",
        py: 0.5,
        textAlign: "center",
        borderRadius: "0.375rem",
        bgcolor: opts?.winGlow
          ? alpha(opts.winGlow, isDark ? 0.18 : 0.13)
          : alpha(textPrimary, isDark ? 0.08 : 0.06),
        // Winner: a crisp coloured border glow instead of a soft blur.
        border: opts?.winGlow
          ? `2px solid ${opts.winGlow}`
          : `1px solid ${alpha(textPrimary, isDark ? 0.06 : 0.08)}`,
        fontSize: "1.75rem",
        fontWeight: 650,
        color: textPrimary,
        fontVariantNumeric: "tabular-nums",
        opacity: opts?.dim ? 0.55 : 1,
        boxShadow: opts?.winGlow
          ? `0 0 0 3px ${alpha(opts.winGlow, 0.25)}`
          : "none",
        transition: "opacity 0.4s ease, box-shadow 0.4s ease",
      }}
    >
      {n ?? 0}
    </Box>
  );

  return (
    <Box
      sx={
        embedded
          ? undefined
          : {
              borderRadius: "0.75rem",
              overflow: "hidden",
              mb: 2,
            }
      }
    >
      {/* Top bar — market source (Polymarket) + live-state chip. */}
      <Box
        sx={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          px: 2,
          py: 1.25,
        }}
      >
        {canSwitchVenue ? (
          <>
            <Box
              component="button"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setVenueAnchor(e.currentTarget);
              }}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                px: 0.75,
                py: 0.25,
                border: "none",
                borderRadius: "0.5rem",
                bgcolor: "transparent",
                color: "inherit",
                cursor: "pointer",
                font: "inherit",
                transition: "background-color 0.15s ease",
                "&:hover": {
                  bgcolor: alpha(textPrimary, isDark ? 0.08 : 0.06),
                },
              }}
              aria-label="Select venue"
            >
              <ProviderSquareIcon id={provider} size={20} />
              <Typography
                sx={{
                  fontWeight: 600,
                  fontSize: "var(--app-table-body-font-size)",
                  color: textPrimary,
                }}
              >
                {providerLabel(provider)}
              </Typography>
              <KeyboardArrowDownIcon
                sx={{
                  fontSize: 18,
                  color: textSecondary,
                  transition: "transform 0.15s ease",
                  transform: venueAnchor ? "rotate(180deg)" : "none",
                }}
              />
            </Box>
            <Menu
              anchorEl={venueAnchor}
              open={!!venueAnchor}
              onClose={() => setVenueAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
              transformOrigin={{ vertical: "top", horizontal: "center" }}
            >
              {(venues ?? []).map((id) => (
                <MenuItem
                  key={id}
                  selected={id === provider}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectVenue?.(id);
                    setVenueAnchor(null);
                  }}
                  sx={{ display: "flex", alignItems: "center", gap: 1 }}
                >
                  <ProviderSquareIcon id={id} size={18} />
                  <Typography
                    sx={{
                      fontWeight: 600,
                      fontSize: "var(--app-table-body-font-size)",
                    }}
                  >
                    {providerLabel(id)}
                  </Typography>
                </MenuItem>
              ))}
            </Menu>
          </>
        ) : (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <ProviderSquareIcon id={provider} size={20} />
            <Typography
              sx={{
                fontWeight: 600,
                fontSize: "var(--app-table-body-font-size)",
                color: textPrimary,
              }}
            >
              {providerLabel(provider)}
            </Typography>
          </Box>
        )}
      </Box>

      {/* Scoreboard — transparent surface; page background shows through. */}
      <Box
        sx={{
          position: "relative",
          py: 2.5,
          px: 2,
          textAlign: "center",
          overflow: "hidden",
        }}
      >
        {/* phase / LIVE clock */}
        <Box
          sx={{
            position: "relative",
            zIndex: 2,
            mb: 1.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 0.75,
          }}
        >
          {ended ? (
            <Box
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                px: 1.25,
                py: 0.375,
                borderRadius: "999px",
                bgcolor: alpha(textPrimary, isDark ? 0.1 : 0.06),
                border: `1px solid ${alpha(textPrimary, isDark ? 0.25 : 0.14)}`,
                fontWeight: 650,
                fontSize: "var(--app-table-secondary-font-size)",
                letterSpacing: 0,
                color: textPrimary,
                textShadow: isDark ? "0 2px 8px rgba(0,0,0,0.5)" : "none",
              }}
            >
              {(action.label || "Full-time").toUpperCase()}
              {draw ? " · DRAW" : ""}
            </Box>
          ) : (
            <>
              {live && (
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    bgcolor: "#ff3b4e",
                  }}
                />
              )}
              <Typography
                sx={{
                  fontWeight: 650,
                  color: textPrimary,
                  fontSize: "var(--app-table-body-font-size)",
                  letterSpacing: 0,
                  textShadow: isDark ? "0 2px 8px rgba(0,0,0,0.5)" : "none",
                }}
              >
                {notStarted ? "Kick-off soon" : score?.phase}
                {!notStarted && score?.isLive && matchSec != null
                  ? ` · ${formatMatchClock(matchSec)}`
                  : !notStarted && score?.minute != null
                    ? ` · ${score.minute}'`
                    : ""}
              </Typography>
            </>
          )}
        </Box>
        <Box
          sx={{
            position: "relative",
            zIndex: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: { xs: 1, sm: 1.5 },
            width: "100%",
            maxWidth: { sm: 520, md: 600 },
            mx: "auto",
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 0.4,
              flex: { xs: "0 1 auto", sm: "1 1 0" },
              minWidth: 0,
              opacity: homeDim ? 0.55 : 1,
              transition: "opacity 0.4s ease",
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.35,
              }}
            >
              <TeamAvatar
                teamName={homeName}
                logoUrl={home.logo}
                color={home.color}
                size={38}
              />
            </Box>
            <Typography
              sx={{
                maxWidth: { xs: 92, sm: 140 },
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                textAlign: "center",
                fontSize: "var(--app-market-title-font-size)",
                fontWeight: 650,
                color: textPrimary,
                textShadow: homeWin ? `0 0 12px ${homeColor}` : "none",
              }}
            >
              {homeName}
            </Typography>
          </Box>
          {scoreCell(notStarted ? 0 : (score?.homeGoals ?? 0), {
            dim: homeDim,
            winGlow: homeWin ? homeColor : undefined,
          })}
          {scoreCell(notStarted ? 0 : (score?.awayGoals ?? 0), {
            dim: awayDim,
            winGlow: awayWin ? awayColor : undefined,
          })}
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 0.4,
              flex: { xs: "0 1 auto", sm: "1 1 0" },
              minWidth: 0,
              opacity: awayDim ? 0.55 : 1,
              transition: "opacity 0.4s ease",
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.35,
              }}
            >
              <TeamAvatar
                teamName={awayName}
                logoUrl={away.logo}
                color={away.color}
                size={38}
              />
            </Box>
            <Typography
              sx={{
                maxWidth: { xs: 92, sm: 140 },
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                textAlign: "center",
                fontSize: "var(--app-market-title-font-size)",
                fontWeight: 650,
                color: textPrimary,
                textShadow: awayWin ? `0 0 12px ${awayColor}` : "none",
              }}
            >
              {awayName}
            </Typography>
          </Box>
        </Box>
        {/* Meta: volume · date · time (dot-separated). */}
        {metaParts.length > 0 && (
          <Typography
            sx={{
              position: "relative",
              zIndex: 2,
              mt: 1.5,
              fontSize: "var(--app-table-body-font-size)",
              fontWeight: 600,
              color: textSecondary,
            }}
          >
            {metaParts.join(" · ")}
          </Typography>
        )}

        {/* Possession momentum bar (live, when stats exist). */}
        {live && score?.stats != null && (
          <Box
            sx={{
              position: "relative",
              zIndex: 2,
              mt: 1.5,
              mx: "auto",
              maxWidth: "20rem",
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            <Typography
              sx={{
                fontSize: "var(--app-table-secondary-font-size)",
                fontWeight: 650,
                color: textPrimary,
                minWidth: "2.25rem",
                textAlign: "left",
                textShadow: isDark ? "0 1px 4px rgba(0,0,0,0.7)" : "none",
              }}
            >
              {Math.round(action.possessionPct)}%
            </Typography>
            <Box
              sx={{
                flex: 1,
                height: 7,
                borderRadius: "999px",
                overflow: "hidden",
                display: "flex",
                bgcolor: alpha(textPrimary, isDark ? 0.16 : 0.1),
              }}
            >
              <Box
                sx={{
                  width: `${action.possessionPct}%`,
                  bgcolor: homeColor,
                  opacity: 0.9,
                  transition: "width 0.9s cubic-bezier(.2,.8,.2,1)",
                }}
              />
              <Box
                sx={{
                  width: `${100 - action.possessionPct}%`,
                  bgcolor: awayColor,
                  opacity: 0.9,
                  transition: "width 0.9s cubic-bezier(.2,.8,.2,1)",
                }}
              />
            </Box>
            <Typography
              sx={{
                fontSize: "var(--app-table-secondary-font-size)",
                fontWeight: 650,
                color: textPrimary,
                minWidth: "2.25rem",
                textAlign: "right",
                textShadow: isDark ? "0 1px 4px rgba(0,0,0,0.7)" : "none",
              }}
            >
              {Math.round(100 - action.possessionPct)}%
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
}

// ── Match Details tabs (default-collapsed; stats + timeline + lineups) ──

function TabEmpty({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Box sx={{ py: 4, textAlign: "center" }}>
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

function SectionLabel({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <Typography
      sx={{
        fontSize: "var(--app-table-secondary-font-size)",
        fontWeight: 600,
        letterSpacing: 0,
        textTransform: "uppercase",
        color: theme.palette.text.disabled,
        mt: 1.5,
        mb: 0.5,
      }}
    >
      {children}
    </Typography>
  );
}

function StandingsMini({
  group,
  rows,
  highlight,
}: {
  group: string | null;
  rows: WorldCupStanding[];
  highlight: Set<string>;
}) {
  const theme = useTheme();
  return (
    <Box>
      <SectionLabel>
        {group ? `Group ${group} Standings` : "Standings"}
      </SectionLabel>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1.25rem 1fr repeat(4, 1.75rem)",
          alignItems: "center",
          fontSize: "var(--app-table-secondary-font-size)",
          color: theme.palette.text.disabled,
          fontWeight: 600,
          px: 0.5,
          py: 0.5,
        }}
      >
        <span>#</span>
        <span>TEAM</span>
        <span style={{ textAlign: "center" }}>PL</span>
        <span style={{ textAlign: "center" }}>W</span>
        <span style={{ textAlign: "center" }}>D</span>
        <span style={{ textAlign: "center" }}>PTS</span>
      </Box>
      {rows.map((r, i) => {
        const on = highlight.has(r.name);
        return (
          <Box
            key={r.name}
            sx={{
              display: "grid",
              gridTemplateColumns: "1.25rem 1fr repeat(4, 1.75rem)",
              alignItems: "center",
              px: 0.5,
              py: 0.625,
              borderRadius: "0.375rem",
              bgcolor: on ? `${theme.palette.primary.main}1f` : "transparent",
              fontWeight: on ? 650 : 500,
            }}
          >
            <span style={{ color: theme.palette.text.secondary }}>{i + 1}</span>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                minWidth: 0,
              }}
            >
              <TeamAvatar
                teamName={r.name}
                logoUrl={r.logo}
                color={null}
                size={18}
              />
              <Typography
                sx={{
                  fontSize: "var(--app-table-body-font-size)",
                  fontWeight: "inherit",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {r.name}
              </Typography>
            </Box>
            <span
              style={{
                textAlign: "center",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {r.pl}
            </span>
            <span
              style={{
                textAlign: "center",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {r.w}
            </span>
            <span
              style={{
                textAlign: "center",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {r.d}
            </span>
            <span
              style={{
                textAlign: "center",
                fontVariantNumeric: "tabular-nums",
                color: theme.palette.primary.main,
                fontWeight: 650,
              }}
            >
              {r.pts}
            </span>
          </Box>
        );
      })}
    </Box>
  );
}

// 3-letter team code from a name (e.g. "South Africa" → "SOU").
function code3(name: string): string {
  const clean = name.replace(/[^A-Za-z ]/g, "").trim();
  return (clean.slice(0, 3) || "—").toUpperCase();
}

// Reusable football-pitch line markings (boundary, halfway, centre circle/spot,
// penalty + 6-yard boxes, penalty spots). Sized in rem so circles stay round on
// any container width. Used by the lineup pitch.
const PITCH_LINE = "rgba(255,255,255,0.22)";
function PitchMarkings() {
  const penaltyBox = (side: "left" | "right", w: string, h: string) => (
    <Box
      aria-hidden
      sx={{
        position: "absolute",
        top: "50%",
        transform: "translateY(-50%)",
        [side]: "0.5rem",
        width: w,
        height: h,
        border: `2px solid ${PITCH_LINE}`,
        ...(side === "left"
          ? { borderLeft: "none", borderRadius: "0 4px 4px 0" }
          : { borderRight: "none", borderRadius: "4px 0 0 4px" }),
      }}
    />
  );
  const spot = (sx: object) => (
    <Box
      aria-hidden
      sx={{
        position: "absolute",
        top: "50%",
        width: 5,
        height: 5,
        borderRadius: "50%",
        bgcolor: PITCH_LINE,
        ...sx,
      }}
    />
  );
  return (
    <>
      {/* boundary */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          inset: "0.5rem",
          border: `2px solid ${PITCH_LINE}`,
          borderRadius: "3px",
        }}
      />
      {/* halfway line */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          top: "0.5rem",
          bottom: "0.5rem",
          left: "50%",
          width: "2px",
          bgcolor: PITCH_LINE,
        }}
      />
      {/* centre circle + spot */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%,-50%)",
          width: "5rem",
          height: "5rem",
          border: `2px solid ${PITCH_LINE}`,
          borderRadius: "50%",
        }}
      />
      {spot({ left: "50%", transform: "translate(-50%,-50%)" })}
      {/* penalty boxes + 6-yard boxes */}
      {penaltyBox("left", "3rem", "60%")}
      {penaltyBox("right", "3rem", "60%")}
      {penaltyBox("left", "1.25rem", "30%")}
      {penaltyBox("right", "1.25rem", "30%")}
      {/* penalty spots */}
      {spot({ left: "2.4rem", transform: "translate(-50%,-50%)" })}
      {spot({ right: "2.4rem", transform: "translate(50%,-50%)" })}
    </>
  );
}

// ── Statistics tab (Sofascore-style, real feed data only) ──
function StatisticsPanel({
  score,
  notStarted = false,
  homeColor = HOME_STAT_COLOR,
  awayColor = AWAY_STAT_COLOR,
}: {
  score: WorldCupLiveScore | null;
  notStarted?: boolean;
  /** Country colours for the stat bars (fall back to teal/red). */
  homeColor?: string;
  awayColor?: string;
}) {
  const theme = useTheme();
  const [page, setPage] = React.useState(0);
  // Pre-kickoff: show the full stat sheet zero-filled instead of hiding it.
  const zeroTeam = {
    shots: 0,
    shotsOnTarget: 0,
    attacks: 0,
    dangerousAttacks: 0,
    possessionPct: null,
  };
  const s =
    score?.stats ?? (notStarted ? { home: zeroTeam, away: zeroTeam } : null);
  if (!s) return <TabEmpty text="Available once the match is live." />;
  // Coerce numeric stats to finite numbers so a partial/null live frame can't
  // produce NaN bar widths. possessionPct stays nullable (guarded with ?? 50).
  const num = (n: number | null | undefined) =>
    Number.isFinite(n as number) ? (n as number) : 0;
  const norm = (t: typeof s.home) => ({
    shots: num(t.shots),
    shotsOnTarget: num(t.shotsOnTarget),
    attacks: num(t.attacks),
    dangerousAttacks: num(t.dangerousAttacks),
    possessionPct: t.possessionPct,
  });
  const home = norm(s.home);
  const away = norm(s.away);

  const avgMin = (attacks: number) => {
    if (!attacks || score?.minute == null || score.minute <= 0) return "—";
    const sec = Math.round((score.minute * 60) / attacks);
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  };

  const bar = (label: string, h: number, a: number, suffix = "") => {
    const total = h + a;
    const hp = total > 0 ? (h / total) * 100 : 50;
    return (
      <Box key={label} sx={{ mb: 1.25 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "var(--app-table-body-font-size)",
            mb: 0.5,
          }}
        >
          <Typography
            sx={{ fontWeight: 650, fontVariantNumeric: "tabular-nums" }}
          >
            {h}
            {suffix}
          </Typography>
          <Typography sx={{ color: theme.palette.text.secondary }}>
            {label}
          </Typography>
          <Typography
            sx={{ fontWeight: 650, fontVariantNumeric: "tabular-nums" }}
          >
            {a}
            {suffix}
          </Typography>
        </Box>
        {/* Pre-match: show the 0/0 numbers only — no bars until kick-off. */}
        {!notStarted && (
          <Box sx={{ display: "flex", gap: 0.5, height: 6 }}>
            <Box
              sx={{
                flex: 1,
                display: "flex",
                justifyContent: "flex-end",
                borderRadius: "999px",
                overflow: "hidden",
                bgcolor:
                  theme.palette.mode === "dark"
                    ? "rgba(255,255,255,0.08)"
                    : "rgba(0,0,0,0.06)",
              }}
            >
              <Box sx={{ width: `${hp}%`, bgcolor: homeColor }} />
            </Box>
            <Box
              sx={{
                flex: 1,
                display: "flex",
                borderRadius: "999px",
                overflow: "hidden",
                bgcolor:
                  theme.palette.mode === "dark"
                    ? "rgba(255,255,255,0.08)"
                    : "rgba(0,0,0,0.06)",
              }}
            >
              <Box sx={{ width: `${100 - hp}%`, bgcolor: awayColor }} />
            </Box>
          </Box>
        )}
      </Box>
    );
  };

  const offH = Math.max(0, home.shots - home.shotsOnTarget);
  const offA = Math.max(0, away.shots - away.shotsOnTarget);
  const maxDanger = Math.max(1, home.dangerousAttacks, away.dangerousAttacks);

  const bars: Array<{ label: string; h: number; a: number; suffix?: string }> =
    [
      {
        label: "Ball possession",
        h: notStarted ? 0 : (home.possessionPct ?? 50),
        a: notStarted ? 0 : (away.possessionPct ?? 50),
        suffix: "%",
      },
      { label: "Shots", h: home.shots, a: away.shots },
      {
        label: "Shots on target",
        h: home.shotsOnTarget,
        a: away.shotsOnTarget,
      },
      { label: "Shots off target", h: offH, a: offA },
      { label: "Attacks", h: home.attacks, a: away.attacks },
      {
        label: "Dangerous attacks",
        h: home.dangerousAttacks,
        a: away.dangerousAttacks,
      },
      {
        label: "Corners",
        h: score?.homeCorners ?? 0,
        a: score?.awayCorners ?? 0,
      },
      {
        label: "Yellow cards",
        h: score?.homeYellow ?? 0,
        a: score?.awayYellow ?? 0,
      },
      { label: "Red cards", h: score?.homeRed ?? 0, a: score?.awayRed ?? 0 },
    ];
  const PER_PAGE = 5;
  const pageCount = Math.ceil(bars.length / PER_PAGE);
  const safePage = Math.min(page, pageCount - 1);
  const pageBars = bars.slice(
    safePage * PER_PAGE,
    safePage * PER_PAGE + PER_PAGE,
  );
  const pagerBtn = (disabled: boolean) => ({
    border: "none",
    cursor: disabled ? "default" : "pointer",
    bgcolor: "transparent",
    color: disabled ? theme.palette.text.disabled : theme.palette.text.primary,
    fontSize: "1.125rem",
    lineHeight: 1,
    px: 0.5,
    opacity: disabled ? 0.4 : 1,
  });

  return (
    <Box sx={{ pt: 1 }}>
      {/* summary strip: avg min/attack + dangerous-attack counts */}
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          pb: 1.5,
          mb: 0.5,
        }}
      >
        <Box sx={{ textAlign: "center", flex: 1 }}>
          <Typography
            sx={{
              fontSize: "var(--app-market-title-font-size)",
              fontWeight: 650,
            }}
          >
            {avgMin(home.attacks)}
          </Typography>
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: theme.palette.text.disabled,
            }}
          >
            AVG MIN / ATTACK
          </Typography>
        </Box>
        <Box sx={{ textAlign: "center", flex: 1 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              gap: 1,
              height: 44,
            }}
          >
            <Typography
              sx={{
                fontSize: "var(--app-market-title-font-size)",
                fontWeight: 650,
              }}
            >
              {home.dangerousAttacks}
            </Typography>
            <Box
              sx={{
                width: 10,
                height: `${(home.dangerousAttacks / maxDanger) * 100}%`,
                bgcolor: homeColor,
                borderRadius: "2px 2px 0 0",
                minHeight: 4,
              }}
            />
            <Box
              sx={{
                width: 10,
                height: `${(away.dangerousAttacks / maxDanger) * 100}%`,
                bgcolor: awayColor,
                borderRadius: "2px 2px 0 0",
                minHeight: 4,
              }}
            />
            <Typography
              sx={{
                fontSize: "var(--app-market-title-font-size)",
                fontWeight: 650,
              }}
            >
              {away.dangerousAttacks}
            </Typography>
          </Box>
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: theme.palette.text.disabled,
            }}
          >
            DANGEROUS ATTACK
          </Typography>
        </Box>
        <Box sx={{ textAlign: "center", flex: 1 }}>
          <Typography
            sx={{
              fontSize: "var(--app-market-title-font-size)",
              fontWeight: 650,
            }}
          >
            {avgMin(away.attacks)}
          </Typography>
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: theme.palette.text.disabled,
            }}
          >
            AVG MIN / ATTACK
          </Typography>
        </Box>
      </Box>

      {/* pager (too many rows for one page) */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 0.5,
          mb: 0.5,
        }}
      >
        <Box
          component="button"
          onClick={() => setPage(Math.max(0, safePage - 1))}
          sx={pagerBtn(safePage === 0)}
        >
          ‹
        </Box>
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 600,
            color: theme.palette.text.secondary,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {safePage + 1}/{pageCount}
        </Typography>
        <Box
          component="button"
          onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
          sx={pagerBtn(safePage === pageCount - 1)}
        >
          ›
        </Box>
      </Box>
      {pageBars.map((b) => bar(b.label, b.h, b.a, b.suffix ?? ""))}
    </Box>
  );
}

// ── Timeline tab (vertical, grouped by half, real events) ──
function TimelinePanel({
  score,
  home,
  away,
}: {
  score: WorldCupLiveScore | null | undefined;
  home: ScoreTeam;
  away: ScoreTeam;
}) {
  const theme = useTheme();
  if (!score || score.events.length === 0)
    return <TabEmpty text="No timeline events yet." />;

  const describe = (e: WorldCupMatchEvent) => {
    const teamName = e.team === "home" ? home.name : away.name;
    if (e.type === "corner") return `Corner — ${teamName}`;
    return e.player
      ? `${EVENT_LABEL[e.type]} — ${e.player}`
      : EVENT_LABEL[e.type];
  };

  const sorted = [...(score.events ?? [])].sort(
    (a, b) => (b.minute ?? 0) - (a.minute ?? 0),
  );
  const second = sorted.filter((e) => (e.minute ?? 0) > 45);
  const first = sorted.filter((e) => (e.minute ?? 0) <= 45);

  const row = (e: WorldCupMatchEvent, i: number) => {
    const t = e.team === "home" ? home : away;
    return (
      <Box
        key={`${e.minute}-${e.type}-${i}`}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          py: 1,
          borderTop: `1px solid ${theme.palette.divider}`,
        }}
      >
        <Typography
          sx={{
            width: "2.25rem",
            fontWeight: 650,
            fontVariantNumeric: "tabular-nums",
            color: theme.palette.text.secondary,
          }}
        >
          {e.minute != null ? `${e.minute}'` : ""}
        </Typography>
        <TeamAvatar
          teamName={t.name}
          logoUrl={t.logo}
          color={t.color}
          size={18}
        />
        <Typography
          sx={{
            width: "2.5rem",
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 600,
            color: theme.palette.text.secondary,
          }}
        >
          {code3(t.name)}
        </Typography>
        <Box
          sx={{
            width: "1.25rem",
            display: "flex",
            justifyContent: "center",
            color: theme.palette.text.secondary,
          }}
        >
          <EventIcon type={e.type} />
        </Box>
        <Typography
          sx={{
            flex: 1,
            minWidth: 0,
            fontSize: "var(--app-table-body-font-size)",
            fontWeight: 600,
          }}
        >
          {describe(e)}
        </Typography>
      </Box>
    );
  };

  const half = (
    title: string,
    list: WorldCupMatchEvent[],
    scoreLabel: string | null,
  ) =>
    list.length > 0 ? (
      <Box sx={{ mb: 1 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            py: 0.75,
          }}
        >
          <Typography
            sx={{
              fontWeight: 650,
              fontSize: "var(--app-market-title-font-size)",
            }}
          >
            {title}
          </Typography>
          {scoreLabel && (
            <Typography
              sx={{ fontWeight: 650, fontVariantNumeric: "tabular-nums" }}
            >
              {scoreLabel}
            </Typography>
          )}
        </Box>
        {list.map(row)}
      </Box>
    ) : null;

  const p = score.periods;
  const h1Label = p?.h1
    ? `${p.h1.homeGoals ?? 0} - ${p.h1.awayGoals ?? 0}`
    : null;
  const ftLabel = `${score.homeGoals ?? 0} - ${score.awayGoals ?? 0}`;

  return (
    <Box sx={{ pt: 0.5 }}>
      {half("2nd Half", second, ftLabel)}
      {half("1st Half", first, h1Label)}
    </Box>
  );
}

// ── Lineups tab: both teams on one horizontal pitch (home left / away right) ──
const HOME_PITCH_COLS: PlayerLine[] = ["GK", "DEF", "MID", "FWD"]; // left→center
const AWAY_PITCH_COLS: PlayerLine[] = ["FWD", "MID", "DEF", "GK"]; // center→right

type PlayerBadges = { yellow: boolean; red: boolean; goal: boolean };

function buildBadges(
  events: WorldCupMatchEvent[],
  team: "home" | "away",
): Map<string, PlayerBadges> {
  const map = new Map<string, PlayerBadges>();
  for (const e of events) {
    if (e.team !== team || !e.player) continue;
    const b = map.get(e.player) ?? { yellow: false, red: false, goal: false };
    if (e.type === "yellow") b.yellow = true;
    else if (e.type === "red") b.red = true;
    else if (e.type === "goal" || e.type === "penalty") b.goal = true;
    map.set(e.player, b);
  }
  return map;
}

function PitchDot({
  player,
  accent,
  flag,
  badges,
  reduce,
}: {
  player: LineupPlayer;
  accent: string;
  flag?: string | null;
  badges?: PlayerBadges;
  reduce: boolean;
}) {
  return (
    <Tooltip arrow title={player.name}>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 0.25,
          minWidth: 0,
        }}
      >
        <Box sx={{ position: "relative" }}>
          <motion.div
            variants={{
              hidden: { scale: 0, opacity: 0 },
              show: {
                scale: 1,
                opacity: 1,
                transition: reduce
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 320, damping: 18 },
              },
            }}
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: accent,
              color: "#06281f",
              fontWeight: 650,
              fontSize: "var(--app-table-secondary-font-size)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
            }}
          >
            {player.number ?? ""}
          </motion.div>
          {flag && (
            <Box
              component="img"
              src={flag}
              alt=""
              sx={{
                position: "absolute",
                left: -3,
                bottom: -2,
                width: 13,
                height: 13,
                borderRadius: "50%",
                objectFit: "cover",
                border: "1.5px solid #14773f",
              }}
            />
          )}
          {badges && (badges.yellow || badges.red || badges.goal) && (
            <Box
              sx={{
                position: "absolute",
                top: -4,
                right: -5,
                display: "flex",
                gap: 0.25,
              }}
            >
              {badges.goal && (
                <SportsSoccerIcon sx={{ fontSize: "0.75rem", color: "#fff" }} />
              )}
              {badges.yellow && (
                <Box
                  sx={{
                    width: 7,
                    height: 10,
                    borderRadius: "1px",
                    bgcolor: "#f4c430",
                  }}
                />
              )}
              {badges.red && (
                <Box
                  sx={{
                    width: 7,
                    height: 10,
                    borderRadius: "1px",
                    bgcolor: "#e53935",
                  }}
                />
              )}
            </Box>
          )}
        </Box>
        <Typography
          sx={{
            fontSize: "0.5625rem",
            fontWeight: 600,
            color: "rgba(255,255,255,0.95)",
            maxWidth: "4.5rem",
            textAlign: "center",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            textShadow: "0 1px 2px rgba(0,0,0,0.6)",
          }}
        >
          {player.name}
        </Typography>
      </Box>
    </Tooltip>
  );
}

function TwoTeamPitch({
  lineups,
  home,
  away,
  events,
}: {
  lineups: { home: TeamLineup; away: TeamLineup };
  home: ScoreTeam;
  away: ScoreTeam;
  events: WorldCupMatchEvent[];
}) {
  const reduce = useReducedMotion();
  const homeAccent = home.color ?? HOME_STAT_COLOR;
  const awayAccent = away.color ?? AWAY_STAT_COLOR;
  const homeBadges = buildBadges(events, "home");
  const awayBadges = buildBadges(events, "away");

  const half = (
    team: TeamLineup,
    cols: PlayerLine[],
    accent: string,
    flag: string | null,
    badges: Map<string, PlayerBadges>,
  ) => {
    const starters = (team.players ?? []).filter((p) => p.starter);
    const byLine = (line: PlayerLine) =>
      starters.filter((p) => p.line === line);
    return (
      <Box sx={{ flex: 1, display: "flex" }}>
        {cols.map((line) => {
          const players = byLine(line);
          if (players.length === 0) return null;
          return (
            <Box
              key={line}
              sx={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-around",
                alignItems: "center",
                py: 2,
              }}
            >
              {players.map((p, i) => (
                <PitchDot
                  key={`${p.number}-${p.name}-${i}`}
                  player={p}
                  accent={accent}
                  flag={flag}
                  badges={badges.get(p.name)}
                  reduce={!!reduce}
                />
              ))}
            </Box>
          );
        })}
      </Box>
    );
  };

  const formation = (team: TeamLineup) => {
    const starters = (team.players ?? []).filter((p) => p.starter);
    return ["DEF", "MID", "FWD"]
      .map((l) => starters.filter((p) => p.line === (l as PlayerLine)).length)
      .filter((n) => n > 0)
      .join("-");
  };

  return (
    <Box>
      {/* headers */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mb: 0.75,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <TeamAvatar
            teamName={home.name}
            logoUrl={home.logo}
            color={home.color}
            size={20}
          />
          <Typography
            sx={{
              fontWeight: 650,
              fontSize: "var(--app-table-body-font-size)",
            }}
          >
            {home.name}
          </Typography>
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: "text.secondary",
            }}
          >
            {formation(lineups.home)}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: "text.secondary",
            }}
          >
            {formation(lineups.away)}
          </Typography>
          <Typography
            sx={{
              fontWeight: 650,
              fontSize: "var(--app-table-body-font-size)",
            }}
          >
            {away.name}
          </Typography>
          <TeamAvatar
            teamName={away.name}
            logoUrl={away.logo}
            color={away.color}
            size={20}
          />
        </Box>
      </Box>
      {/* pitch */}
      <Box
        component={motion.div}
        initial="hidden"
        animate="show"
        variants={{
          show: { transition: { staggerChildren: reduce ? 0 : 0.02 } },
        }}
        sx={{
          position: "relative",
          height: "20rem",
          borderRadius: "0.75rem",
          overflow: "hidden",
          background:
            "repeating-linear-gradient(90deg, #1c7a42 0 3rem, #1a7340 3rem 6rem)",
          boxShadow: "inset 0 0 0 2px rgba(255,255,255,0.16)",
        }}
      >
        <PitchMarkings />
        <Box
          sx={{
            position: "relative",
            display: "flex",
            height: "100%",
            zIndex: 1,
          }}
        >
          {half(
            lineups.home,
            HOME_PITCH_COLS,
            homeAccent,
            home.logo,
            homeBadges,
          )}
          {half(
            lineups.away,
            AWAY_PITCH_COLS,
            awayAccent,
            away.logo,
            awayBadges,
          )}
        </Box>
      </Box>
    </Box>
  );
}

/** Pitch line → readable position label for the roster lists. */
const LINE_LABEL: Record<PlayerLine, string> = {
  GK: "Goalkeeper",
  DEF: "Defence",
  MID: "Midfield",
  FWD: "Attack",
};

/** One team's full roster: starters grouped by line, then coach + bench. */
function TeamRosterList({
  lineup,
  team,
}: {
  lineup: TeamLineup;
  team: ScoreTeam;
}) {
  const theme = useTheme();
  const starters = (lineup.players ?? []).filter((p) => p.starter);
  const bench = (lineup.players ?? []).filter((p) => !p.starter);

  const playerRow = (p: LineupPlayer, i: number) => (
    <Box
      key={`${p.number}-${p.name}-${i}`}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        py: 0.5,
        fontSize: "var(--app-table-body-font-size)",
        borderTop: i === 0 ? "none" : `1px solid ${theme.palette.divider}`,
      }}
    >
      <Typography
        sx={{
          width: "1.75rem",
          color: theme.palette.text.disabled,
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {p.number ?? ""}
      </Typography>
      <Typography
        sx={{
          flex: 1,
          minWidth: 0,
          fontWeight: 600,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {p.name}
      </Typography>
      <Typography
        sx={{
          fontSize: "var(--app-table-secondary-font-size)",
          fontWeight: 600,
          color: theme.palette.text.disabled,
        }}
      >
        {p.line}
      </Typography>
    </Box>
  );

  return (
    <Box sx={{ pt: 0.5 }}>
      {/* Team header: flag + name + formation */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
        <TeamAvatar
          teamName={team.name}
          logoUrl={team.logo}
          color={team.color}
          size={22}
        />
        <Typography
          sx={{
            fontWeight: 650,
            fontSize: "var(--app-market-title-font-size)",
          }}
        >
          {team.name}
        </Typography>
        {lineup.formation && (
          <Typography
            sx={{
              fontWeight: 700,
              fontSize: "var(--app-table-body-font-size)",
              color: theme.palette.text.secondary,
            }}
          >
            {lineup.formation}
          </Typography>
        )}
      </Box>
      {lineup.coach && (
        <Box
          sx={{
            display: "flex",
            gap: 1,
            pb: 0.75,
            fontSize: "var(--app-table-body-font-size)",
          }}
        >
          <Typography
            sx={{ width: "3.5rem", color: theme.palette.text.disabled }}
          >
            Coach
          </Typography>
          <Typography sx={{ fontWeight: 700 }}>{lineup.coach}</Typography>
        </Box>
      )}
      {(["GK", "DEF", "MID", "FWD"] as PlayerLine[]).map((line) => {
        const group = starters.filter((p) => p.line === line);
        if (group.length === 0) return null;
        return (
          <Box key={line} sx={{ mb: 1 }}>
            <SectionLabel>{LINE_LABEL[line]}</SectionLabel>
            {group.map(playerRow)}
          </Box>
        );
      })}
      {bench.length > 0 && (
        <Box sx={{ mb: 0.5 }}>
          <SectionLabel>Bench</SectionLabel>
          {bench.map(playerRow)}
        </Box>
      )}
    </Box>
  );
}

function LineupsTabContent({
  lineups,
  home,
  away,
  events,
}: {
  lineups: { home: TeamLineup; away: TeamLineup } | null;
  home: ScoreTeam;
  away: ScoreTeam;
  events: WorldCupMatchEvent[];
}) {
  const theme = useTheme();
  // 3-page pager: home roster → pitch → away roster. Opens on the pitch.
  const [page, setPage] = React.useState(1);
  if (!lineups) return <TabEmpty text="Lineups arrive near kickoff." />;

  const pages = [home.name, "Pitch", away.name];
  const pagerBtn = (disabled: boolean) => ({
    border: "none",
    cursor: disabled ? "default" : "pointer",
    bgcolor: "transparent",
    color: disabled ? theme.palette.text.disabled : theme.palette.text.primary,
    fontSize: "1.125rem",
    lineHeight: 1,
    px: 0.5,
    opacity: disabled ? 0.4 : 1,
  });

  return (
    <Box sx={{ pt: 0.5 }}>
      {/* Pager: ‹ Mexico · 1/3 › */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 0.5,
          mb: 0.5,
        }}
      >
        <Typography
          sx={{
            mr: 0.5,
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 600,
            color: theme.palette.text.secondary,
          }}
        >
          {pages[page]}
        </Typography>
        <Box
          component="button"
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          sx={pagerBtn(page === 0)}
        >
          ‹
        </Box>
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 700,
            color: theme.palette.text.secondary,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {page + 1}/3
        </Typography>
        <Box
          component="button"
          onClick={() => setPage((p) => Math.min(2, p + 1))}
          sx={pagerBtn(page === 2)}
        >
          ›
        </Box>
      </Box>
      {page === 0 && <TeamRosterList lineup={lineups.home} team={home} />}
      {page === 1 && (
        <TwoTeamPitch
          lineups={lineups}
          home={home}
          away={away}
          events={events}
        />
      )}
      {page === 2 && <TeamRosterList lineup={lineups.away} team={away} />}
    </Box>
  );
}

const MATCH_DETAIL_TABS = [
  "Pitch",
  "Statistics",
  "Timeline",
  "Lineups",
  "Standings",
] as const;

/** Moneyline (1X2) outcome probabilities feeding the detail-card chart. */
type MoneylineData = {
  tokens: string[];
  outcomes: string[];
  prices: (number | null)[];
  /**
   * Per-venue source id for each outcome (aligned with `tokens`), so the history
   * graph can show the active venue's own line. Field per venue matches what
   * `/compare-timeseries` expects. Absent entries (venue lacks the market) = null.
   */
  venueIds?: MoneylineVenueIds;
};

type MoneylineVenueIds = {
  polymarket: (string | null)[];
  kalshi: (string | null)[];
  sxbet: (string | null)[];
  opinion: (string | null)[];
  predictfun: (string | null)[];
  limitless: (string | null)[];
  gemini: (string | null)[];
};

/** Validate / normalise a stored team colour into a usable CSS hex. */
function hexColor(raw: string | null | undefined, fallback: string): string {
  const v = raw?.trim();
  if (v && /^#?[0-9a-f]{3,8}$/i.test(v)) return v.startsWith("#") ? v : `#${v}`;
  return fallback;
}

/**
 * "Market" mode of the match-details card — the moneyline probability graph.
 * Owns the history hook so it only fetches while this mode is mounted.
 */
function MoneylineMarketPanel({
  moneyline,
  home,
  away,
  provider,
}: {
  moneyline: MoneylineData;
  home: ScoreTeam;
  away: ScoreTeam;
  provider: ProviderId;
}) {
  const { tokens, outcomes, prices, venueIds } = moneyline;
  const homeName = home.name || outcomes[0] || "Home";
  const awayName = away.name || outcomes[outcomes.length - 1] || "Away";
  // Resolve colour collisions (e.g. two green teams) — keep home, move away/draw.
  const [homeHex, drawHex, awayHex] = resolveSeriesColors([
    hexColor(home.color, "#0c6b39"),
    DRAW_COLOR,
    hexColor(away.color, FIFA_GREEN),
  ]);

  // Per-outcome id for the ACTIVE venue — its OWN history only. An outcome the
  // venue didn't cross-match has no id → no line (no Polymarket cross-fill). When
  // there's no venueIds map (default Polymarket) fall back to the raw tokens.
  const ids =
    venueIds?.[provider as keyof NonNullable<MoneylineData["venueIds"]>] ??
    null;
  const lastIdx = outcomes.length - 1;
  const venueIdAt = (i: number): string | null =>
    ids ? (ids[i] ?? null) : (tokens[i] ?? null);
  const homeId = venueIdAt(0);
  const drawId = outcomes.length >= 3 ? venueIdAt(1) : null;
  const awayId = venueIdAt(lastIdx);

  // Fetch every venue's history once (cached); switching venue just re-reads.
  const { historyByToken } = useWorldCupOutcomeHistory({
    polyIds: venueIds?.polymarket,
    // tokens are Kalshi market tickers — feed them as kalshiIds so the timeseries
    // route (which reads kalshiIds) returns history and the chart line draws.
    kalshiIds: venueIds?.kalshi ?? tokens,
    sxbetIds: venueIds?.sxbet,
    opinionIds: venueIds?.opinion,
    predictfunIds: venueIds?.predictfun,
    limitlessIds: venueIds?.limitless,
    geminiIds: venueIds?.gemini,
  });
  const histFor = (id: string | null): OutcomeHistoryPoint[] =>
    id ? (historyByToken.get(id) ?? []) : [];
  const latestPct = (
    pts: OutcomeHistoryPoint[],
    snap: number | null,
  ): number | null => {
    if (pts.length) return pts[pts.length - 1].p * 100;
    return snap != null && Number.isFinite(snap) ? snap * 100 : null;
  };

  const homePts = histFor(homeId);
  const drawPts = histFor(drawId);
  const awayPts = histFor(awayId);

  const series: ChartSeries[] = [
    {
      key: "home",
      label: homeName,
      color: homeHex,
      points: homePts,
      latestPct: latestPct(homePts, prices[0] ?? null),
    },
    ...(drawId
      ? [
          {
            key: "draw",
            label: "Draw",
            color: drawHex,
            points: drawPts,
            latestPct: latestPct(drawPts, prices[1] ?? null),
          },
        ]
      : []),
    {
      key: "away",
      label: awayName,
      color: awayHex,
      points: awayPts,
      latestPct: latestPct(awayPts, prices[outcomes.length - 1] ?? null),
    },
  ];

  return (
    <Box sx={{ pt: 1 }}>
      <Box sx={{ display: "flex" }}>
        <OutcomeProbChart series={series} />
      </Box>
    </Box>
  );
}

function MatchDetailsTabs({
  header,
  score,
  notStarted,
  home,
  away,
  lineups,
  group,
  standingsRows,
  kickoffISO,
  moneyline,
  provider,
}: {
  /** Scoreboard / REG TIME header rendered inside the merged card. */
  header: React.ReactNode;
  score: WorldCupLiveScore | null | undefined;
  notStarted: boolean;
  home: ScoreTeam;
  away: ScoreTeam;
  lineups: WorldCupLiveScore["lineups"];
  group: string | null;
  standingsRows: WorldCupStanding[] | null;
  kickoffISO: string | null;
  moneyline: MoneylineData;
  /** Active venue — the Market graph shows this venue's own price history. */
  provider: ProviderId;
}) {
  const theme = useTheme();
  // Top-level mode: "market" graph vs the live "details" sub-tabs. The graph
  // now draws the active venue's own history (empty state if that venue has none).
  const [mode, setMode] = React.useState<"market" | "details">("market");
  const [tab, setTab] = React.useState(0);
  // Flat red filter-chip style shared by the mode toggle and the sub-tabs.
  const chipSx = (on: boolean) => ({
    flexShrink: 0,
    display: "inline-flex",
    alignItems: "center",
    height: "var(--app-filter-chip-height, 2rem)",
    px: "var(--app-filter-chip-padding-x, 1rem)",
    borderRadius: "var(--app-filter-chip-radius, 999px)",
    border: "none",
    cursor: "pointer",
    whiteSpace: "nowrap",
    fontSize: "var(--app-filter-chip-font-size, 0.8125rem)",
    fontWeight: on ? 600 : 500,
    bgcolor: on ? "#c41e3a" : "transparent",
    color: on
      ? theme.palette.primary.contrastText
      : theme.palette.text.secondary,
    transition: "background-color 0.16s ease, color 0.16s ease",
    "&:hover": {
      bgcolor: on ? "#a8182f" : "transparent",
      color: on
        ? theme.palette.primary.contrastText
        : theme.palette.text.primary,
    },
  });

  const panel = () => {
    switch (tab) {
      case 0: // Pitch
        return (
          <Box sx={{ pt: 1 }}>
            <StadiumPitch
              home={home}
              away={away}
              score={score ?? null}
              kickoffISO={kickoffISO}
              notStarted={notStarted}
            />
          </Box>
        );
      case 1: // Statistics
        return (
          <StatisticsPanel
            score={score ?? null}
            notStarted={notStarted}
            homeColor={home.color ?? HOME_STAT_COLOR}
            awayColor={away.color ?? AWAY_STAT_COLOR}
          />
        );
      case 2: // Timeline
        return <TimelinePanel score={score} home={home} away={away} />;
      case 3: // Lineups
        return (
          <LineupsTabContent
            lineups={lineups}
            home={home}
            away={away}
            events={score?.events ?? []}
          />
        );
      case 4: // Standings
        return standingsRows && standingsRows.length > 0 ? (
          <StandingsMini
            group={group}
            rows={standingsRows}
            highlight={new Set([home.name, away.name])}
          />
        ) : (
          <TabEmpty text="Group standings unavailable for this match." />
        );
      default:
        return null;
    }
  };

  return (
    <Box
      sx={{
        position: "relative",
        isolation: "isolate",
        mb: 2,
        "&::before": {
          content: '""',
          position: "absolute",
          inset: 0,
          zIndex: 0,
          pointerEvents: "none",
          backgroundImage: `radial-gradient(circle, ${alpha(
            theme.palette.text.primary,
            theme.palette.mode === "dark" ? 0.075 : 0.09,
          )} 1px, transparent 1.5px)`,
          backgroundSize: "18px 18px",
          backgroundPosition: "center top",
          maskImage:
            "linear-gradient(180deg, rgba(0,0,0,0.65), rgba(0,0,0,0.34) 52%, transparent 86%)",
          WebkitMaskImage:
            "linear-gradient(180deg, rgba(0,0,0,0.65), rgba(0,0,0,0.34) 52%, transparent 86%)",
        },
        "& > *": {
          position: "relative",
          zIndex: 1,
        },
      }}
    >
      {header}
      <Box sx={{ px: 2, pb: 1.5, pt: 1 }}>
        {/* Top-level toggle: Market history graph vs Match Details. */}
        <Box
          sx={{
            display: "flex",
            gap: 0.5,
            py: 1,
            justifyContent: "center",
          }}
        >
          {(["market", "details"] as const).map((m) => (
            <Box
              component="button"
              key={m}
              onClick={() => setMode(m)}
              sx={{
                ...chipSx(mode === m),
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
              }}
            >
              {m === "market" ? (
                <ShowChartIcon sx={{ fontSize: 16 }} />
              ) : (
                <BarChartIcon sx={{ fontSize: 16 }} />
              )}
              {m === "market" ? "Market" : "Match Details"}
            </Box>
          ))}
        </Box>
        {mode === "market" ? (
          <MoneylineMarketPanel
            moneyline={moneyline}
            home={home}
            away={away}
            provider={provider}
          />
        ) : (
          <>
            <MatchTimeline
              events={score?.events ?? []}
              homeName={home.name}
              awayName={away.name}
              homeFlag={home.logo}
              awayFlag={away.logo}
              currentMinute={
                score?.minute ??
                (score?.phase?.toLowerCase().includes("half") ? 45 : 0)
              }
            />
            {/* Scrollable sub-tab bar */}
            <Box
              sx={{
                display: "flex",
                gap: 0.5,
                overflowX: "auto",
                py: 1,
                scrollbarWidth: "none",
                "&::-webkit-scrollbar": { display: "none" },
              }}
            >
              {MATCH_DETAIL_TABS.map((label, i) => (
                <Box
                  component="button"
                  key={label}
                  onClick={() => setTab(i)}
                  sx={chipSx(tab === i)}
                >
                  {label}
                </Box>
              ))}
            </Box>
            {panel()}
          </>
        )}
      </Box>
    </Box>
  );
}

// Market-group tabs on the detail page (Polymarket-style).
// Player-prop market tabs all share one "-player-props" companion event.
// Mirror Polymarket's player-prop market tabs: Goals, Assists, Shots only.
const PROP_TAB_KEYS = ["goals", "assists", "shots"] as const;
type PropTabKey = (typeof PROP_TAB_KEYS)[number];

const PROP_TAB_META: Array<{
  key: PropTabKey;
  label: string;
  title: string;
}> = [
  { key: "goals", label: "Goals", title: "Player Goals" },
  { key: "assists", label: "Assists", title: "Player Assists" },
  { key: "shots", label: "Shots", title: "Player Shots" },
];

type MarketTabKey =
  | "gameLines"
  | "exactScore"
  | "halftime"
  | "corners"
  | PropTabKey;

// One trade engine per Gamma event (fixture + each companion).
type EngineKey =
  | "fixture"
  | "more"
  | "exactScore"
  | "halftime"
  | "corners"
  | "firstToScore"
  | "playerProps";

const ENGINE_EVENT_SUFFIX: Record<EngineKey, string> = {
  fixture: "",
  more: "-more-markets",
  exactScore: "-exact-score",
  halftime: "-halftime-result",
  corners: "-total-corners",
  firstToScore: "-first-to-score",
  playerProps: "-player-props",
};

function useWorldCupTradeSelection(eventKey: string) {
  const compareSel = useTradeDetailSelection({
    mode: "compare",
    eventKey,
    surface: "page",
  });
  const singleSel = useTradeDetailSelection({
    mode: "single",
    provider: "polymarket",
    eventKey: compareSel.model.error ? eventKey : "",
    surface: "page",
  });
  return compareSel.eventModel
    ? compareSel
    : singleSel.eventModel
      ? singleSel
      : compareSel;
}

export function WorldCupDetailView({ slug }: { slug: string }) {
  const theme = useTheme();
  const oddsFormat = useOddsFormatStore((s) => s.format);
  const searchParams = useSearchParams();

  const { data, isLoading } = useQuery({
    queryKey: ["world-cup-fixtures"],
    queryFn: fetchWorldCupFixtures,
    staleTime: WORLD_CUP_FIXTURES_STALE_MS,
    gcTime: WORLD_CUP_FIXTURES_GC_MS,
  });
  // Full cluster (with heavy companion data) for the focused fixture only.
  const { data: detailData } = useQuery({
    queryKey: ["world-cup-fixture-detail", slug],
    queryFn: () => fetchWorldCupFixtureDetail(slug),
    staleTime: WORLD_CUP_FIXTURES_STALE_MS,
    gcTime: WORLD_CUP_FIXTURES_GC_MS,
    enabled: Boolean(slug),
  });
  // Prefer the full detail cluster; fall back to the slim list row so moneyline /
  // totals / spreads render immediately while the heavy detail data loads.
  const cluster = React.useMemo(
    () =>
      detailData?.cluster ??
      (data?.clusters ?? []).find((c) => c.eventKey === slug) ??
      null,
    [detailData, data, slug],
  );

  // Active market-group tab + which tabs were ever opened (sticky). Each
  // engine costs an 8s quote poll + a heavy metrics fetch, so the expensive
  // companions only activate (eventKey set) once their tab is first visited;
  // `useTradeEventModel` fully disables itself on an empty eventKey.
  const [marketTab, setMarketTab] = React.useState<MarketTabKey>("gameLines");
  const [visitedTabs, setVisitedTabs] = React.useState<Set<MarketTabKey>>(
    () => new Set(["gameLines"]),
  );
  // Companion engines need an actual fixture (outrights have none).
  const companionKey = (engine: EngineKey, visited = true): string =>
    cluster && visited ? `${slug}${ENGINE_EVENT_SUFFIX[engine]}` : "";

  // Fixture event = Moneyline (1×2). Companions = everything else.
  const sel = useWorldCupTradeSelection(slug);
  // Active venue for the market cards — prices + availability follow it.
  const marketVenue = (sel.effectiveProvider ?? "kalshi") as MarketProvider;
  const selMore = useWorldCupTradeSelection(companionKey("more"));
  const selFirstToScore = useWorldCupTradeSelection(
    companionKey("firstToScore"),
  );
  const selExactScore = useWorldCupTradeSelection(
    companionKey("exactScore", visitedTabs.has("exactScore")),
  );
  const selHalftime = useWorldCupTradeSelection(
    companionKey("halftime", visitedTabs.has("halftime")),
  );
  const selCorners = useWorldCupTradeSelection(
    companionKey("corners", visitedTabs.has("corners")),
  );
  // Every player-prop tab reads the one "-player-props" companion model.
  const propsVisited = PROP_TAB_KEYS.some((k) => visitedTabs.has(k));
  const selPlayerProps = useWorldCupTradeSelection(
    companionKey("playerProps", propsVisited),
  );
  // When a specific non-Polymarket venue is fixed, load that venue's OWN complete
  // market per group (single mode) via the per-group event key the compare payload
  // carries (e.g. Kalshi KXWCGAME / KXWCTOTAL / KXWCSCORE / KXWCCORNERS), so every
  // tab shows what the venue actually offers — the Poly-keyed compare overlay drops
  // unmatched legs/markets. Empty key => hook disabled; empty model => fall back to
  // the compare overlay (never worse than before). Each engine then points at its
  // own venue single model so selection + the trade panel trade against the venue.
  const venueMode = useWorldCupVenueStore((s) => s.mode);
  const fixedVenueKey =
    venueMode === "fixed" && marketVenue !== "polymarket"
      ? (sel.eventModel?.providerEventKeys?.[marketVenue] ?? "")
      : "";
  const venueSel = useTradeDetailSelection({
    mode: "single",
    provider: marketVenue,
    eventKey: fixedVenueKey,
    surface: "page",
  });
  const venueModel =
    fixedVenueKey && (venueSel.eventModel?.markets?.length ?? 0) > 0
      ? venueSel.eventModel
      : null;

  const engines: Record<EngineKey, typeof sel> = {
    fixture: venueModel ? venueSel : sel,
    more: selMore,
    exactScore: selExactScore,
    halftime: selHalftime,
    corners: selCorners,
    firstToScore: selFirstToScore,
    playerProps: selPlayerProps,
  };
  const [activeEngine, setActiveEngine] = React.useState<EngineKey>("fixture");
  // Persisted, list↔detail-shared venue choice (until the user changes it).
  const venueProvider = useWorldCupVenueStore((s) => s.provider);
  const setVenueStore = useWorldCupVenueStore((s) => s.setVenue);
  const [providerMode, setProviderMode] = React.useState<"best" | "fixed">(
    () => venueMode,
  );
  // Which outcome row has its Order Book / Holders / Traders dropdown open.
  const [openDepthToken, setOpenDepthToken] = React.useState<string | null>(
    null,
  );
  const eventModel = sel.eventModel;
  const moreModel = selMore.eventModel;

  // Outright future (e.g. World Cup Winner) — no home/away, just N outcomes.
  const outright = React.useMemo<WorldCupOutright | null>(
    () => (data?.outrights ?? []).find((o) => o.slug === slug) ?? null,
    [data, slug],
  );

  const homeName = cluster?.wcHome?.name ?? "";
  const awayName = cluster?.wcAway?.name ?? "";

  // Live score: real feed (opt-in worldcup26.ir poll) first, then the simulated
  // mock. The mock is built from the SINGLE opened fixture so whatever match you
  // open simulates live (in-play if upcoming, finished if past) — unlike the list
  // which only mocks its first-N upcoming.
  const liveScores = useWorldCupScores();
  // mockNow ticks every 2s so the simulated match evolves on the detail page.
  const mockNow = useMockClock(WC_MOCK_LIVE ? 2000 : 0);
  const mockScores = React.useMemo(
    () =>
      WC_MOCK_LIVE ? buildMockScores(cluster ? [cluster] : [], mockNow) : null,
    [cluster, mockNow],
  );
  // Join by kickoff + teams (handles simultaneous kickoffs); real feed first,
  // then the mock fallback.
  const liveScore = cluster
    ? (resolveScore(liveScores, cluster.startTimeISO, homeName, awayName) ??
      (mockScores
        ? resolveScore(mockScores, cluster.startTimeISO, homeName, awayName)
        : undefined))
    : undefined;

  // Finished = the score reports a finished phase (FT/AET/Pens) → market
  // resolved. `!isLive` alone also matches a not-started pre-kickoff frame
  // (statusSoccerId 1) and would render an upcoming match as Full-time.
  const finished = isFinishedScore(liveScore);
  // Not started = no score, or a score that is neither live nor finished
  // (pre-kickoff lineups/weather frame) → show the 0-0 "Kick-off soon" board.
  const notStartedView = !liveScore || (!liveScore.isLive && !finished);
  // A finished match's missing goal count means 0 (the feed omits 0). Coerce so
  // the winner/result calcs below don't treat a 2-0 as "no result".
  const finalH = finished ? (liveScore?.homeGoals ?? 0) : null;
  const finalA = finished ? (liveScore?.awayGoals ?? 0) : null;
  const winnerTag =
    finalH != null && finalA != null
      ? finalH > finalA
        ? "1"
        : finalA > finalH
          ? "2"
          : "X"
      : null;

  // ── Line pickers (null → default = line closest to the usual main line) ──
  const [totalsLine, setTotalsLine] = React.useState<number | null>(null);
  const [spreadLine, setSpreadLine] = React.useState<number | null>(null);
  const [cornersLine, setCornersLine] = React.useState<number | null>(null);
  const [cornersTeamLine, setCornersTeamLine] = React.useState<{
    home: number | null;
    away: number | null;
  }>({ home: null, away: null });
  const [corners1hLine, setCorners1hLine] = React.useState<number | null>(null);
  const [corners2hLine, setCorners2hLine] = React.useState<number | null>(null);
  const [propThreshold, setPropThreshold] = React.useState<
    Record<PropTabKey, number | null>
  >({
    goals: null,
    assists: null,
    shots: null,
  });
  const [totals1hLine, setTotals1hLine] = React.useState<number | null>(null);
  const [totals2hLine, setTotals2hLine] = React.useState<number | null>(null);
  const [teamTotalLine, setTeamTotalLine] = React.useState<{
    home: number | null;
    away: number | null;
  }>({ home: null, away: null });

  const pickLine = (lines: number[], target: number): number | null =>
    lines.length
      ? lines.reduce(
          (best, l) =>
            Math.abs(l - target) < Math.abs(best - target) ? l : best,
          lines[0],
        )
      : null;
  const linesOf = (xs: Array<{ line: number }>) => [
    ...new Set(xs.map((x) => x.line)),
  ];

  // 1st-half goals (TxOdds per-period breakdown) for halftime-market results.
  const h1 = liveScore?.periods?.h1 ?? null;
  // Only claim a half-time result when the period breakdown exists; a missing
  // goal within it means 0, but no h1 data at all stays null (unknown).
  const h1Home = finished && h1 ? (h1.homeGoals ?? 0) : null;
  const h1Away = finished && h1 ? (h1.awayGoals ?? 0) : null;
  const finalCorners =
    finished && liveScore?.homeCorners != null && liveScore?.awayCorners != null
      ? liveScore.homeCorners + liveScore.awayCorners
      : null;

  // Row builders. Each row carries token+conditionId from the cluster snapshot
  // (depth dropdown works before the engine loads) and marketKey/optionKey
  // from the engine's event model (trade-panel binding).
  type FoundRow = ReturnType<typeof findByToken>;
  const rowFrom = (
    found: FoundRow,
    label: string,
    token: string | null,
    conditionId: string | null,
    snapProb: number | null,
    won?: boolean,
    tag?: string,
  ): WcOutcomeRow => ({
    label,
    marketKey: found.marketKey,
    optionKey: found.optionKey,
    cents: found.cents,
    snapProb,
    won,
    tag,
    token,
    conditionId: conditionId ?? found.conditionId,
    providerIds: found.providerIds,
    available: found.available,
  });
  const logoForSide = (side: "home" | "away") =>
    side === "home"
      ? (cluster?.wcHome?.logo ?? null)
      : (cluster?.wcAway?.logo ?? null);

  /** Over/Under pair for one O/U line (goals, 1st-half goals or corners). */
  const ouRows = (
    t: WorldCupTotalLine | undefined,
    model: CanonicalEventModel | null | undefined,
    actual: number | null,
  ): WcOutcomeRow[] =>
    t
      ? [
          rowFrom(
            findByToken(model, t.overToken, marketVenue),
            `Over ${t.line}`,
            t.overToken,
            t.conditionId,
            t.overProb,
            actual != null && actual > t.line,
          ),
          rowFrom(
            findByToken(model, t.underToken, marketVenue),
            `Under ${t.line}`,
            t.underToken,
            t.conditionId,
            t.underProb,
            actual != null && actual < t.line,
          ),
        ]
      : [];

  // Moneyline (1×2): cluster outcomes → fixture-event markets via YES token id.
  const moneylineRows = ((): WcOutcomeRow[] => {
    const tokens = cluster?.outcomeTokenIds ?? [];
    const conds = cluster?.outcomeConditionIds ?? [];
    const snaps = cluster?.outcomePricesJson ?? [];
    let teamSeen = 0; // first team → "1" (home), second → "2" (away)
    return (cluster?.outcomesJson ?? []).map((label, i) => {
      const isDraw = /\b(draw|tie)\b/i.test(label);
      const tag = isDraw ? "X" : teamSeen++ === 0 ? "1" : "2";
      const teamSide = isDraw ? null : tag === "1" ? "home" : "away";
      // Fixed non-Polymarket venue: read the leg from the venue's OWN model
      // (matched by team/draw) so dropped legs still show; otherwise use the
      // Poly-keyed compare model overlay.
      const found = venueModel
        ? findVenueOutcome(
            venueModel,
            {
              side: isDraw ? "draw" : teamSide === "home" ? "home" : "away",
              names: isDraw
                ? []
                : [
                    teamSide === "home"
                      ? cluster?.wcHome?.name
                      : cluster?.wcAway?.name,
                    teamSide === "home"
                      ? cluster?.wcHome?.abbreviation
                      : cluster?.wcAway?.abbreviation,
                  ].filter((n): n is string => !!n),
            },
            marketVenue,
          )
        : findByToken(eventModel, tokens[i], marketVenue);
      return {
        ...rowFrom(
          found,
          isDraw ? "Draw" : label,
          tokens[i] ?? null,
          conds[i] ?? null,
          snaps[i] ?? null,
          winnerTag != null && tag === winnerTag,
        ),
        teamSide,
        ...(teamSide ? { logo: logoForSide(teamSide) } : {}),
      };
    });
  })();

  // Spreads (selected home-handicap line → home/away pair).
  const spreadLines = linesOf(cluster?.spreads ?? []);
  const effSpreadLine = spreadLine ?? pickLine(spreadLines, 0);
  const spreadsRows = ((): WcOutcomeRow[] => {
    const s = (cluster?.spreads ?? []).find((x) => x.line === effSpreadLine);
    if (!s) return [];
    return [
      {
        ...rowFrom(
          findByToken(moreModel, s.homeToken, marketVenue),
          `${homeName || s.homeName} ${fmtLine(s.line)}`,
          s.homeToken,
          s.conditionId,
          s.homeProb,
          finalH != null && finalA != null && finalH + s.line > finalA,
        ),
        teamSide: "home" as const,
        logo: logoForSide("home"),
      },
      {
        ...rowFrom(
          findByToken(moreModel, s.awayToken, marketVenue),
          `${awayName || s.awayName} ${fmtLine(-s.line)}`,
          s.awayToken,
          s.conditionId,
          s.awayProb,
          finalH != null && finalA != null && finalA - s.line > finalH,
        ),
        teamSide: "away" as const,
        logo: logoForSide("away"),
      },
    ];
  })();

  // Totals (selected O/U goals line).
  const totalLines = linesOf(cluster?.totals ?? []);
  const effTotalsLine = totalsLine ?? pickLine(totalLines, 2.5);
  const totalsRows = ouRows(
    (cluster?.totals ?? []).find((t) => t.line === effTotalsLine),
    moreModel,
    finalH != null && finalA != null ? finalH + finalA : null,
  );

  // Both Teams to Score (full game + 1st half).
  const bttsRows = (
    m: WorldCupFixtureCluster["btts"],
    wonYes: boolean | null,
  ): WcOutcomeRow[] =>
    m
      ? [
          rowFrom(
            findByToken(moreModel, m.yesToken, marketVenue),
            "Yes",
            m.yesToken,
            m.conditionId,
            m.yesProb,
            wonYes === true,
          ),
          rowFrom(
            findByToken(moreModel, m.noToken, marketVenue),
            "No",
            m.noToken,
            m.conditionId,
            m.noProb,
            wonYes === false,
          ),
        ]
      : [];
  const bttsWon =
    finalH != null && finalA != null ? finalH > 0 && finalA > 0 : null;
  const btts1hWon =
    h1Home != null && h1Away != null ? h1Home > 0 && h1Away > 0 : null;

  // First team to score (home / no goal / away).
  const firstScorer = ((): "home" | "away" | "none" | null => {
    if (!finished) return null;
    const goal = (liveScore?.events ?? []).find(
      (e) => e.type === "goal" || e.type === "penalty",
    );
    return goal ? goal.team : "none";
  })();
  const firstToScoreRows = (cluster?.firstToScore ?? []).map((leg) => {
    const teamSide =
      leg.label === homeName
        ? ("home" as const)
        : leg.label === awayName
          ? ("away" as const)
          : null;
    return {
      ...rowFrom(
        findByToken(selFirstToScore.eventModel, leg.token, marketVenue),
        leg.label,
        leg.token,
        leg.conditionId,
        leg.prob,
        firstScorer != null &&
          (leg.label === homeName
            ? firstScorer === "home"
            : leg.label === awayName
              ? firstScorer === "away"
              : firstScorer === "none"),
      ),
      teamSide,
      ...(teamSide ? { logo: logoForSide(teamSide) } : {}),
    };
  });

  // Team totals (full game): one O/U card per team on its selected line.
  const teamTotalRows = (team: "home" | "away"): WcOutcomeRow[] => {
    const lines = (cluster?.teamTotals ?? []).filter((t) => t.team === team);
    const eff = teamTotalLine[team] ?? pickLine(linesOf(lines), 1.5);
    const t = lines.find((x) => x.line === eff);
    if (!t) return [];
    return ouRows(t, moreModel, team === "home" ? finalH : finalA).map((r) => ({
      ...r,
      teamSide: team,
      logo: logoForSide(team),
    }));
  };
  const teamTotalPicker = (team: "home" | "away") => {
    const lines = linesOf(
      (cluster?.teamTotals ?? []).filter((t) => t.team === team),
    );
    const eff = teamTotalLine[team] ?? pickLine(lines, 1.5);
    return eff != null
      ? {
          lines,
          value: eff,
          onChange: (l: number) =>
            setTeamTotalLine((s) => ({ ...s, [team]: l })),
        }
      : undefined;
  };

  // Halftime tab rows.
  const halftimeWinner =
    h1Home != null && h1Away != null
      ? h1Home > h1Away
        ? "1"
        : h1Away > h1Home
          ? "2"
          : "X"
      : null;
  const halftimeRows = (cluster?.halftime ?? []).map((leg) => {
    const teamSide: WcOutcomeRow["teamSide"] =
      leg.tag === "1" ? "home" : leg.tag === "2" ? "away" : null;
    return {
      ...rowFrom(
        findByToken(selHalftime.eventModel, leg.token, marketVenue),
        leg.label,
        leg.token,
        leg.conditionId,
        leg.prob,
        halftimeWinner != null && leg.tag === halftimeWinner,
        // No 1/X/2 chip on Halftime Result (flag + label are enough).
        undefined,
      ),
      teamSide,
      ...(teamSide ? { logo: logoForSide(teamSide) } : {}),
    };
  });
  const totals1hLines = linesOf(cluster?.totals1h ?? []);
  const effTotals1hLine = totals1hLine ?? pickLine(totals1hLines, 1.5);
  const totals1hRows = ouRows(
    (cluster?.totals1h ?? []).find((t) => t.line === effTotals1hLine),
    moreModel,
    h1Home != null && h1Away != null ? h1Home + h1Away : null,
  );
  // 1st-half team totals: small line sets — show all lines (no picker).
  const teamTotal1hRows = (team: "home" | "away"): WcOutcomeRow[] =>
    (cluster?.teamTotals1h ?? [])
      .filter((t) => t.team === team)
      .flatMap((t) =>
        ouRows(t, moreModel, team === "home" ? h1Home : h1Away).map((r) => ({
          ...r,
          label: `${t.teamName} ${r.label}`,
          teamSide: team,
          logo: logoForSide(team),
        })),
      );
  // 2nd-half goal markets (same "-more-markets" model as the 1st-half ones).
  const totals2hLines = linesOf(cluster?.totals2h ?? []);
  const effTotals2hLine = totals2hLine ?? pickLine(totals2hLines, 1.5);
  const totals2hRows = ouRows(
    (cluster?.totals2h ?? []).find((t) => t.line === effTotals2hLine),
    moreModel,
    null,
  );
  const teamTotal2hRows = (team: "home" | "away"): WcOutcomeRow[] =>
    (cluster?.teamTotals2h ?? [])
      .filter((t) => t.team === team)
      .flatMap((t) =>
        ouRows(t, moreModel, null).map((r) => ({
          ...r,
          label: `${t.teamName} ${r.label}`,
          teamSide: team,
          logo: logoForSide(team),
        })),
      );

  // Exact score + corners (their own companion engines).
  const exactScoreRows = (cluster?.exactScores ?? []).map((e) => {
    const matched =
      finalH != null &&
      finalA != null &&
      e.homeGoals === finalH &&
      e.awayGoals === finalA;
    const otherWon =
      e.isOther &&
      finalH != null &&
      finalA != null &&
      !(cluster?.exactScores ?? []).some(
        (x) => x.homeGoals === finalH && x.awayGoals === finalA,
      );
    return rowFrom(
      findByToken(selExactScore.eventModel, e.token, marketVenue),
      e.isOther ? e.label : `${homeName} ${e.label} ${awayName}`,
      e.token,
      e.conditionId,
      e.prob,
      matched || otherWon,
    );
  });
  const cornerLines = linesOf(cluster?.corners ?? []);
  const effCornersLine = cornersLine ?? pickLine(cornerLines, 9.5);
  const cornersRows = ouRows(
    (cluster?.corners ?? []).find((t) => t.line === effCornersLine),
    selCorners.eventModel,
    finalCorners,
  );
  // Per-team corners O/U (same companion model as Total Corners).
  const cornersTeamRows = (team: "home" | "away"): WcOutcomeRow[] => {
    const lines = (cluster?.cornersTeam ?? []).filter((t) => t.team === team);
    const eff = cornersTeamLine[team] ?? pickLine(linesOf(lines), 5.5);
    const t = lines.find((x) => x.line === eff);
    if (!t) return [];
    return ouRows(t, selCorners.eventModel, null).map((r) => ({
      ...r,
      teamSide: team,
      logo: logoForSide(team),
    }));
  };
  const cornersTeamPicker = (team: "home" | "away") => {
    const lines = linesOf(
      (cluster?.cornersTeam ?? []).filter((t) => t.team === team),
    );
    const eff = cornersTeamLine[team] ?? pickLine(lines, 5.5);
    return eff != null
      ? {
          lines,
          value: eff,
          onChange: (l: number) =>
            setCornersTeamLine((s) => ({ ...s, [team]: l })),
        }
      : undefined;
  };
  const corners1hLines = linesOf(cluster?.corners1h ?? []);
  const effCorners1hLine = corners1hLine ?? pickLine(corners1hLines, 4.5);
  const corners1hRows = ouRows(
    (cluster?.corners1h ?? []).find((t) => t.line === effCorners1hLine),
    selCorners.eventModel,
    null,
  );
  const corners2hLines = linesOf(cluster?.corners2h ?? []);
  const effCorners2hLine = corners2hLine ?? pickLine(corners2hLines, 4.5);
  const corners2hRows = ouRows(
    (cluster?.corners2h ?? []).find((t) => t.line === effCorners2hLine),
    selCorners.eventModel,
    null,
  );
  const cornersLegRows = (legs: WorldCupMarketLeg[]): WcOutcomeRow[] =>
    legs.map((leg) =>
      rowFrom(
        findByToken(selCorners.eventModel, leg.token, marketVenue),
        leg.label,
        leg.token,
        leg.conditionId,
        leg.prob,
      ),
    );
  const cornersOddEvenRows = cornersLegRows(cluster?.cornersOddEven ?? []);
  const firstCornerRows = (cluster?.cornersFirst ?? []).map((leg) =>
    rowFrom(
      findByToken(selCorners.eventModel, leg.token, marketVenue),
      leg.label,
      leg.token,
      leg.conditionId,
      leg.prob,
      false,
    ),
  );

  // Player props (one "-player-props" model). For the selected threshold ("N+"),
  // list each player's Yes market.
  const propLegs = (key: PropTabKey): PlayerPropLeg[] =>
    cluster?.playerProps?.[key] ?? [];
  const propRows = (key: PropTabKey): WcOutcomeRow[] => {
    const legs = propLegs(key);
    const lines = linesOf(legs.map((l) => ({ line: l.threshold })));
    const thr = propThreshold[key] ?? pickLine(lines, 1);
    return legs
      .filter((l) => l.threshold === thr)
      .map((l) => {
        const row = rowFrom(
          findByToken(selPlayerProps.eventModel, l.token, marketVenue),
          l.player,
          l.token,
          l.conditionId,
          l.prob,
        );
        // Flag only when the player's team is known (else keep avatar hidden).
        return l.teamLogo ? { ...row, logo: l.teamLogo } : row;
      });
  };
  const propPicker = (key: PropTabKey) => {
    const lines = linesOf(propLegs(key).map((l) => ({ line: l.threshold })));
    const eff = propThreshold[key] ?? pickLine(lines, 1);
    return eff != null && lines.length > 1
      ? {
          lines,
          value: eff,
          onChange: (l: number) =>
            setPropThreshold((s) => ({ ...s, [key]: l })),
        }
      : undefined;
  };
  // Outright outcomes: each team's option chip + tradeable YES market.
  const outrightRows = React.useMemo<MarketRow[]>(() => {
    if (!outright) return [];
    return outright.options.map((opt) => ({
      label: opt.name,
      logo: opt.image ?? null,
      ...findMarketByName(eventModel, opt.name, marketVenue),
      snapProb: opt.cents != null ? opt.cents / 100 : null,
    }));
  }, [outright, eventModel, marketVenue]);

  const active = engines[activeEngine];
  const activeEventKey = `${slug}${ENGINE_EVENT_SUFFIX[activeEngine]}`;
  const quoteSubscriptions = React.useMemo<WorldCupQuoteSubscription[]>(() => {
    const option = active.selectedOption;
    if (!option) return [];

    return Object.entries(option.providerIds).flatMap(([provider, ids]) => {
      if (!isWorldCupLiveQuoteProvider(provider)) return [];
      const market =
        ids?.tokenId ?? ids?.ticker ?? ids?.marketId ?? ids?.instrumentKey;
      if (!market) return [];
      return [
        {
          key: `${activeEventKey}:${option.optionKey}`,
          provider,
          market: String(market),
        },
      ];
    });
  }, [active.selectedOption, activeEventKey]);

  const liveQuotes = useWorldCupCrossVenueQuotes(quoteSubscriptions);
  const selectedQuoteKey = active.selectedOption
    ? `${activeEventKey}:${active.selectedOption.optionKey}`
    : "";
  const selectedLiveQuotes = React.useMemo<WorldCupProviderQuote[]>(
    () => Array.from(liveQuotes.get(selectedQuoteKey)?.values() ?? []),
    [liveQuotes, selectedQuoteKey],
  );
  const selectedRestQuotes = React.useMemo<WorldCupProviderQuote[]>(
    () =>
      worldCupOptionRestQuotes({
        key: selectedQuoteKey,
        option: active.selectedOption,
      }),
    [active.selectedOption, selectedQuoteKey],
  );
  const selectedBestQuotes = React.useMemo<WorldCupProviderQuote[]>(
    () => mergeWorldCupProviderQuotes(selectedRestQuotes, selectedLiveQuotes),
    [selectedRestQuotes, selectedLiveQuotes],
  );
  const liveBestProvider = React.useMemo(
    () => bestWorldCupProvider(selectedBestQuotes),
    [selectedBestQuotes],
  );
  const effectiveProvider = active.effectiveProvider;
  const setSelectedProvider = active.setSelectedProvider;

  React.useEffect(() => {
    if (providerMode !== "best" || !liveBestProvider) return;
    if (effectiveProvider !== liveBestProvider) {
      setSelectedProvider(liveBestProvider);
    }
  }, [providerMode, liveBestProvider, effectiveProvider, setSelectedProvider]);

  // Apply the persisted fixed venue once this match's providers are known
  // (falls back to best/poly when the stored venue isn't offered here).
  const selVisible = sel.visibleProviders;
  const selProvider = sel.effectiveProvider;
  const selSetProvider = sel.handleProviderChange;
  // Event-level venue set: every venue with this match, not just those that price
  // the currently-selected outcome. `sel.visibleProviders` is option-scoped, so a
  // venue the compare matcher dropped on the selected leg (e.g. Kalshi on "USA win")
  // would vanish from the picker. Union in every venue that has an event key so the
  // user can always select it — its own complete market then renders.
  const wcMatchVenues = React.useMemo<MarketProvider[]>(() => {
    const set = new Set<MarketProvider>(["polymarket"]);
    for (const p of selVisible) set.add(p as MarketProvider);
    for (const p of Object.keys(sel.eventModel?.providerEventKeys ?? {})) {
      set.add(p as MarketProvider);
    }
    return [...set];
  }, [selVisible, sel.eventModel]);
  React.useEffect(() => {
    if (venueMode !== "fixed" || !venueProvider) return;
    if (
      (wcMatchVenues as string[]).includes(venueProvider) &&
      selProvider !== venueProvider
    ) {
      selSetProvider(venueProvider as ProviderId);
    }
  }, [venueMode, venueProvider, wcMatchVenues, selProvider, selSetProvider]);

  // Trade-panel header context: match the currently-bound outcome back to its
  // meaningful row (label + team) so the panel shows "Qatar" / "Switzerland -1.5"
  // instead of the underlying binary market's "Yes"/"No".
  const withMarket = (rs: WcOutcomeRow[], market: string) =>
    rs.map((r) => ({ r, market }));
  const headerEntry =
    [
      ...withMarket(moneylineRows, "Moneyline"),
      ...withMarket(spreadsRows, "Spread"),
      ...withMarket(totalsRows, "Total"),
      ...withMarket(
        bttsRows(cluster?.btts ?? null, bttsWon),
        "Both Teams to Score",
      ),
      ...withMarket(
        bttsRows(cluster?.btts1h ?? null, btts1hWon),
        "BTTS · 1st Half",
      ),
      ...withMarket(firstToScoreRows, "First to Score"),
      ...withMarket(teamTotalRows("home"), "Team Total"),
      ...withMarket(teamTotalRows("away"), "Team Total"),
      ...withMarket(halftimeRows, "Halftime Result"),
      ...withMarket(totals1hRows, "Total · 1st Half"),
      ...withMarket(teamTotal1hRows("home"), "Team Total · 1st Half"),
      ...withMarket(teamTotal1hRows("away"), "Team Total · 1st Half"),
      ...withMarket(bttsRows(cluster?.btts2h ?? null, null), "BTTS · 2nd Half"),
      ...withMarket(totals2hRows, "Total · 2nd Half"),
      ...withMarket(teamTotal2hRows("home"), "Team Total · 2nd Half"),
      ...withMarket(teamTotal2hRows("away"), "Team Total · 2nd Half"),
      ...withMarket(exactScoreRows, "Exact Score"),
      ...withMarket(cornersRows, "Corners"),
      ...withMarket(cornersTeamRows("home"), "Team Corners"),
      ...withMarket(cornersTeamRows("away"), "Team Corners"),
      ...withMarket(corners1hRows, "Corners · 1st Half"),
      ...withMarket(corners2hRows, "Corners · 2nd Half"),
      ...withMarket(cornersOddEvenRows, "Corners Odd/Even"),
      ...withMarket(firstCornerRows, "First Corner"),
      ...PROP_TAB_META.flatMap((p) => withMarket(propRows(p.key), p.title)),
    ].find(
      ({ r }) =>
        r.optionKey != null && r.optionKey === active.selectedOption?.optionKey,
    ) ?? null;
  const headerRow: WcOutcomeRow | null = headerEntry?.r ?? null;
  const headerTeam =
    headerRow?.teamSide === "home"
      ? cluster?.wcHome
      : headerRow?.teamSide === "away"
        ? cluster?.wcAway
        : null;
  const headerOther =
    headerRow?.teamSide === "home"
      ? cluster?.wcAway
      : headerRow?.teamSide === "away"
        ? cluster?.wcHome
        : null;
  const headerMatchup =
    homeName && awayName
      ? headerTeam && headerOther
        ? `${headerTeam.name} vs ${headerOther.name}`
        : `${homeName} vs ${awayName}`
      : undefined;
  // Draw outcomes (moneyline Draw / "Draw at Halftime") show a neutral "=" avatar,
  // not a team flag.
  const headerIsDraw = headerRow != null && /\bdraw\b/i.test(headerRow.label);
  const selectedMarket = active.selectedMarket;
  const selectedOption = active.selectedOption;

  // Market-group tabs — hidden until their companion data exists.
  const marketTabs = React.useMemo<MarketTab<MarketTabKey>[]>(() => {
    const tabs: MarketTab<MarketTabKey>[] = [
      { key: "gameLines", label: "Game Lines" },
    ];
    if (cluster?.exactScores.length)
      tabs.push({ key: "exactScore", label: "Exact Score" });
    if (
      cluster?.halftime.length ||
      cluster?.totals1h.length ||
      cluster?.teamTotals1h.length ||
      cluster?.btts1h
    )
      tabs.push({ key: "halftime", label: "Halves" });
    if (cluster?.corners.length)
      tabs.push({ key: "corners", label: "Corners" });
    for (const p of PROP_TAB_META) {
      if (cluster?.playerProps?.[p.key]?.length)
        tabs.push({ key: p.key, label: p.label });
    }
    // Tabs are gated by which groups exist (Polymarket cluster). Per-venue gating is
    // handled at the row level (markets a venue lacks render no rows); the previous
    // hardcoded TAB_VENUE_LIMITS wrongly hid groups venues actually offer.
    return tabs;
  }, [cluster]);

  // If the active tab was just hidden (venue switch), snap back to Game Lines.
  React.useEffect(() => {
    if (!marketTabs.some((t) => t.key === marketTab)) setMarketTab("gameLines");
  }, [marketTabs, marketTab]);

  const openMarketTab = (key: MarketTabKey) => {
    setMarketTab(key);
    setOpenDepthToken(null);
    setVisitedTabs((s) => (s.has(key) ? s : new Set(s).add(key)));
  };

  // Group points table for the two teams in this fixture (Lineup & Standings).
  // The API standings skeleton is all zeros — compute live from finished match
  // results, exactly like the main list view (WorldCupView pointsTable).
  const standingsRows = React.useMemo<WorldCupStanding[] | null>(() => {
    const g = cluster?.group;
    if (!g || !data?.standings) return null;
    const results = (data.clusters ?? [])
      .map((c): GroupResult | null => {
        const s =
          resolveScore(
            liveScores,
            c.startTimeISO,
            c.wcHome?.name ?? "",
            c.wcAway?.name ?? "",
          ) ??
          (mockScores
            ? resolveScore(
                mockScores,
                c.startTimeISO,
                c.wcHome?.name ?? "",
                c.wcAway?.name ?? "",
              )
            : undefined);
        if (!c.group || !isFinishedScore(s)) return null;
        return {
          group: c.group,
          home: c.wcHome?.name ?? "",
          away: c.wcAway?.name ?? "",
          homeGoals: s?.homeGoals ?? 0,
          awayGoals: s?.awayGoals ?? 0,
        };
      })
      .filter((r): r is GroupResult => r != null);
    return computeStandings(data.standings, results)[g] ?? null;
  }, [cluster, data, liveScores, mockScores]);

  const selectOutcome = (
    engine: EngineKey,
    marketKey: string | null,
    optionKey: string | null,
    side: TradeSelectionSide = "YES",
  ) => {
    if (!marketKey || !optionKey) return;
    setActiveEngine(engine);
    // Don't force "best" here — it would override a venue the user explicitly
    // picked from the dropdown (snapping the panel back to Polymarket on click).
    engines[engine].handleSelectOutcome(marketKey, optionKey, side);
  };

  const rowTradeSide = (
    engine: EngineKey,
    row: WcOutcomeRow,
  ): TradeSelectionSide => {
    const provider = (engines[engine].effectiveProvider ??
      marketVenue ??
      "polymarket") as MarketProvider;
    return (
      row.providerIds[provider]?.side ??
      row.providerIds.polymarket?.side ??
      "YES"
    );
  };

  /** Row click = bind the trade panel + toggle the inline depth dropdown. */
  const onMarketRowClick = (engine: EngineKey) => (row: WcOutcomeRow) => {
    selectOutcome(
      engine,
      row.marketKey,
      row.optionKey,
      rowTradeSide(engine, row),
    );
    setOpenDepthToken((prev) => (prev === row.token ? null : row.token));
  };

  /** Price-cell click = bind the trade panel only (no order book dropdown). */
  const onMarketPriceClick = (engine: EngineKey) => (row: WcOutcomeRow) => {
    selectOutcome(
      engine,
      row.marketKey,
      row.optionKey,
      rowTradeSide(engine, row),
    );
  };

  // Outcome to preselect from a `?sel=<YES token>` deep link (a price button on
  // the featured-match card). Matched across the fixture-engine markets shown on
  // that card (moneyline / spread / total) — all in the Game Lines tab.
  const selToken = searchParams.get("sel");
  const presetRow = React.useMemo<WcOutcomeRow | null>(() => {
    if (!selToken) return null;
    return (
      [...moneylineRows, ...spreadsRows, ...totalsRows].find(
        (r) => r.token === selToken && r.marketKey && r.optionKey,
      ) ?? null
    );
  }, [selToken, moneylineRows, spreadsRows, totalsRows]);

  // Default-select an outcome once the model loads so the trade panel header +
  // prices show on entry: the deep-linked one if present, else home moneyline.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once per model load; selectOutcome is stable and adding active.selectedOption would re-fire on every pick.
  React.useEffect(() => {
    if (active.selectedOption) return;
    if (presetRow?.marketKey && presetRow.optionKey) {
      selectOutcome("fixture", presetRow.marketKey, presetRow.optionKey);
      return;
    }
    const tradeable = moneylineRows.filter((r) => r.marketKey && r.optionKey);
    const row = tradeable.find((r) => r.teamSide === "home") ?? tradeable[0];
    if (row) selectOutcome("fixture", row.marketKey, row.optionKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active.selectedOption, moneylineRows, presetRow]);

  if (isLoading && !cluster && !outright) {
    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "70vh",
        }}
      >
        <SolfaLoader size={96} />
      </Box>
    );
  }

  if (!cluster && !outright) {
    return (
      <Box
        sx={{
          maxWidth: 900,
          mx: "auto",
          px: { xs: 1, md: 2 },
          py: 6,
          textAlign: "center",
        }}
      >
        <Typography
          sx={{
            fontSize: "var(--app-section-title-font-size)",
            fontWeight: 700,
            color: theme.palette.text.primary,
          }}
        >
          FIFA market unavailable.
        </Typography>
        <Typography sx={{ mt: 1, color: theme.palette.text.secondary }}>
          This match could not be found in the World Cup fixture list.
        </Typography>
      </Box>
    );
  }

  const surface =
    theme.palette.mode === "dark"
      ? "rgba(255,255,255,0.03)"
      : "rgba(0,0,0,0.02)";

  // Outrights only — fixture markets render through MarketCard tabs below.
  const renderSection = (
    sectionTitle: string,
    sectionRows: MarketRow[],
    engine: "fixture" | "more",
  ) => {
    if (sectionRows.length === 0) return null;
    return (
      <Box
        sx={{
          borderRadius: "0.75rem",
          overflow: "hidden",
          bgcolor: surface,
        }}
      >
        <Box
          sx={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 2,
            py: 1.5,
            color: theme.palette.text.primary,
            textAlign: "left",
          }}
        >
          <Typography
            sx={{
              fontWeight: 650,
              fontSize: "var(--app-market-title-font-size)",
            }}
          >
            {sectionTitle}
          </Typography>
        </Box>
        {sectionRows.map((r, i) => {
          const selected =
            activeEngine === engine &&
            !!r.marketKey &&
            r.marketKey === active.selectedMarket?.marketKey &&
            r.optionKey === active.selectedOption?.optionKey;
          const displayCents =
            r.cents != null && Number.isFinite(r.cents)
              ? r.cents
              : r.snapProb != null && Number.isFinite(r.snapProb)
                ? r.snapProb * 100
                : null;
          const display =
            displayCents != null
              ? convertOdds(displayCents / 100, oddsFormat)
              : "—";
          const clickable = !finished && !!r.marketKey;
          const mutedFinishedRow = finished && !r.won;
          const winnerBg =
            theme.palette.mode === "dark"
              ? alpha(HOME_STAT_COLOR, 0.16)
              : alpha(HOME_STAT_COLOR, 0.12);
          const selectedBg = alpha(
            theme.palette.primary.main,
            theme.palette.mode === "dark" ? 0.18 : 0.1,
          );
          const inactivePriceBg =
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.06)"
              : "rgba(0,0,0,0.055)";
          const priceFilled = selected || r.won;
          return (
            <Box
              key={`${engine}:${r.marketKey ?? i}`}
              onClick={
                clickable
                  ? () => selectOutcome(engine, r.marketKey, r.optionKey)
                  : undefined
              }
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                px: 2,
                py: 1.75,
                cursor: clickable ? "pointer" : "default",
                opacity: mutedFinishedRow
                  ? theme.palette.mode === "dark"
                    ? 0.74
                    : 0.86
                  : 1,
                bgcolor: r.won ? winnerBg : selected ? selectedBg : surface,
                "&:hover": clickable
                  ? {
                      bgcolor:
                        theme.palette.mode === "dark"
                          ? "rgba(255,255,255,0.05)"
                          : "rgba(0,0,0,0.04)",
                    }
                  : undefined,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                {r.tag && (
                  <Box
                    sx={{
                      width: "1.5rem",
                      height: "1.5rem",
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: "0.375rem",
                      fontSize: "var(--app-table-body-font-size)",
                      fontWeight: 650,
                      color: theme.palette.text.secondary,
                      bgcolor:
                        theme.palette.mode === "dark"
                          ? "rgba(255,255,255,0.07)"
                          : "rgba(0,0,0,0.06)",
                    }}
                  >
                    {r.tag}
                  </Box>
                )}
                {r.logo !== undefined && (
                  <TeamAvatar
                    teamName={r.label}
                    logoUrl={r.logo}
                    color={null}
                    size={24}
                  />
                )}
                <Typography
                  sx={{
                    fontWeight: 600,
                    fontSize: "var(--app-market-title-font-size)",
                  }}
                >
                  {r.label}
                </Typography>
              </Box>
              <Box
                sx={{
                  minWidth: "5rem",
                  textAlign: "center",
                  px: 1.5,
                  py: 1,
                  borderRadius: "0.5rem",
                  fontWeight: 650,
                  fontVariantNumeric: "tabular-nums",
                  transition: "background-color 0.15s ease, color 0.15s ease",
                  color: priceFilled ? "#fff" : theme.palette.primary.main,
                  bgcolor: selected
                    ? theme.palette.primary.main
                    : r.won
                      ? HOME_STAT_COLOR
                      : inactivePriceBg,
                }}
              >
                {display}
              </Box>
            </Box>
          );
        })}
      </Box>
    );
  };

  return (
    <Box sx={{ maxWidth: 1150, mx: "auto", px: { xs: 1, md: 2 }, py: 2 }}>
      {/* Header bar */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2 }}>
        <Box
          component="button"
          onClick={() => window.history.back()}
          sx={{
            width: 40,
            height: 40,
            borderRadius: "0.5rem",
            border: "none",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: surface,
            color: theme.palette.text.primary,
          }}
        >
          <ArrowBackIcon fontSize="small" />
        </Box>
        <Box
          sx={{
            px: 1.5,
            py: 0.75,
            borderRadius: "0.5rem",
            fontWeight: 650,
            fontSize: "var(--app-table-body-font-size)",
            bgcolor: surface,
          }}
        >
          {outright
            ? outright.title
            : `${abbr(cluster?.wcHome, homeName)} vs ${abbr(cluster?.wcAway, awayName)}`}
        </Box>
      </Box>

      {/* Two-column: left match + markets, right order panel */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            lg: "minmax(0,1fr) var(--trade-detail-right-rail-width)",
          },
          gap: "var(--trade-detail-panel-gap)",
          alignItems: "start",
        }}
      >
        {/* LEFT */}
        <Box sx={{ minWidth: 0 }}>
          {outright ? (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {renderSection("Outcomes", outrightRows, "fixture")}
            </Box>
          ) : (
            /* One merged card: scoreboard / REG TIME header on top, expandable
               match details (Statistics / Timeline / Lineups / Standings) below. */
            <MatchDetailsTabs
              header={
                <LiveScoreboardPanel
                  embedded
                  score={liveScore ?? null}
                  notStarted={notStartedView}
                  home={{
                    name: homeName,
                    logo: cluster?.wcHome?.logo ?? null,
                    color: cluster?.wcHome?.color ?? null,
                  }}
                  away={{
                    name: awayName,
                    logo: cluster?.wcAway?.logo ?? null,
                    color: cluster?.wcAway?.color ?? null,
                  }}
                  volStr={formatVol(cluster?.agg_vol24h)}
                  kickoffISO={cluster?.startTimeISO ?? null}
                  provider={
                    (sel.effectiveProvider ?? "polymarket") as ProviderId
                  }
                  venues={wcMatchVenues as ProviderId[]}
                  onSelectVenue={(id) => {
                    setProviderMode("fixed");
                    sel.handleProviderChange(id);
                    setVenueStore("fixed", id as MarketProvider);
                  }}
                />
              }
              score={liveScore}
              notStarted={notStartedView}
              home={{
                name: homeName,
                logo: cluster?.wcHome?.logo ?? null,
                color: cluster?.wcHome?.color ?? null,
              }}
              away={{
                name: awayName,
                logo: cluster?.wcAway?.logo ?? null,
                color: cluster?.wcAway?.color ?? null,
              }}
              lineups={liveScore?.lineups ?? null}
              group={cluster?.group ?? null}
              standingsRows={standingsRows}
              kickoffISO={cluster?.startTimeISO ?? null}
              moneyline={{
                tokens: cluster?.outcomeTokenIds ?? [],
                outcomes: cluster?.outcomesJson ?? [],
                prices: cluster?.outcomePricesJson ?? [],
                venueIds: moneylineVenueIds(
                  eventModel,
                  cluster?.outcomeTokenIds ?? [],
                ),
              }}
              provider={(sel.effectiveProvider ?? "polymarket") as ProviderId}
            />
          )}

          {/* Market sections (fixtures only) — Polymarket-style group tabs.
              Each outcome row click binds the trade panel AND toggles an
              inline Order Book / Top Holders / Top Traders dropdown. */}
          {!outright &&
            (() => {
              const selectedKeyFor = (engine: EngineKey) =>
                activeEngine === engine &&
                engines[engine].selectedMarket &&
                engines[engine].selectedOption
                  ? `${engines[engine].selectedMarket?.marketKey}:${engines[engine].selectedOption?.optionKey}`
                  : null;
              // WC is single-venue (Polymarket): every market shows its Gamma
              // snapshot price and stays visible even without a live CLOB quote.
              const card = (
                title: string,
                rows: WcOutcomeRow[],
                engine: EngineKey,
                linePicker?: {
                  lines: number[];
                  value: number;
                  onChange: (line: number) => void;
                },
                // SolFA is single-venue (Kalshi) and always has a snapshot price,
                // so keep every outcome row visible (never drop on a missing live
                // quote). The price cell falls back to the cluster snapshot.
                keepUnpriced = true,
              ) => (
                <MarketCard
                  title={title}
                  rows={rows}
                  linePicker={linePicker}
                  finished={finished}
                  selectedKey={selectedKeyFor(engine)}
                  openDepthToken={openDepthToken}
                  selectedProvider={
                    (engines[engine].effectiveProvider ??
                      "polymarket") as MarketProvider
                  }
                  onRowClick={onMarketRowClick(engine)}
                  onPriceClick={onMarketPriceClick(engine)}
                  homeColor={cluster?.wcHome?.color ?? null}
                  awayColor={cluster?.wcAway?.color ?? null}
                  keepUnpriced={keepUnpriced}
                />
              );
              return (
                <Box>
                  <WorldCupMatchPositions cluster={cluster} />
                  <MarketTabBar
                    tabs={marketTabs}
                    value={marketTab}
                    onChange={openMarketTab}
                    rightSlot={<OddsFormatDropdown />}
                  />
                  <Box
                    sx={{ display: "flex", flexDirection: "column", gap: 2 }}
                  >
                    {marketTab === "gameLines" && (
                      <>
                        {card("Moneyline (1×2)", moneylineRows, "fixture")}
                        {card(
                          "Spreads",
                          spreadsRows,
                          "more",
                          effSpreadLine != null
                            ? {
                                lines: spreadLines,
                                value: effSpreadLine,
                                onChange: setSpreadLine,
                              }
                            : undefined,
                        )}
                        {card(
                          "Totals",
                          totalsRows,
                          "more",
                          effTotalsLine != null
                            ? {
                                lines: totalLines,
                                value: effTotalsLine,
                                onChange: setTotalsLine,
                              }
                            : undefined,
                        )}
                        {card(
                          "Both Teams to Score?",
                          bttsRows(cluster?.btts ?? null, bttsWon),
                          "more",
                        )}
                        {card(
                          "First to Score",
                          firstToScoreRows,
                          "firstToScore",
                        )}
                        {card(
                          `${homeName} Total Goals`,
                          teamTotalRows("home"),
                          "more",
                          teamTotalPicker("home"),
                        )}
                        {card(
                          `${awayName} Total Goals`,
                          teamTotalRows("away"),
                          "more",
                          teamTotalPicker("away"),
                        )}
                      </>
                    )}
                    {marketTab === "exactScore" &&
                      card(
                        "Exact Score",
                        exactScoreRows,
                        "exactScore",
                        undefined,
                        true,
                      )}
                    {marketTab === "halftime" && (
                      <>
                        {card(
                          "Halftime Result",
                          halftimeRows,
                          "halftime",
                          undefined,
                          true,
                        )}
                        {card(
                          "1st Half Totals",
                          totals1hRows,
                          "more",
                          effTotals1hLine != null
                            ? {
                                lines: totals1hLines,
                                value: effTotals1hLine,
                                onChange: setTotals1hLine,
                              }
                            : undefined,
                        )}
                        {card(
                          `${homeName} 1st Half Goals`,
                          teamTotal1hRows("home"),
                          "more",
                        )}
                        {card(
                          `${awayName} 1st Half Goals`,
                          teamTotal1hRows("away"),
                          "more",
                        )}
                        {card(
                          "Both Teams to Score in 1st Half?",
                          bttsRows(cluster?.btts1h ?? null, btts1hWon),
                          "more",
                        )}
                        {card(
                          "2nd Half Totals",
                          totals2hRows,
                          "more",
                          effTotals2hLine != null
                            ? {
                                lines: totals2hLines,
                                value: effTotals2hLine,
                                onChange: setTotals2hLine,
                              }
                            : undefined,
                        )}
                        {card(
                          `${homeName} 2nd Half Goals`,
                          teamTotal2hRows("home"),
                          "more",
                        )}
                        {card(
                          `${awayName} 2nd Half Goals`,
                          teamTotal2hRows("away"),
                          "more",
                        )}
                        {card(
                          "Both Teams to Score in 2nd Half?",
                          bttsRows(cluster?.btts2h ?? null, null),
                          "more",
                        )}
                      </>
                    )}
                    {marketTab === "corners" && (
                      <>
                        {card(
                          "Total Corners",
                          cornersRows,
                          "corners",
                          effCornersLine != null
                            ? {
                                lines: cornerLines,
                                value: effCornersLine,
                                onChange: setCornersLine,
                              }
                            : undefined,
                          true,
                        )}
                        {card(
                          `${homeName} Corners`,
                          cornersTeamRows("home"),
                          "corners",
                          cornersTeamPicker("home"),
                          true,
                        )}
                        {card(
                          `${awayName} Corners`,
                          cornersTeamRows("away"),
                          "corners",
                          cornersTeamPicker("away"),
                          true,
                        )}
                        {card(
                          "1st Half Corners",
                          corners1hRows,
                          "corners",
                          effCorners1hLine != null
                            ? {
                                lines: corners1hLines,
                                value: effCorners1hLine,
                                onChange: setCorners1hLine,
                              }
                            : undefined,
                          true,
                        )}
                        {card(
                          "2nd Half Corners",
                          corners2hRows,
                          "corners",
                          effCorners2hLine != null
                            ? {
                                lines: corners2hLines,
                                value: effCorners2hLine,
                                onChange: setCorners2hLine,
                              }
                            : undefined,
                          true,
                        )}
                        {card(
                          "Corners Odd/Even",
                          cornersOddEvenRows,
                          "corners",
                          undefined,
                          true,
                        )}
                        {card(
                          "First Corner",
                          firstCornerRows,
                          "corners",
                          undefined,
                          true,
                        )}
                      </>
                    )}
                    {PROP_TAB_META.map((p) =>
                      marketTab === p.key ? (
                        <React.Fragment key={p.key}>
                          {card(
                            p.title,
                            propRows(p.key),
                            "playerProps",
                            propPicker(p.key),
                            true,
                          )}
                        </React.Fragment>
                      ) : null,
                    )}
                  </Box>
                </Box>
              );
            })()}
        </Box>

        {/* RIGHT: real order panel (bound to whichever section is active).
            Sticky below the fixed app header (--app-header-height) with internal
            scroll, so a tall panel never clips its top or hides behind the header. */}
        <Box
          sx={{
            position: { lg: "sticky" },
            top: { lg: "calc(var(--app-header-height, 72px) + 16px)" },
            maxHeight: {
              lg: "calc(100vh - var(--app-header-height, 72px) - 32px)",
            },
            overflowY: { lg: "auto" },
            // Hide the scrollbar chrome; panel still scrolls.
            scrollbarWidth: "none",
            "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          {finished ? (
            (() => {
              const resultWinnerBg =
                theme.palette.mode === "dark"
                  ? alpha(HOME_STAT_COLOR, 0.2)
                  : alpha(HOME_STAT_COLOR, 0.45);
              const resultHeaderBg =
                theme.palette.mode === "dark"
                  ? alpha(theme.palette.primary.main, 0.18)
                  : alpha(theme.palette.primary.main, 0.1);
              const resultRow = (
                team: WorldCupFixtureCluster["wcHome"] | undefined,
                name: string,
                goals: number | null,
                won: boolean,
              ) => (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.25,
                    px: 1.5,
                    py: 1.25,
                    borderRadius: "0.625rem",
                    borderLeft: won
                      ? `4px solid ${HOME_STAT_COLOR}`
                      : "4px solid transparent",
                    bgcolor: won ? resultWinnerBg : "transparent",
                    opacity: won
                      ? 1
                      : theme.palette.mode === "dark"
                        ? 0.78
                        : 0.9,
                  }}
                >
                  <TeamAvatar
                    teamName={name}
                    logoUrl={team?.logo ?? null}
                    color={team?.color ?? null}
                    size={26}
                  />
                  <Typography
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: "var(--app-market-title-font-size)",
                      fontWeight: won ? 650 : 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {name}
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: "1.5rem",
                      fontWeight: 650,
                      fontVariantNumeric: "tabular-nums",
                      color: won
                        ? theme.palette.text.primary
                        : theme.palette.text.secondary,
                    }}
                  >
                    {goals ?? 0}
                  </Typography>
                </Box>
              );
              const hWon = finalH != null && finalA != null && finalH > finalA;
              const aWon = finalH != null && finalA != null && finalA > finalH;
              return (
                <Box
                  sx={{
                    borderRadius: "0.75rem",
                    overflow: "hidden",
                    bgcolor: surface,
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 0.75,
                      py: 1,
                      background: `linear-gradient(90deg, ${resultHeaderBg}, transparent 70%)`,
                    }}
                  >
                    <Box
                      sx={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        bgcolor: theme.palette.text.disabled,
                      }}
                    />
                    <Typography
                      sx={{
                        fontSize: "var(--app-table-secondary-font-size)",
                        fontWeight: 650,
                        letterSpacing: 0,
                        color: theme.palette.text.secondary,
                      }}
                    >
                      FULL TIME
                    </Typography>
                  </Box>
                  <Box sx={{ p: 1.25 }}>
                    {resultRow(cluster?.wcHome, homeName, finalH, hWon)}
                    {resultRow(cluster?.wcAway, awayName, finalA, aWon)}
                  </Box>
                  <Typography
                    sx={{
                      px: 2,
                      pb: 1.75,
                      pt: 0.5,
                      textAlign: "center",
                      fontSize: "var(--app-table-secondary-font-size)",
                      color: theme.palette.text.disabled,
                    }}
                  >
                    Market resolved | trading is closed.
                  </Typography>
                </Box>
              );
            })()
          ) : eventModel == null ||
            selectedMarket == null ||
            selectedOption == null ? (
            <Box
              sx={{
                borderRadius: "0.75rem",
                bgcolor: surface,
                px: 2,
                py: 2.5,
                minHeight: 260,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                gap: 1,
                textAlign: "center",
              }}
            >
              <SolfaLoader size={44} />
              <Typography
                sx={{
                  fontSize: "var(--app-market-title-font-size)",
                  fontWeight: 650,
                  color: theme.palette.text.primary,
                }}
              >
                Loading market data
              </Typography>
              <Typography
                sx={{
                  maxWidth: 260,
                  fontSize: "var(--app-table-body-font-size)",
                  color: theme.palette.text.secondary,
                }}
              >
                Match details are ready while prices and trading controls sync.
              </Typography>
            </Box>
          ) : (
            <TradeOrderPanel
              key={active.tradePanelSelectionKey}
              eventKey={activeEventKey}
              market={selectedMarket}
              option={selectedOption}
              eventCategory={eventModel.category}
              eventTitle={eventModel.title}
              {...(headerRow
                ? {
                    headerMatchup,
                    headerOutcomeLabel: headerRow.label,
                    headerLogoUrl: headerIsDraw
                      ? null
                      : ((headerTeam ?? cluster?.wcHome)?.logo ?? null),
                    headerOutcomeIsDraw: headerIsDraw,
                  }
                : {})}
              provider={active.effectiveProvider}
              onProviderChange={(id) => {
                setProviderMode("fixed");
                active.handleProviderChange(id);
                setVenueStore("fixed", id as MarketProvider);
              }}
              providerSelectionMode={providerMode}
              bestProvider={liveBestProvider}
              onProviderSelectionModeChange={(m) => {
                setProviderMode(m);
                setVenueStore(
                  m,
                  m === "fixed"
                    ? (active.effectiveProvider as MarketProvider)
                    : null,
                );
              }}
              side={active.effectiveSide}
              onSideChange={active.setSelectedSide}
              mode={active.mode}
              routeProvider={
                active.mode === "single" ? "polymarket" : undefined
              }
              // Always offer the full set of venues that have this match (not just
              // the active outcome's providers), so the switcher lists every venue.
              visibleProviders={wcMatchVenues as typeof active.visibleProviders}
              // Keep the venue switcher visible even when a fixed venue puts the
              // active engine in single mode (otherwise it collapses to a logo).
              forceProviderSwitcher={active.mode === "single"}
              resolvesAtISO={eventModel.closesAtISO}
              panelClassName="border-0 rounded-[10px] shadow-none"
              wcStyle
              amountPresetsOverride={[1, 5, 10, 100]}
              compact
            />
          )}
        </Box>
      </Box>
    </Box>
  );
}

export default WorldCupDetailView;
