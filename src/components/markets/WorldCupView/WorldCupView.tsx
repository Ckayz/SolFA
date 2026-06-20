"use client";

import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PlayCircleIcon from "@mui/icons-material/PlayCircle";
import SearchIcon from "@mui/icons-material/Search";
import {
  Box,
  InputAdornment,
  Menu,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import {
  keepPreviousData,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import * as React from "react";

import { SolfaLoader } from "@/components/shared/SolfaLoader";
import {
  ProviderIconStrip,
  type ProviderId,
} from "@/components/shared/ProviderPill";
import {
  mergeQuotesIntoEventModel,
  type QuoteApiResponseBody,
} from "@/features/trade/adapters";
import { fetchCompareEventModel } from "@/features/trade/data/fetchCompareEventModel";
import { buildQuoteRequest } from "@/features/trade/data/useTradeEventModel";
import {
  getProviderDisplayCents,
  type TradeEventModel,
  type TradeOptionModel,
  type TradeProvider,
} from "@/features/trade/model";
import { useTradeDetailSelection } from "@/features/trade/ui/TradeDetailView/useTradeDetailSelection";
import { TradeOrderPanel } from "@/features/trade/ui/TradeOrderPanel";
import { TRADE_PANEL_PROVIDER_ORDER } from "@/features/trade/ui/tradePanel.constants";
import { api } from "@/lib/api/client";
import { convertOdds, ODDS_FORMAT_OPTIONS } from "@/lib/markets/oddsFormat";
import { useOddsFormatStore } from "@/lib/markets/useOddsFormatStore";
import { useWorldCupVenueStore } from "@/lib/markets/useWorldCupVenueStore";
import type {
  WorldCupFixtureCluster,
  WorldCupOutright,
  WorldCupOutrightCategory,
  WorldCupOutrightOption,
  WorldCupSpreadLine,
  WorldCupStandings,
  WorldCupTeam,
  WorldCupTotalLine,
} from "@/lib/markets/worldCup";

type MarketType = "moneyline" | "spreads" | "totals";

import {
  DrawAvatar,
  TeamAvatar as TeamAvatarBase,
} from "../SportsbookView/TeamAvatar";
import {
  useWorldCupCrossVenueQuotes,
  type WorldCupQuoteSubscription,
} from "./useWorldCupCrossVenueQuotes";
import {
  type LiveCentsByToken,
  useWorldCupLiveOdds,
} from "./useWorldCupLiveOdds";
import {
  bestWorldCupProvider,
  isWorldCupLiveQuoteProvider,
  mergeWorldCupProviderQuotes,
  type WorldCupProviderQuote,
  worldCupOptionRestQuotes,
} from "./worldCupCrossMatching";

// World Cup surfaces render raw flag artwork (no circle crop / backdrop).
const TeamAvatar = (props: React.ComponentProps<typeof TeamAvatarBase>) => (
  <TeamAvatarBase shape="flag" {...props} />
);

import { FeaturedMatch } from "./FeaturedMatch";
import {
  buildMockScores,
  isFinishedScore,
  resolveScore,
  useMockClock,
  useWorldCupScores,
  type WorldCupLiveScore,
} from "./useWorldCupScores";
import { WorldCupPositionsPanel } from "./WorldCupPositionsPanel";

// ──────────────────────────────────────────────────────────────────────────
// Simulated live scores. The public worldcup26.ir /get/games endpoint is
// unreliable, so by default SolFA SIMULATES live matches (first 3 upcoming
// fixtures go in-play and evolve every 2s; a few show as finished). To use the
// real feed instead, set WC_MOCK_SCORES = false AND NEXT_PUBLIC_WC_SCORES_ENABLED=true
// (ideally pointing WORLDCUP_API_BASE at a self-hosted copy of the repo).
// ──────────────────────────────────────────────────────────────────────────
const WC_MOCK_SCORES = true;

// A match kicked off this long ago, with no live score, is treated as finished
// (kicks → Past tab) even before the backend backfills its result.
const WC_MATCH_SETTLE_MS = 2.5 * 60 * 60 * 1000;
const WORLD_CUP_FIXTURES_STALE_MS = 30_000;
const WORLD_CUP_FIXTURES_GC_MS = 5 * 60_000;

type FixturesResponse = {
  clusters: WorldCupFixtureCluster[];
  standings: WorldCupStandings;
  outrights: WorldCupOutright[];
  count: number;
};

async function fetchWorldCupFixtures(): Promise<FixturesResponse> {
  const res = await fetch("/api/world-cup/fixtures");
  if (!res.ok) throw new Error(`world_cup_fixtures_${res.status}`);
  return res.json();
}

function kickoffClock(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dateKey(iso: string | null | undefined): string {
  if (!iso) return "zzz";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "zzz";
  // Use LOCAL Y-M-D (same basis as the heading) so matches on the same local
  // day group under one header, even when their UTC dates differ.
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dateHeading(iso: string | null | undefined): string {
  if (!iso) return "Upcoming";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Upcoming";
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatVol(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n) || n <= 0) return null;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
  return `$${Math.round(n)}`;
}

// ── Hero countdown to next fixture ──

function Countdown({ targetISO }: { targetISO: string | null }) {
  const [, force] = React.useState(0);
  React.useEffect(() => {
    const id = setInterval(() => force((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  if (!targetISO) return null;
  const ms = Date.parse(targetISO) - Date.now();
  const total = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(total / (60 * 24));
  const hours = Math.floor((total % (60 * 24)) / 60);
  const minutes = total % 60;
  const cell = (value: number, label: string) => (
    <Box sx={{ textAlign: "center" }}>
      <Typography
        sx={{
          fontSize: "1.5rem",
          fontWeight: 650,
          color: "#fff",
          lineHeight: 1,
        }}
      >
        {value}
      </Typography>
      <Typography
        sx={{
          fontSize: "var(--app-table-secondary-font-size)",
          color: "rgba(255,255,255,0.75)",
        }}
      >
        {label}
      </Typography>
    </Box>
  );
  return (
    <Box sx={{ display: "flex", gap: 2.5, mt: 1.5 }}>
      {cell(days, "Days")}
      {cell(hours, "Hours")}
      {cell(minutes, "Minutes")}
    </Box>
  );
}

// White FIFA mark used on the dark/green hero surface.
const FIFA_LOGO_DARK = "/fifalogo/FIFA-2026-World-Cup-White-Logo.png";

// Compact live-match strip shown on the right of the hero when a match is in
// play. Reads on the green gradient via a translucent dark glass card; clicking
// opens that match's detail page. Left hero content (logo/title/countdown) is
// untouched — this sits absolutely on the right, above the trophy watermark.
function HeroLiveRow({
  name,
  team,
  goals,
  winning,
}: {
  name: string;
  team?: WorldCupTeam;
  goals: number | null;
  winning: boolean;
}) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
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
          fontWeight: winning ? 650 : 600,
          color: "#fff",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {name}
      </Typography>
      <Typography
        sx={{
          fontSize: "1.625rem",
          fontWeight: 650,
          color: "#fff",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {goals ?? 0}
      </Typography>
    </Box>
  );
}

function HeroLiveMatch({
  live,
  onOpen,
}: {
  live: { cluster: WorldCupFixtureCluster; score: WorldCupLiveScore };
  onOpen?: (cluster: WorldCupFixtureCluster) => void;
}) {
  const { cluster, score } = live;
  const outcomes = cluster.outcomesJson ?? [];
  const homeName = cluster.wcHome?.name ?? outcomes[0] ?? "Home";
  const awayName =
    cluster.wcAway?.name ?? outcomes[outcomes.length - 1] ?? "Away";
  const hg = score.homeGoals;
  const ag = score.awayGoals;
  const clickable = Boolean(onOpen);
  return (
    <Box
      onClick={onOpen ? () => onOpen(cluster) : undefined}
      sx={{
        position: "absolute",
        right: { sm: 16, md: 20 },
        top: "50%",
        transform: "translateY(-50%)",
        zIndex: 2,
        display: { xs: "none", sm: "flex" },
        flexDirection: "column",
        gap: 1.25,
        width: { sm: "17rem", md: "19.5rem" },
        p: 1.75,
        borderRadius: "1rem",
        cursor: clickable ? "pointer" : "default",
        bgcolor: "rgba(0,0,0,0.32)",
        backdropFilter: "blur(6px)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.28)",
        transition: "transform 0.16s ease, background-color 0.16s ease",
        "&:hover": clickable
          ? {
              transform: "translateY(-50%) scale(1.02)",
              bgcolor: "rgba(0,0,0,0.42)",
            }
          : undefined,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <Box
          sx={{
            width: 9,
            height: 9,
            borderRadius: "50%",
            bgcolor: "#ff5a52",
            animation: "wc-hero-dot 1.4s ease-in-out infinite",
            "@keyframes wc-hero-dot": {
              "0%, 100%": { opacity: 1 },
              "50%": { opacity: 0.25 },
            },
          }}
        />
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 650,
            letterSpacing: 0,
            textTransform: "uppercase",
            color: "#fff",
          }}
        >
          Live
        </Typography>
        <Typography
          sx={{
            ml: "auto",
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 600,
            color: "rgba(255,255,255,0.85)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {liveStatusText(score)}
        </Typography>
      </Box>
      <HeroLiveRow
        name={homeName}
        team={cluster.wcHome}
        goals={hg}
        winning={hg != null && ag != null && hg > ag}
      />
      <HeroLiveRow
        name={awayName}
        team={cluster.wcAway}
        goals={ag}
        winning={hg != null && ag != null && ag > hg}
      />
    </Box>
  );
}

function Hero({
  nextISO,
  live,
  onOpen,
}: {
  nextISO: string | null;
  live?: { cluster: WorldCupFixtureCluster; score: WorldCupLiveScore } | null;
  onOpen?: (cluster: WorldCupFixtureCluster) => void;
}) {
  return (
    <Box
      sx={{
        position: "relative",
        flex: 3,
        minWidth: 0,
        borderRadius: "1rem",
        overflow: "hidden",
        p: 2.5,
        minHeight: "11rem",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        color: "#fff",
        // Mesh: green base with red / gold / blue glows bled into the corners so
        // the panel reads vibrant-on-green. Green still dominates via the base
        // gradient + the green-heavy bottom-right.
        background:
          "radial-gradient(circle at 0% 0%, rgba(33,150,243,0.50) 0%, rgba(33,150,243,0) 42%), radial-gradient(circle at 100% 0%, rgba(255,202,40,0.44) 0%, rgba(255,202,40,0) 40%), radial-gradient(circle at 0% 100%, rgba(229,57,53,0.48) 0%, rgba(229,57,53,0) 44%), radial-gradient(circle at 88% 20%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 38%), linear-gradient(125deg, #0c6b39 0%, #1f9d55 52%, #16713f 100%)",
      }}
    >
      {/* White trophy mark bleeding off the right edge as a watermark. Its
          transparent regions show the green gradient (no checkerboard). */}
      <Box
        component="img"
        src={FIFA_LOGO_DARK}
        alt=""
        aria-hidden
        sx={{
          position: "absolute",
          right: "-6%",
          top: "50%",
          transform: "translateY(-50%) rotate(-6deg)",
          height: "185%",
          width: "auto",
          objectFit: "contain",
          opacity: 0.16,
          pointerEvents: "none",
          userSelect: "none",
        }}
      />
      <Box sx={{ position: "relative", zIndex: 1 }}>
        <Box
          component="img"
          src={FIFA_LOGO_DARK}
          alt="FIFA World Cup 2026"
          sx={{
            height: 68,
            width: "auto",
            mb: 1.25,
            display: "block",
            filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.35))",
          }}
        />
        <Typography
          sx={{
            fontSize: "1.5rem",
            fontWeight: 650,
            color: "#fff",
            textShadow: "0 1px 12px rgba(0,0,0,0.3)",
          }}
        >
          FIFA World Cup 2026
        </Typography>
        <Countdown targetISO={nextISO} />
      </Box>
      {live && <HeroLiveMatch live={live} onOpen={onOpen} />}
    </Box>
  );
}

// ── Points Table ──

const STAT_COLS = [
  { key: "pl", label: "PL" },
  { key: "w", label: "W" },
  { key: "d", label: "D" },
  { key: "l", label: "L" },
  { key: "pts", label: "PTS" },
] as const;

function PointsTable({ standings }: { standings: WorldCupStandings }) {
  const theme = useTheme();
  const groups = React.useMemo(
    () => Object.keys(standings).sort(),
    [standings],
  );
  const [active, setActive] = React.useState(groups[0] ?? "A");
  React.useEffect(() => {
    if (groups.length && !groups.includes(active)) setActive(groups[0]);
  }, [groups, active]);

  const rows = standings[active] ?? [];
  const hasGroupProgress = rows.some((row) => row.pl > 0 || row.pts > 0);
  const qualifiedPreview = hasGroupProgress ? rows.slice(0, 2) : [];
  const leader = hasGroupProgress ? (rows[0] ?? null) : null;
  const matchesPlayed = rows.reduce((sum, row) => sum + row.pl, 0) / 2;
  const thirdPlaceGap =
    hasGroupProgress && rows[1] && rows[2]
      ? Math.max(0, rows[1].pts - rows[2].pts)
      : null;
  const statCell = (isPts: boolean) => ({
    width: isPts ? "2.5rem" : "1.9rem",
    flexShrink: 0,
    textAlign: "right" as const,
    fontVariantNumeric: "tabular-nums" as const,
  });
  const summaryPill = (label: string, value: string) => (
    <Box
      key={label}
      sx={{
        px: 1,
        py: 0.65,
        borderRadius: "0.5rem",
        bgcolor:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.045)"
            : "rgba(0,0,0,0.035)",
        minWidth: 0,
      }}
    >
      <Typography
        sx={{
          fontSize: "var(--app-table-secondary-font-size)",
          fontWeight: 600,
          lineHeight: 1,
          color: theme.palette.text.disabled,
          textTransform: "uppercase",
        }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          mt: 0.35,
          fontSize: "var(--app-table-body-font-size)",
          fontWeight: 600,
          lineHeight: 1.1,
          color: theme.palette.text.secondary,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {value}
      </Typography>
    </Box>
  );

  return (
    <Box
      sx={{
        flex: 2,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        borderRadius: "1rem",
        p: 2.5,
        bgcolor:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.018)"
            : "rgba(0,0,0,0.012)",
      }}
    >
      <Typography
        sx={{
          fontSize: "var(--app-market-title-font-size)",
          fontWeight: 650,
          mb: 1.5,
        }}
      >
        Points Table
      </Typography>

      {/* Group tabs */}
      <Box
        sx={{
          display: "flex",
          gap: 2.5,
          mb: 1,
          overflowX: "auto",
          "&::-webkit-scrollbar": { height: 0 },
        }}
      >
        {groups.map((g) => (
          <Box
            key={g}
            component="button"
            onClick={() => setActive(g)}
            sx={{
              border: "none",
              bgcolor: "transparent",
              cursor: "pointer",
              whiteSpace: "nowrap",
              fontSize: "var(--app-table-body-font-size)",
              fontWeight: active === g ? 650 : 600,
              color:
                active === g
                  ? theme.palette.text.primary
                  : theme.palette.text.disabled,
              pb: 0.75,
              transition: "color 0.12s ease",
            }}
          >
            Group {g}
          </Box>
        ))}
      </Box>

      {/* Header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.25,
          px: 1,
          py: 0.75,
          fontSize: "var(--app-table-secondary-font-size)",
          fontWeight: 600,
          letterSpacing: 0,
          textTransform: "uppercase",
          color: theme.palette.text.disabled,
        }}
      >
        <Box sx={{ width: "1.5rem", flexShrink: 0 }}>#</Box>
        <Box sx={{ flex: 1 }}>Team</Box>
        {STAT_COLS.map((c) => (
          <Box key={c.key} sx={statCell(c.key === "pts")}>
            {c.label}
          </Box>
        ))}
      </Box>

      {/* Rows */}
      {rows.map((r, i) => (
        <Box
          key={r.name}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            px: 1,
            py: 1,
            borderRadius: "0.5rem",
            transition: "background 0.12s ease",
            "&:hover": {
              bgcolor:
                theme.palette.mode === "dark"
                  ? "rgba(255,255,255,0.03)"
                  : "rgba(0,0,0,0.02)",
            },
          }}
        >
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
              fontWeight: 600,
              fontVariantNumeric: "tabular-nums",
              color: theme.palette.text.secondary,
            }}
          >
            {i + 1}
          </Box>
          <TeamAvatar teamName={r.name} logoUrl={r.logo} size={22} />
          <Typography
            sx={{
              flex: 1,
              minWidth: 0,
              fontSize: "var(--app-market-title-font-size)",
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {r.name}
          </Typography>
          {STAT_COLS.map((c) => {
            const isPts = c.key === "pts";
            return (
              <Typography
                key={c.key}
                sx={{
                  ...statCell(isPts),
                  fontSize: "var(--app-table-body-font-size)",
                  fontWeight: isPts ? 650 : 500,
                  color: isPts
                    ? theme.palette.primary.main
                    : c.key === "pl"
                      ? theme.palette.text.disabled
                      : theme.palette.text.secondary,
                }}
              >
                {r[c.key]}
              </Typography>
            );
          })}
        </Box>
      ))}

      <Box
        sx={{
          mt: "auto",
          pt: 1.5,
          borderTop: `1px solid ${
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.06)"
              : "rgba(0,0,0,0.06)"
          }`,
          display: "flex",
          alignItems: { xs: "flex-start", sm: "center" },
          justifyContent: "space-between",
          flexDirection: { xs: "column", sm: "row" },
          gap: 1.25,
        }}
      >
        {!hasGroupProgress ? (
          <Box
            sx={{
              width: "100%",
              minHeight: "4.5rem",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              borderRadius: "0.75rem",
              bgcolor:
                theme.palette.mode === "dark"
                  ? "rgba(255,255,255,0.035)"
                  : "rgba(0,0,0,0.03)",
            }}
          >
            <Typography
              sx={{
                fontSize: "var(--app-table-body-font-size)",
                fontWeight: 600,
                color: theme.palette.text.secondary,
              }}
            >
              No matches played yet
            </Typography>
            <Typography
              sx={{
                mt: 0.35,
                fontSize: "var(--app-table-secondary-font-size)",
                fontWeight: 650,
                color: theme.palette.text.disabled,
              }}
            >
              Group table fills in after the first result.
            </Typography>
          </Box>
        ) : (
          <>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  mb: 0.75,
                  fontSize: "var(--app-table-secondary-font-size)",
                  fontWeight: 600,
                  letterSpacing: 0,
                  color: theme.palette.text.disabled,
                  textTransform: "uppercase",
                }}
              >
                Top 2 advance
              </Typography>
              <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
                {qualifiedPreview.map((team) => (
                  <Box
                    key={team.name}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 0.55,
                      maxWidth: "10rem",
                      px: 0.85,
                      py: 0.55,
                      borderRadius: "999px",
                      bgcolor:
                        theme.palette.mode === "dark"
                          ? "rgba(255,255,255,0.055)"
                          : "rgba(0,0,0,0.04)",
                    }}
                  >
                    <TeamAvatar
                      teamName={team.name}
                      logoUrl={team.logo}
                      size={16}
                    />
                    <Typography
                      sx={{
                        minWidth: 0,
                        fontSize: "var(--app-table-body-font-size)",
                        fontWeight: 600,
                        color: theme.palette.text.secondary,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {team.name}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>

            <Box
              sx={{
                display: "flex",
                gap: 0.75,
                flexWrap: "wrap",
                justifyContent: { xs: "flex-start", sm: "flex-end" },
                maxWidth: { xs: "100%", sm: "48%" },
              }}
            >
              {summaryPill("Leader", leader?.name ?? "—")}
              {summaryPill("Played", `${matchesPlayed}`)}
              {thirdPlaceGap != null &&
                summaryPill("2nd / 3rd", `${thirdPlaceGap} pts`)}
            </Box>
          </>
        )}
      </Box>
    </Box>
  );
}

// ── Moneyline box ──

function MoneylineBox({
  name,
  cents,
  teamName,
  logo,
  color,
  active,
  onClick,
  finished,
  won,
}: {
  name: string;
  cents: number | null;
  teamName?: string;
  logo?: string | null;
  color?: string | null;
  /** Highlighted = this outcome is loaded in the right-side trade panel. */
  active?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  /** Finished match → show the settled price and mark the winning outcome. */
  finished?: boolean;
  won?: boolean;
}) {
  const theme = useTheme();
  // Selected/hover highlight follows the team's flag color (falls back to the
  // app accent for Draw / colorless outcomes).
  const accent = color?.trim() ? color : theme.palette.primary.main;
  const selectedAccent = won ? theme.palette.success.main : accent;
  const selectedSurface = `linear-gradient(135deg, ${alpha(
    selectedAccent,
    theme.palette.mode === "dark" ? 0.38 : 0.24,
  )} 0%, ${alpha(
    selectedAccent,
    theme.palette.mode === "dark" ? 0.28 : 0.18,
  )} 100%)`;
  const oddsFormat = useOddsFormatStore((state) => state.format);
  const display = !(cents != null && Number.isFinite(cents))
    ? "—"
    : finished
      ? // Settled market: show the final price directly (odds formats can't
        // express a resolved 0/1 probability, so they'd render "—").
        `${Math.round(cents)}¢`
      : convertOdds(cents / 100, oddsFormat);
  return (
    <Box
      onClick={onClick}
      sx={{
        flex: 1,
        minWidth: 0,
        px: 1.75,
        py: 1.5,
        borderRadius: "0.625rem",
        background:
          won || active
            ? selectedSurface
            : theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.075)"
              : "rgba(0,0,0,0.055)",
        // Finished losers are dimmed so the winner stands out.
        opacity: finished && !won ? 0.55 : 1,
        transition: "background 0.12s ease",
        cursor: "pointer",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          minWidth: 0,
          mb: 0.25,
        }}
      >
        {teamName ? (
          <TeamAvatar
            teamName={teamName}
            logoUrl={logo ?? null}
            color={color ?? null}
            size={18}
          />
        ) : /\b(draw|tie)\b/i.test(name) ? (
          <DrawAvatar size={18} />
        ) : null}
        <Typography
          sx={{
            fontSize: "var(--app-table-body-font-size)",
            fontWeight: active ? 650 : 600,
            color: active
              ? theme.palette.text.primary
              : theme.palette.text.secondary,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {name}
        </Typography>
      </Box>
      <Typography
        sx={{
          fontSize: "var(--app-market-title-font-size)",
          fontWeight: 650,
          color: theme.palette.text.primary,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {display}
      </Typography>
    </Box>
  );
}

function TeamRow({
  name,
  logo,
  color,
  goals,
}: {
  name: string;
  logo: string | null;
  color: string | null;
  goals: number | null;
}) {
  const theme = useTheme();
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.25 }}>
      <TeamAvatar teamName={name} logoUrl={logo} color={color} size={24} />
      <Typography
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: "var(--app-market-title-font-size)",
          fontWeight: 700,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {name}
      </Typography>
      {goals != null && (
        <Typography sx={{ fontWeight: 650, color: theme.palette.text.primary }}>
          {goals}
        </Typography>
      )}
    </Box>
  );
}

// ── Live scoreboard (distinct layout for in-play matches) ──

function liveStatusText(s: WorldCupLiveScore): string {
  if (s.statusSoccerId === 3) return "Half-time";
  if (s.statusSoccerId != null && s.statusSoccerId >= 17) return "Full-time";
  if (s.minute != null) return `${s.minute}'`;
  return "Live";
}

function ScoreboardTeam({
  team,
  fallback,
  goals,
  winning,
}: {
  team?: WorldCupTeam;
  fallback: string;
  goals: number | null;
  winning: boolean;
}) {
  const theme = useTheme();
  const name = team?.name ?? fallback;
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <TeamAvatar
        teamName={name}
        logoUrl={team?.logo ?? null}
        color={team?.color ?? null}
        size={24}
      />
      <Typography
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: "var(--app-market-title-font-size)",
          fontWeight: winning ? 650 : 600,
          color: theme.palette.text.primary,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {name}
      </Typography>
      <Box
        sx={{
          minWidth: "1.75rem",
          textAlign: "center",
          fontSize: "var(--app-market-title-font-size)",
          fontWeight: 650,
          fontVariantNumeric: "tabular-nums",
          color: theme.palette.text.primary,
        }}
      >
        {goals ?? 0}
      </Box>
    </Box>
  );
}

function LiveScoreboard({
  cluster,
  liveScore,
}: {
  cluster: WorldCupFixtureCluster;
  liveScore: WorldCupLiveScore;
}) {
  const outcomes = cluster.outcomesJson ?? [];
  const hg = liveScore.homeGoals;
  const ag = liveScore.awayGoals;
  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
        p: 1.25,
        borderRadius: "0.625rem",
        background:
          "linear-gradient(135deg, rgba(229,57,53,0.24) 0%, rgba(196,30,58,0.18) 48%, rgba(229,57,53,0.12) 100%)",
      }}
    >
      {/* LIVE header */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.25 }}>
        <Box
          sx={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            bgcolor: "#ff5a52",
            boxShadow: "0 0 0 3px rgba(255,90,82,0.16)",
            animation: "wc-live-dot 1.4s ease-in-out infinite",
            "@keyframes wc-live-dot": {
              "0%, 100%": {
                opacity: 1,
                boxShadow: "0 0 0 3px rgba(255,90,82,0.18)",
              },
              "50%": {
                opacity: 0.68,
                boxShadow: "0 0 0 5px rgba(255,90,82,0.08)",
              },
            },
          }}
        />
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 650,
            letterSpacing: 0,
            textTransform: "uppercase",
            color: "#ff5a52",
          }}
        >
          Live
        </Typography>
        <Typography
          sx={{
            ml: "auto",
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 650,
            color: "#ff5a52",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {liveStatusText(liveScore)}
        </Typography>
      </Box>

      <ScoreboardTeam
        team={cluster.wcHome}
        fallback={outcomes[0] ?? ""}
        goals={hg}
        winning={hg != null && ag != null && hg > ag}
      />
      <ScoreboardTeam
        team={cluster.wcAway}
        fallback={outcomes[outcomes.length - 1] ?? ""}
        goals={ag}
        winning={hg != null && ag != null && ag > hg}
      />
    </Box>
  );
}

// ── Market-type helpers + dropdown ──

function fmtLine(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

function pickMainTotal(totals: WorldCupTotalLine[]): WorldCupTotalLine | null {
  if (!totals.length) return null;
  return [...totals].sort(
    (a, b) => Math.abs(a.line - 2.5) - Math.abs(b.line - 2.5),
  )[0];
}

function pickMainSpread(
  spreads: WorldCupSpreadLine[],
): WorldCupSpreadLine | null {
  if (!spreads.length) return null;
  return [...spreads].sort((a, b) => Math.abs(a.line) - Math.abs(b.line))[0];
}

type WorldCupRowPriceSelection =
  | { mode: "best" }
  | { mode: "fixed"; provider: TradeProvider };

type WorldCupRowVenuePrices = Map<string, number | null>;

function rowEventKey(
  cluster: WorldCupFixtureCluster,
  marketType: MarketType,
): string {
  const eventKey = String(cluster.eventKey ?? "").trim();
  if (!eventKey) return "";
  return marketType === "moneyline" ? eventKey : `${eventKey}-more-markets`;
}

function rowTokensForMarketType(
  cluster: WorldCupFixtureCluster,
  marketType: MarketType,
): string[] {
  if (marketType === "moneyline") {
    return cluster.outcomeTokenIds ?? [];
  }
  if (marketType === "totals") {
    const total = pickMainTotal(cluster.totals);
    return [total?.overToken, total?.underToken].filter(
      (token): token is string => Boolean(token),
    );
  }

  const spread = pickMainSpread(cluster.spreads);
  return [spread?.homeToken, spread?.awayToken].filter(
    (token): token is string => Boolean(token),
  );
}

function optionForPolymarketToken(
  model: TradeEventModel,
  token: string,
): TradeOptionModel | null {
  for (const market of model.markets) {
    const option = market.options.find(
      (candidate) => candidate.providerIds.polymarket?.tokenId === token,
    );
    if (option) return option;
  }
  return null;
}

function optionProviderPriceCents(
  option: TradeOptionModel,
  provider: TradeProvider,
): number | null {
  return getProviderDisplayCents(option.providerQuotes[provider], provider);
}

function optionBestPriceCents(option: TradeOptionModel): number | null {
  let best: { price: number; rank: number } | null = null;
  for (const provider of Object.keys(
    option.providerQuotes,
  ) as TradeProvider[]) {
    const price = optionProviderPriceCents(option, provider);
    if (price == null) continue;
    const orderRank = TRADE_PANEL_PROVIDER_ORDER.indexOf(provider);
    const rank = orderRank >= 0 ? orderRank : TRADE_PANEL_PROVIDER_ORDER.length;
    if (
      !best ||
      price < best.price ||
      (price === best.price && rank < best.rank)
    ) {
      best = { price, rank };
    }
  }
  return best?.price ?? null;
}

function quoteRequestKey(model: TradeEventModel | null): string {
  return buildQuoteRequest(model)
    .instruments.map(
      (instrument) => `${instrument.provider}:${instrument.instrumentKey}`,
    )
    .sort()
    .join("|");
}

function useWorldCupVenueRowPrices({
  clusters,
  marketType,
  selection,
}: {
  clusters: WorldCupFixtureCluster[];
  marketType: MarketType;
  selection: WorldCupRowPriceSelection;
}): WorldCupRowVenuePrices {
  const eventKeys = React.useMemo(() => {
    const seen = new Set<string>();
    const keys: string[] = [];
    for (const cluster of clusters) {
      const key = rowEventKey(cluster, marketType);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
    return keys;
  }, [clusters, marketType]);

  // SolFA is single-venue (Kalshi) — there is no cross-venue comparison, so the
  // per-row compare-model + REST `/quote` polling is disabled. Row prices come
  // from the cluster snapshot (`outcomePricesJson`) + `useWorldCupLiveOdds`
  // (Kalshi public quotes). This also removes the backend `/quote` timeout flood.
  const CROSS_VENUE_ROW_PRICES = false;

  const eventQueries = useQueries({
    queries: eventKeys.map((eventKey) => ({
      queryKey: ["world-cup-row-event-model", eventKey],
      queryFn: () => fetchCompareEventModel(eventKey),
      enabled: CROSS_VENUE_ROW_PRICES && Boolean(eventKey),
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: 1,
      placeholderData: keepPreviousData,
    })),
  });

  const quoteRows = eventKeys.map((eventKey, index) => {
    const model = (eventQueries[index]?.data ?? null) as TradeEventModel | null;
    return {
      eventKey,
      model,
      request: buildQuoteRequest(model),
      requestKey: quoteRequestKey(model),
    };
  });

  const quoteQueries = useQueries({
    queries: quoteRows.map((row) => ({
      queryKey: ["world-cup-row-event-quotes", row.eventKey, row.requestKey],
      enabled: CROSS_VENUE_ROW_PRICES && row.request.instruments.length > 0,
      staleTime: 8_000,
      placeholderData: keepPreviousData,
      refetchOnWindowFocus: false,
      retry: 1,
      refetchInterval: (query: {
        state: { status: string; errorUpdateCount: number };
      }) =>
        query.state.status === "error" && query.state.errorUpdateCount >= 3
          ? false
          : 8_000,
      queryFn: () => api.post<QuoteApiResponseBody>("/quote", row.request),
    })),
  });

  const modelsByEventKey = new Map<string, TradeEventModel>();
  quoteRows.forEach((row, index) => {
    if (!row.model) return;
    modelsByEventKey.set(
      row.eventKey,
      mergeQuotesIntoEventModel(row.model, quoteQueries[index]?.data),
    );
  });

  const prices: WorldCupRowVenuePrices = new Map();
  for (const cluster of clusters) {
    const model = modelsByEventKey.get(rowEventKey(cluster, marketType));
    if (!model) continue;

    for (const token of rowTokensForMarketType(cluster, marketType)) {
      const option = optionForPolymarketToken(model, token);
      if (!option) continue;
      const cents =
        selection.mode === "fixed"
          ? optionProviderPriceCents(option, selection.provider)
          : optionBestPriceCents(option);
      if (selection.mode === "fixed" || cents != null) {
        prices.set(token, cents);
      }
    }
  }

  return prices;
}

// Horizontal calendar-tile date picker for the "All Matches" tab. "ALL" shows
// every day; each tile (weekday + day number) filters to that match day.
function DateRow({
  days,
  value,
  onChange,
}: {
  days: Array<{ key: string; iso: string | null | undefined }>;
  value: string;
  onChange: (v: string) => void;
}) {
  const theme = useTheme();
  const tile = (
    key: string,
    top: string,
    bottom: string,
    active: boolean,
    onClick: () => void,
  ) => (
    <Box
      key={key}
      component="button"
      onClick={onClick}
      sx={{
        flexShrink: 0,
        minWidth: "3.75rem",
        px: 1.25,
        py: 0.875,
        borderRadius: "0.625rem",
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 0.25,
        border: "none",
        bgcolor: active
          ? `${theme.palette.primary.main}1f`
          : theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.04)"
            : "rgba(0,0,0,0.03)",
        color: active
          ? theme.palette.text.primary
          : theme.palette.text.secondary,
        transition: "background-color 0.16s ease",
      }}
    >
      {top && (
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 600,
            letterSpacing: 0,
            textTransform: "uppercase",
            color: active
              ? theme.palette.primary.main
              : theme.palette.text.disabled,
          }}
        >
          {top}
        </Typography>
      )}
      <Typography
        sx={{
          fontSize: "var(--app-market-title-font-size)",
          fontWeight: 650,
          lineHeight: 1,
        }}
      >
        {bottom}
      </Typography>
    </Box>
  );
  return (
    <Box
      sx={{
        display: "flex",
        gap: 1,
        overflowX: "auto",
        pb: 1,
        mb: 2,
        scrollbarWidth: "none",
        "&::-webkit-scrollbar": { display: "none" },
      }}
    >
      {tile("all", "", "ALL", value === "all", () => onChange("all"))}
      {days.map((d) => {
        const ms = d.iso ? Date.parse(d.iso) : Number.NaN;
        const dt = Number.isFinite(ms) ? new Date(ms) : null;
        const wd = dt
          ? dt.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase()
          : "—";
        const dn = dt ? String(dt.getDate()) : "?";
        return tile(d.key, wd, dn, value === d.key, () => onChange(d.key));
      })}
    </Box>
  );
}

function MarketDropdown({
  value,
  onChange,
}: {
  value: MarketType;
  onChange: (v: MarketType) => void;
}) {
  const theme = useTheme();
  const [anchor, setAnchor] = React.useState<null | HTMLElement>(null);
  const items: Array<{ k: MarketType; l: string }> = [
    { k: "moneyline", l: "Moneyline" },
    { k: "spreads", l: "Spreads" },
    { k: "totals", l: "Totals" },
  ];
  const label = items.find((i) => i.k === value)?.l ?? "Moneyline";
  return (
    <>
      <Box
        component="button"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          px: 0.75,
          py: 0.5,
          borderRadius: "0.5rem",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          fontWeight: 700,
          fontSize: "var(--app-filter-chip-font-size)",
          color: theme.palette.text.primary,
          bgcolor: "transparent",
        }}
      >
        {label} <ExpandMoreIcon fontSize="small" />
      </Box>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        disableScrollLock
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.5,
              minWidth: "10rem",
              bgcolor: theme.palette.background.paper,
              backgroundImage: "none",
              backdropFilter: "none",
              borderRadius: "0.5rem",
              boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
            },
          },
          backdrop: {
            sx: { backgroundColor: "transparent", backdropFilter: "none" },
          },
        }}
      >
        {items.map((i) => (
          <MenuItem
            key={i.k}
            selected={i.k === value}
            onClick={() => {
              onChange(i.k);
              setAnchor(null);
            }}
            sx={{
              display: "flex",
              justifyContent: "space-between",
              gap: 2,
              minWidth: "9rem",
              fontWeight: 700,
            }}
          >
            {i.l}
            {i.k === value && (
              <CheckIcon
                fontSize="small"
                sx={{ color: theme.palette.primary.main }}
              />
            )}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

// Odds-format selector (drives the global store; the list price chips read it
// via useOddsFormatStore + convertOdds, so they re-render on change).
function OddsFormatDropdown() {
  const theme = useTheme();
  const format = useOddsFormatStore((s) => s.format);
  const setFormat = useOddsFormatStore((s) => s.setFormat);
  const [anchor, setAnchor] = React.useState<null | HTMLElement>(null);
  const label =
    ODDS_FORMAT_OPTIONS.find((o) => o.value === format)?.label ?? "Cents";
  return (
    <>
      <Box
        component="button"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          px: 0.75,
          py: 0.5,
          borderRadius: "0.5rem",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          fontWeight: 700,
          fontSize: "var(--app-filter-chip-font-size)",
          color: theme.palette.text.primary,
          bgcolor: "transparent",
        }}
      >
        {label} <ExpandMoreIcon fontSize="small" />
      </Box>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        disableScrollLock
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.5,
              minWidth: "10rem",
              bgcolor: theme.palette.background.paper,
              backgroundImage: "none",
              backdropFilter: "none",
              borderRadius: "0.5rem",
              boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
            },
          },
          backdrop: {
            sx: { backgroundColor: "transparent", backdropFilter: "none" },
          },
        }}
      >
        {ODDS_FORMAT_OPTIONS.map((o) => (
          <MenuItem
            key={o.value}
            selected={o.value === format}
            onClick={() => {
              setFormat(o.value);
              setAnchor(null);
            }}
            sx={{
              display: "flex",
              justifyContent: "space-between",
              gap: 2,
              minWidth: "9rem",
              fontWeight: 700,
            }}
          >
            {o.label}
            {o.value === format && (
              <CheckIcon
                fontSize="small"
                sx={{ color: theme.palette.primary.main }}
              />
            )}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

// ── Match row ──

function MatchRow({
  cluster,
  marketType,
  liveCents,
  venueCents,
  preferLive,
  liveScore,
  onClick,
  onPrefetch,
  selectedToken,
  onSelectOutcome,
}: {
  cluster: WorldCupFixtureCluster;
  marketType: MarketType;
  liveCents?: LiveCentsByToken;
  venueCents?: WorldCupRowVenuePrices;
  /** True when the row shows the Polymarket/"best" price — then the live
      Polymarket CLOB book (liveCents) wins over the slower REST poll. */
  preferLive?: boolean;
  liveScore?: WorldCupLiveScore;
  onClick: () => void;
  onPrefetch?: () => void;
  /** Token currently loaded in the right-side trade panel. */
  selectedToken?: string | null;
  onSelectOutcome?: (pick: {
    cluster: WorldCupFixtureCluster;
    token: string;
    label: string;
    marketLabel: string;
    suffix: "" | "-more-markets";
  }) => void;
}) {
  const theme = useTheme();
  const outcomes = cluster.outcomesJson ?? [];
  const prices = cluster.outcomePricesJson ?? [];
  const asks = cluster.outcomeAskJson ?? [];
  const tokens = cluster.outcomeTokenIds ?? [];
  // Buy price (best ask) per outcome — what you actually pay, matching the trade
  // panel — falling back to the snapshot mid when Gamma has no ask.
  const buyProb = (i: number): number | null => {
    const a = asks[i];
    if (a != null && Number.isFinite(a)) return a;
    const p = prices[i];
    return p != null && Number.isFinite(p) ? p : null;
  };
  const isLive = liveScore?.isLive ?? false;
  // Finished = the score reports a finished phase (FT/AET/Pens) — a
  // not-started pre-kickoff frame must not render as Full-time.
  const finished = isFinishedScore(liveScore);
  const homeName = cluster.wcHome?.name ?? outcomes[0] ?? "";
  const awayName = cluster.wcAway?.name ?? outcomes[outcomes.length - 1] ?? "";

  // Prefetch is a best-effort warm-up; never let it throw and abort the click
  // navigation (that left match cards unclickable — the URL never changed).
  const safePrefetch = () => {
    try {
      onPrefetch?.();
    } catch {
      // ignore — navigation (onClick) must still run
    }
  };

  // Price priority. When the row shows the Polymarket/"best" price, the live
  // Polymarket CLOB book (liveCents) is the freshest source and must win over the
  // slower 8s REST poll (venueCents) — otherwise a live match shows a stale
  // pre-match price. For a fixed non-Polymarket venue, that venue's REST price is
  // authoritative. Gamma snapshot is the last resort.
  const cents = (
    token: string | null,
    snapProb: number | null,
  ): number | null => {
    const live = token ? liveCents?.get(token) : undefined;
    const venue = token ? venueCents?.get(token) : undefined;
    if (preferLive && live != null && Number.isFinite(live)) return live;
    if (venue !== undefined) return venue;
    if (live != null && Number.isFinite(live)) return live;
    return snapProb != null && Number.isFinite(snapProb)
      ? snapProb * 100
      : null;
  };

  // Boxes for the selected market type. Each carries its YES token so a chip
  // click can load the outcome into the right-side trade panel.
  const boxes: Array<{
    name: string;
    cents: number | null;
    teamName?: string;
    logo?: string | null;
    color?: string | null;
    token?: string | null;
    marketLabel: string;
    suffix: "" | "-more-markets";
    won?: boolean;
  }> = [];
  // On a settled market the resolved YES price is ~1 for the winner, ~0 for the
  // rest — so a price >= 0.5 marks the winning outcome.
  const wonAt = (prob: number | null | undefined) =>
    finished && (prob ?? 0) >= 0.5;
  if (marketType === "moneyline") {
    // Winner from the actual score (Polymarket resolution lags full-time, so a
    // just-finished match has no settled price yet). Falls back to the resolved
    // price when there's no usable score.
    const fhg = finished ? (liveScore?.homeGoals ?? 0) : null;
    const fag = finished ? (liveScore?.awayGoals ?? 0) : null;
    const hasScore = fhg != null && fag != null;
    const winHome = fhg != null && fag != null && fhg > fag;
    const winAway = fhg != null && fag != null && fag > fhg;
    const winDraw = fhg != null && fag != null && fhg === fag;
    outcomes.forEach((name, i) => {
      const isDraw = /\b(draw|tie)\b/i.test(name);
      const team =
        i === 0
          ? cluster.wcHome
          : i === outcomes.length - 1
            ? cluster.wcAway
            : null;
      const won = hasScore
        ? isDraw
          ? winDraw
          : i === 0
            ? winHome
            : i === outcomes.length - 1
              ? winAway
              : false
        : wonAt(prices[i]);
      boxes.push({
        name: isDraw ? "Draw" : name,
        cents: cents(tokens[i] ?? null, buyProb(i)),
        teamName: isDraw || !team ? undefined : team.name,
        logo: team?.logo ?? null,
        color: team?.color ?? null,
        token: tokens[i] || null,
        marketLabel: "Moneyline",
        suffix: "",
        won,
      });
    });
  } else if (marketType === "totals") {
    const t = pickMainTotal(cluster.totals);
    if (t) {
      boxes.push({
        name: `Over ${t.line}`,
        cents: cents(t.overToken, t.overProb),
        token: t.overToken,
        marketLabel: "Totals",
        suffix: "-more-markets",
        won: wonAt(t.overProb),
      });
      boxes.push({
        name: `Under ${t.line}`,
        cents: cents(t.underToken, t.underProb),
        token: t.underToken,
        marketLabel: "Totals",
        suffix: "-more-markets",
        won: wonAt(t.underProb),
      });
    }
  } else {
    const s = pickMainSpread(cluster.spreads);
    if (s) {
      boxes.push({
        name: `${homeName} ${fmtLine(s.line)}`,
        cents: cents(s.homeToken, s.homeProb),
        token: s.homeToken,
        marketLabel: "Spreads",
        suffix: "-more-markets",
        won: wonAt(s.homeProb),
      });
      boxes.push({
        name: `${awayName} ${fmtLine(-s.line)}`,
        cents: cents(s.awayToken, s.awayProb),
        token: s.awayToken,
        marketLabel: "Spreads",
        suffix: "-more-markets",
        won: wonAt(s.awayProb),
      });
    }
  }

  return (
    <Box
      sx={{
        mb: 1.5,
        borderRadius: "1rem",
        overflow: "hidden",
        bgcolor:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.03)"
            : "rgba(0,0,0,0.02)",
      }}
    >
      {/* Whole row (chips included) navigates to the match detail page.
          Prefetch is best-effort — a prefetch error must never block the
          navigation, so it's isolated from the onClick() below. */}
      <Box
        onClick={() => {
          safePrefetch();
          onClick();
        }}
        onFocus={safePrefetch}
        onMouseEnter={safePrefetch}
        onTouchStart={safePrefetch}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          px: { xs: 1.5, md: 2.5 },
          py: 2.25,
          cursor: "pointer",
          flexWrap: { xs: "wrap", md: "nowrap" },
          "&:hover": {
            bgcolor:
              theme.palette.mode === "dark"
                ? "rgba(255,255,255,0.02)"
                : "rgba(0,0,0,0.015)",
          },
        }}
      >
        <Box
          sx={{
            flex: { xs: "1 1 100%", md: "0 0 41%" },
            minWidth: 0,
          }}
        >
          {isLive && liveScore ? (
            <LiveScoreboard cluster={cluster} liveScore={liveScore} />
          ) : (
            <>
              <Typography
                sx={{
                  fontSize: "var(--app-table-body-font-size)",
                  color: finished
                    ? theme.palette.text.secondary
                    : theme.palette.text.disabled,
                  fontWeight: finished ? 700 : 500,
                  mb: 0.75,
                }}
              >
                {finished ? "Full-time" : kickoffClock(cluster.startTimeISO)}
              </Typography>
              <TeamRow
                name={cluster.wcHome?.name ?? outcomes[0] ?? ""}
                logo={cluster.wcHome?.logo ?? null}
                color={cluster.wcHome?.color ?? null}
                goals={finished ? (liveScore?.homeGoals ?? 0) : null}
              />
              <TeamRow
                name={
                  cluster.wcAway?.name ?? outcomes[outcomes.length - 1] ?? ""
                }
                logo={cluster.wcAway?.logo ?? null}
                color={cluster.wcAway?.color ?? null}
                goals={finished ? (liveScore?.awayGoals ?? 0) : null}
              />
            </>
          )}
        </Box>

        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            gap: 1.5,
          }}
        >
          {boxes.length > 0 ? (
            <Box
              sx={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 0.75,
              }}
            >
              {/* Header: market label centred over the chips (hidden "+N"
                  spacer mirrors the chip row so alignment matches). */}
              <Box sx={{ display: "flex", gap: 0.75, alignItems: "center" }}>
                <Box
                  sx={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minHeight: "1.5rem",
                  }}
                >
                  <Typography
                    sx={{
                      fontSize: "var(--app-table-body-font-size)",
                      color: theme.palette.text.disabled,
                    }}
                  >
                    {marketType.charAt(0).toUpperCase() + marketType.slice(1)}
                  </Typography>
                </Box>
                {cluster.altCount > 0 && (
                  <Typography
                    aria-hidden
                    sx={{
                      flexShrink: 0,
                      pl: 0.5,
                      fontSize: "var(--app-table-body-font-size)",
                      fontWeight: 650,
                      visibility: "hidden",
                    }}
                  >
                    +{cluster.altCount}
                  </Typography>
                )}
              </Box>
              <Box sx={{ display: "flex", gap: 0.75, alignItems: "center" }}>
                <Box sx={{ display: "flex", gap: 0.75, flex: 1, minWidth: 0 }}>
                  {boxes.map((b, i) => (
                    <MoneylineBox
                      key={`${cluster.id}:${i}`}
                      name={b.name}
                      cents={b.cents}
                      teamName={b.teamName}
                      logo={b.logo}
                      color={b.color}
                      active={!!b.token && b.token === selectedToken}
                      finished={finished}
                      won={b.won}
                      onClick={
                        b.token && onSelectOutcome
                          ? (e) => {
                              // Chip = select into the trade panel; the rest of
                              // the row still navigates to the match page.
                              e.stopPropagation();
                              onSelectOutcome({
                                cluster,
                                token: b.token as string,
                                label: b.name,
                                marketLabel: b.marketLabel,
                                suffix: b.suffix,
                              });
                            }
                          : undefined
                      }
                    />
                  ))}
                </Box>
                {/* "+N" = count of extra markets (spreads/totals/…) beyond the
                  3 moneyline chips. Sits in the chip row so it's centered with
                  the buttons, not the label above them. */}
                {cluster.altCount > 0 && (
                  <Typography
                    sx={{
                      flexShrink: 0,
                      pl: 0.5,
                      fontSize: "var(--app-table-body-font-size)",
                      fontWeight: 650,
                      color: theme.palette.text.secondary,
                    }}
                  >
                    +{cluster.altCount}
                  </Typography>
                )}
              </Box>
            </Box>
          ) : (
            <Typography
              sx={{
                flex: 1,
                fontSize: "var(--app-table-body-font-size)",
                color: theme.palette.text.disabled,
                py: 1.5,
              }}
            >
              No {marketType} markets yet
            </Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
}

// ── Segment pill toggle ──

type Segment = "all" | "live" | "outrights" | "past" | "positions";

function SegmentPills({
  value,
  onChange,
}: {
  value: Segment;
  onChange: (v: Segment) => void;
}) {
  const theme = useTheme();
  const items: Array<{ key: Segment; label: string }> = [
    { key: "all", label: "All Matches" },
    { key: "live", label: "Live & Upcoming" },
    { key: "outrights", label: "Outrights" },
    { key: "past", label: "Past Matches" },
    { key: "positions", label: "My Positions" },
  ];
  return (
    <Box
      sx={{
        display: "inline-flex",
        gap: 0.5,
        p: 0.5,
        borderRadius: "999px",
        bgcolor:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.05)"
            : "rgba(0,0,0,0.04)",
      }}
    >
      {items.map((it) => (
        <Box
          key={it.key}
          component="button"
          onClick={() => onChange(it.key)}
          sx={{
            px: 2.25,
            py: 0.875,
            border: "none",
            borderRadius: "999px",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: "var(--app-table-body-font-size)",
            whiteSpace: "nowrap",
            bgcolor:
              value === it.key
                ? theme.palette.mode === "dark"
                  ? "rgba(255,255,255,0.12)"
                  : "rgba(0,0,0,0.08)"
                : "transparent",
            color:
              value === it.key
                ? theme.palette.text.primary
                : theme.palette.text.secondary,
          }}
        >
          {it.label}
        </Box>
      ))}
    </Box>
  );
}

// ── Outrights list ──

const OUTRIGHT_FILTERS: Array<{
  key: "all" | WorldCupOutrightCategory;
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "winner", label: "Winner" },
  { key: "groups", label: "Group Futures" },
  { key: "props", label: "Props" },
];

const OUTRIGHT_CARD_PREVIEW = 3;

function fmtOutrightChance(c: number | null): string {
  return c == null ? "—" : `${Math.round(c)}%`;
}

// Outrights are all Polymarket-sourced. Badge the source in the corner, matching
// the discovery table's thumbnail badge (ProviderIconStrip at bottom-right).
const OUTRIGHT_PROVIDER_IDS = ["polymarket"] as ProviderId[];

function OutrightMarketIcon({ outright }: { outright: WorldCupOutright }) {
  if (!outright.image) return null;
  return (
    <Box
      sx={{
        position: "relative",
        width: 36,
        height: 36,
        overflow: "visible",
        flexShrink: 0,
      }}
    >
      <Box
        component="img"
        src={outright.image}
        alt=""
        sx={{
          width: "100%",
          height: "100%",
          borderRadius: "0.5rem",
          objectFit: "cover",
          display: "block",
        }}
      />
      <Box sx={{ position: "absolute", bottom: -3, right: -3 }}>
        <ProviderIconStrip
          ids={OUTRIGHT_PROVIDER_IDS}
          maxVisible={1}
          iconSize={14}
          overflowBadgeSx={{
            minWidth: "1rem",
            height: "0.875rem",
            fontSize: "var(--app-table-secondary-font-size)",
            borderRadius: 0.75,
          }}
        />
      </Box>
    </Box>
  );
}

function OutrightOptionRow({ option }: { option: WorldCupOutrightOption }) {
  const theme = useTheme();
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "minmax(0,1fr) auto auto auto",
        alignItems: "center",
        gap: 0.75,
        minWidth: 0,
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          minWidth: 0,
          mb: 0.25,
        }}
      >
        {option.image && (
          <Box
            component="img"
            src={option.image}
            alt=""
            sx={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              objectFit: "cover",
              flexShrink: 0,
            }}
          />
        )}
        <Typography
          sx={{
            fontSize: "var(--app-table-body-font-size)",
            fontWeight: 650,
            color: theme.palette.text.primary,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {option.name}
        </Typography>
      </Box>
      <Typography
        sx={{
          minWidth: "2.375rem",
          textAlign: "right",
          fontSize: "var(--app-table-body-font-size)",
          fontWeight: 650,
          color: theme.palette.text.primary,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {fmtOutrightChance(option.cents)}
      </Typography>
      <Box
        sx={{
          px: 0.9,
          py: 0.45,
          minWidth: 46,
          textAlign: "center",
          borderRadius: "0.375rem",
          fontSize: "var(--app-table-body-font-size)",
          fontWeight: 600,
          color: "#62c982",
          bgcolor: "rgba(69, 183, 104, 0.18)",
          cursor: "pointer",
          transition: "background-color 0.14s ease",
          "&:hover": { bgcolor: "rgba(69, 183, 104, 0.3)" },
        }}
      >
        Yes
      </Box>
      <Box
        sx={{
          px: 0.9,
          py: 0.45,
          minWidth: 42,
          textAlign: "center",
          borderRadius: "0.375rem",
          fontSize: "var(--app-table-body-font-size)",
          fontWeight: 600,
          color: "#d34a42",
          bgcolor: "rgba(196, 48, 58, 0.18)",
          cursor: "pointer",
          transition: "background-color 0.14s ease",
          "&:hover": { bgcolor: "rgba(196, 48, 58, 0.3)" },
        }}
      >
        No
      </Box>
    </Box>
  );
}

function OutrightCard({
  outright,
  onOpen,
}: {
  outright: WorldCupOutright;
  onOpen: (slug: string) => void;
}) {
  const theme = useTheme();
  const preview = outright.options.slice(0, OUTRIGHT_CARD_PREVIEW);
  const overflow = outright.options.length - preview.length;
  return (
    <Box
      component="a"
      href={`/trade/world-cup/${encodeURIComponent(outright.slug)}`}
      onClick={(e) => {
        e.preventDefault();
        onOpen(outright.slug);
      }}
      sx={{
        display: "flex",
        flexDirection: "column",
        minHeight: 168,
        px: 1.25,
        py: 1.25,
        borderRadius: "0.875rem",
        textDecoration: "none",
        color: "inherit",
        cursor: "pointer",
        bgcolor:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.055)"
            : "rgba(0,0,0,0.04)",
        transition: "background 0.12s ease, transform 0.12s ease",
        "&:hover": {
          bgcolor:
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.075)"
              : "rgba(0,0,0,0.055)",
          transform: "translateY(-1px)",
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-start",
          gap: 1,
          width: "100%",
          minWidth: 0,
          mb: 1.25,
        }}
      >
        <OutrightMarketIcon outright={outright} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{
              fontWeight: 650,
              fontSize: "var(--app-market-title-font-size)",
              lineHeight: 1.28,
              overflow: "hidden",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {outright.title}
          </Typography>
        </Box>
      </Box>

      <Box
        sx={{
          width: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 0.95,
          minHeight: 68,
        }}
      >
        {preview.map((option) => (
          <OutrightOptionRow key={option.name} option={option} />
        ))}
      </Box>

      <Box
        sx={{
          mt: "auto",
          pt: 1.2,
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: "100%",
          color: theme.palette.text.disabled,
        }}
      >
        <Typography
          sx={{
            flex: 1,
            minWidth: 0,
            fontSize: "var(--app-table-body-font-size)",
            fontWeight: 650,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {formatVol(outright.volume)
            ? `${formatVol(outright.volume)} Vol.`
            : "Vol. unavailable"}
        </Typography>
        {overflow > 0 && (
          <Typography
            sx={{
              fontSize: "var(--app-table-body-font-size)",
              fontWeight: 650,
              color: theme.palette.text.secondary,
            }}
          >
            +{overflow}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

function OutrightsList({
  outrights,
  onOpen,
}: {
  outrights: WorldCupOutright[];
  onOpen: (slug: string) => void;
}) {
  const theme = useTheme();
  const [filter, setFilter] = React.useState<"all" | WorldCupOutrightCategory>(
    "all",
  );
  const visible =
    filter === "all"
      ? outrights
      : outrights.filter((outright) => outright.category === filter);

  if (outrights.length === 0) {
    return (
      <Box sx={{ py: 6, textAlign: "center" }}>
        <Typography sx={{ color: theme.palette.text.secondary }}>
          No outright markets available.
        </Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Box
        sx={{
          display: "flex",
          gap: 1,
          overflowX: "auto",
          pb: 0.25,
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        {OUTRIGHT_FILTERS.map((item) => {
          const active = filter === item.key;
          return (
            <Box
              key={item.key}
              component="button"
              onClick={() => setFilter(item.key)}
              sx={{
                flexShrink: 0,
                px: 1.35,
                py: 0.65,
                border: "none",
                borderRadius: "0.625rem",
                cursor: "pointer",
                fontSize: "var(--app-table-body-font-size)",
                fontWeight: 600,
                color: active
                  ? theme.palette.text.primary
                  : theme.palette.text.secondary,
                bgcolor: active
                  ? theme.palette.mode === "dark"
                    ? "rgba(255,255,255,0.075)"
                    : "rgba(0,0,0,0.06)"
                  : "transparent",
              }}
            >
              {item.label}
            </Box>
          );
        })}
      </Box>

      {visible.length === 0 ? (
        <Box sx={{ py: 6, textAlign: "center" }}>
          <Typography sx={{ color: theme.palette.text.secondary }}>
            No outright markets in this category.
          </Typography>
        </Box>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(2, minmax(0, 1fr))",
              lg: "repeat(3, minmax(0, 1fr))",
              xl: "repeat(4, minmax(0, 1fr))",
            },
            gap: 1.25,
          }}
        >
          {visible.map((outright) => (
            <OutrightCard
              key={outright.slug}
              outright={outright}
              onOpen={onOpen}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

// ── Main view ──

/** Outcome loaded into the list page's right-side trade panel. */
type PanelSel = {
  cluster: WorldCupFixtureCluster;
  token: string;
  label: string;
  marketLabel: string;
  suffix: "" | "-more-markets";
  providerMode: "best" | "fixed";
};

export function WorldCupView({
  onCardClick,
  onCardPrefetch,
  onOpenOutright,
}: {
  onCardClick: (cluster: WorldCupFixtureCluster, sel?: string) => void;
  onCardPrefetch?: (cluster: WorldCupFixtureCluster) => void;
  onOpenOutright: (slug: string) => void;
}) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [segment, setSegment] = React.useState<Segment>("live");
  // "All Matches" day filter: "all" or a dateKey (local Y-M-D).
  const [selectedDate, setSelectedDate] = React.useState<string>("all");
  const [marketType, setMarketType] = React.useState<MarketType>("moneyline");
  // Team/match search (filters the fixture list + outrights).
  const [query, setQuery] = React.useState("");
  // Right-side trade panel selection (price-chip click).
  const [panelSel, setPanelSel] = React.useState<PanelSel | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["world-cup-fixtures"],
    queryFn: fetchWorldCupFixtures,
    refetchInterval: 30_000,
    staleTime: WORLD_CUP_FIXTURES_STALE_MS,
    gcTime: WORLD_CUP_FIXTURES_GC_MS,
    // Keep showing the last fixtures during a refetch/transient failure instead
    // of flashing the empty state.
    placeholderData: keepPreviousData,
  });

  const clusters = React.useMemo(() => data?.clusters ?? [], [data]);

  const prefetchWorldCupFixtures = React.useCallback(() => {
    void queryClient.prefetchQuery({
      queryKey: ["world-cup-fixtures"],
      queryFn: fetchWorldCupFixtures,
      staleTime: WORLD_CUP_FIXTURES_STALE_MS,
      gcTime: WORLD_CUP_FIXTURES_GC_MS,
    });
  }, [queryClient]);

  const prefetchMatchDetail = React.useCallback(
    (cluster: WorldCupFixtureCluster) => {
      prefetchWorldCupFixtures();
      onCardPrefetch?.(cluster);
    },
    [onCardPrefetch, prefetchWorldCupFixtures],
  );

  // Trade engine for the panel — keyed to the selected outcome's Gamma event
  // (fixture for moneyline, "-more-markets" companion for totals/spreads).
  // Empty eventKey fully disables the underlying queries.
  const panelEventKey = panelSel
    ? `${panelSel.cluster.eventKey}${panelSel.suffix}`
    : "";
  const compareSel = useTradeDetailSelection({
    mode: "compare",
    eventKey: panelEventKey,
    surface: "page",
    initialLookupKey: panelSel?.token ?? null,
  });
  const singleSel = useTradeDetailSelection({
    mode: "single",
    provider: "polymarket",
    eventKey: compareSel.model.error ? panelEventKey : "",
    surface: "page",
  });
  const sel = compareSel.eventModel
    ? compareSel
    : singleSel.eventModel
      ? singleSel
      : compareSel;
  // Once the engine's model loads, bind the picked token → market/option.
  const lastAppliedRef = React.useRef<string>("");
  React.useEffect(() => {
    const model = sel.eventModel;
    if (!model || !panelSel) return;
    const want = `${panelEventKey}:${panelSel.token}`;
    if (lastAppliedRef.current === want) return;
    for (const m of model.markets) {
      const opt = m.options.find(
        (o) => o.providerIds.polymarket?.tokenId === panelSel.token,
      );
      if (opt) {
        lastAppliedRef.current = want;
        sel.handleSelectOutcome(m.marketKey, opt.optionKey, "YES");
        return;
      }
    }
  }, [sel, panelSel, panelEventKey]);

  const quoteSubscriptions = React.useMemo<WorldCupQuoteSubscription[]>(() => {
    const option = sel.selectedOption;
    if (!option) return [];

    return Object.entries(option.providerIds).flatMap(([provider, ids]) => {
      if (!isWorldCupLiveQuoteProvider(provider)) return [];
      const market =
        ids?.tokenId ?? ids?.ticker ?? ids?.marketId ?? ids?.instrumentKey;
      if (!market) return [];
      return [
        {
          key: `${panelEventKey}:${option.optionKey}`,
          provider,
          market: String(market),
        },
      ];
    });
  }, [panelEventKey, sel.selectedOption]);

  const liveQuotes = useWorldCupCrossVenueQuotes(quoteSubscriptions);
  const selectedQuoteKey = sel.selectedOption
    ? `${panelEventKey}:${sel.selectedOption.optionKey}`
    : "";
  const selectedLiveQuotes = React.useMemo<WorldCupProviderQuote[]>(
    () => Array.from(liveQuotes.get(selectedQuoteKey)?.values() ?? []),
    [liveQuotes, selectedQuoteKey],
  );
  const selectedRestQuotes = React.useMemo<WorldCupProviderQuote[]>(
    () =>
      worldCupOptionRestQuotes({
        key: selectedQuoteKey,
        option: sel.selectedOption,
      }),
    [sel.selectedOption, selectedQuoteKey],
  );
  const selectedBestQuotes = React.useMemo<WorldCupProviderQuote[]>(
    () => mergeWorldCupProviderQuotes(selectedRestQuotes, selectedLiveQuotes),
    [selectedRestQuotes, selectedLiveQuotes],
  );
  const liveBestProvider = React.useMemo(
    () => bestWorldCupProvider(selectedBestQuotes),
    [selectedBestQuotes],
  );
  const effectiveProvider = sel.effectiveProvider;
  const setSelectedProvider = sel.setSelectedProvider;

  React.useEffect(() => {
    if (!panelSel || panelSel.providerMode !== "best" || !liveBestProvider) {
      return;
    }
    if (effectiveProvider !== liveBestProvider) {
      setSelectedProvider(liveBestProvider);
    }
  }, [panelSel, liveBestProvider, effectiveProvider, setSelectedProvider]);

  const standings = data?.standings ?? {};
  const outrights = data?.outrights ?? [];
  const liveCents = useWorldCupLiveOdds(clusters, marketType);
  const liveScoresReal = useWorldCupScores();
  // DEV ONLY — fake live scores so the live UI can be previewed before kickoff.
  // mockNow ticks every 2s so the simulated match visibly evolves.
  // Remove WC_MOCK_SCORES + buildMockScores (see top of file) to go fully live.
  const mockNow = useMockClock(WC_MOCK_SCORES ? 2000 : 0);
  const mockScores = React.useMemo(
    () => (WC_MOCK_SCORES ? buildMockScores(clusters, mockNow) : null),
    [clusters, mockNow],
  );
  // Real TxOdds feed always wins; the mock only fills fixtures the real feed
  // doesn't cover yet, so live matches show real data the moment frames arrive.
  const resolveAny = React.useCallback(
    (c: WorldCupFixtureCluster) =>
      resolveScore(
        liveScoresReal,
        c.startTimeISO,
        c.wcHome?.name,
        c.wcAway?.name,
      ) ??
      (mockScores
        ? resolveScore(
            mockScores,
            c.startTimeISO,
            c.wcHome?.name,
            c.wcAway?.name,
          )
        : undefined),
    [liveScoresReal, mockScores],
  );

  const isLive = React.useCallback(
    (c: WorldCupFixtureCluster) => resolveAny(c)?.isLive ?? false,
    [resolveAny],
  );
  // Finished → Past. A score must report a FINISHED phase (FT/AET/Pens) — a
  // not-started frame (statusSoccerId 1, lineups arrive pre-kickoff) is NOT
  // finished. With no usable score: past once it kicked off long enough ago to
  // be over (backfill may lag).
  const isFinished = React.useCallback(
    (c: WorldCupFixtureCluster) => {
      const s = resolveAny(c);
      if (isFinishedScore(s)) return true;
      if (s?.isLive) return false;
      const ms = c.startTimeISO ? Date.parse(c.startTimeISO) : Number.NaN;
      return Number.isFinite(ms) && ms < Date.now() - WC_MATCH_SETTLE_MS;
    },
    [resolveAny],
  );

  // Group standings computed from finished match results (the API skeleton has
  // PL/W/D/L/PTS all 0). Only group-stage clusters with a real score count.
  // The World Cup API (worldcup26.ir) already returns fully-computed standings
  // (mp/w/d/l/pts), sorted by pts → goal difference → goals-for. Use them
  // directly — recomputing from match results on top would double-count.
  const pointsTable = standings;

  const nextISO = React.useMemo(() => {
    const upcoming = clusters
      .map((c) => c.startTimeISO)
      .filter((iso): iso is string => {
        const ms = iso ? Date.parse(iso) : Number.NaN;
        return Number.isFinite(ms) && ms > Date.now();
      })
      .sort();
    return upcoming[0] ?? null;
  }, [clusters]);

  // Finished → Past; everything else (live + upcoming) → Live & Upcoming.
  const liveUpcoming = React.useMemo(
    () => clusters.filter((c) => !isFinished(c)),
    [clusters, isFinished],
  );
  const past = React.useMemo(
    () => clusters.filter((c) => isFinished(c)),
    [clusters, isFinished],
  );

  // Default panel selection: first live match (else first upcoming), home
  // moneyline outcome — so the trade panel is never empty.
  React.useEffect(() => {
    if (panelSel || liveUpcoming.length === 0) return;
    const first =
      liveUpcoming.find((c) => isLive(c) && c.outcomeTokenIds?.[0]) ??
      liveUpcoming.find((c) => c.outcomeTokenIds?.[0]);
    if (!first) return;
    setPanelSel({
      cluster: first,
      token: first.outcomeTokenIds[0],
      label: first.outcomesJson?.[0] ?? first.wcHome?.name ?? "",
      marketLabel: "Moneyline",
      suffix: "",
      providerMode: "best",
    });
  }, [panelSel, liveUpcoming, isLive]);

  // Team/match search filter.
  const matchesQuery = React.useCallback(
    (c: WorldCupFixtureCluster) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return [c.wcHome?.name, c.wcAway?.name, c.title]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q));
    },
    [query],
  );

  const byDate = React.useCallback(
    (list: WorldCupFixtureCluster[]) => {
      const map = new Map<string, WorldCupFixtureCluster[]>();
      const sorted = [...list].sort((a, b) => {
        const la = isLive(a) ? 0 : 1;
        const lb = isLive(b) ? 0 : 1;
        if (la !== lb) return la - lb;
        return (
          (a.startTimeISO ? Date.parse(a.startTimeISO) : 0) -
          (b.startTimeISO ? Date.parse(b.startTimeISO) : 0)
        );
      });
      for (const c of sorted) {
        const k = dateKey(c.startTimeISO);
        const arr = map.get(k) ?? [];
        arr.push(c);
        map.set(k, arr);
      }
      return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    },
    [isLive],
  );

  const scoreFor = resolveAny;

  // Featured match for the left hero bento: the first in-play match if any,
  // otherwise the next upcoming fixture.
  const featured = React.useMemo(() => {
    const now = Date.now();
    const startMs = (c: WorldCupFixtureCluster) =>
      c.startTimeISO ? Date.parse(c.startTimeISO) : Number.NaN;
    // Prefer a live match: a real in-play frame, or any fixture inside its play
    // window (kicked off + not yet finished) even before live frames arrive.
    const liveC =
      clusters.find((c) => isLive(c)) ??
      clusters.find((c) => {
        const s = startMs(c);
        return Number.isFinite(s) && s <= now && !isFinished(c);
      });
    if (liveC) return { cluster: liveC, score: resolveAny(liveC) ?? null };
    // Otherwise the soonest upcoming fixture.
    const up = clusters
      .filter((c) => startMs(c) > now)
      .sort((a, b) => startMs(a) - startMs(b))[0];
    return up ? { cluster: up, score: resolveAny(up) ?? null } : null;
  }, [clusters, isLive, isFinished, resolveAny]);

  // Date tiles for the "All Matches" tab (every match day, sorted).
  const dayOptions = React.useMemo(
    () =>
      byDate(clusters).map(([key, list]) => ({
        key,
        iso: list[0]?.startTimeISO,
      })),
    [clusters, byDate],
  );

  const activeList = (
    segment === "past"
      ? past
      : segment === "all"
        ? selectedDate === "all"
          ? clusters
          : clusters.filter((c) => dateKey(c.startTimeISO) === selectedDate)
        : liveUpcoming
  ).filter(matchesQuery);
  const dated = byDate(activeList);
  const filteredOutrights = query.trim()
    ? outrights.filter((o) =>
        o.title.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : outrights;
  const rowPriceSelection = React.useMemo<WorldCupRowPriceSelection>(
    () =>
      panelSel?.providerMode === "fixed"
        ? { mode: "fixed", provider: sel.selectedProvider }
        : { mode: "best" },
    [panelSel?.providerMode, sel.selectedProvider],
  );
  const venueRowPrices = useWorldCupVenueRowPrices({
    clusters: segment === "outrights" ? [] : activeList,
    marketType,
    selection: rowPriceSelection,
  });
  // The row shows Polymarket's price in "best" mode (and when Polymarket is the
  // fixed venue), so the live Polymarket CLOB book should win over the REST poll.
  const rowPreferLive =
    rowPriceSelection.mode === "best" ||
    (rowPriceSelection.mode === "fixed" &&
      rowPriceSelection.provider === "polymarket");

  if (isLoading) {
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
  if (clusters.length === 0) {
    // Distinguish a real load failure (transient, retrying) from a genuinely
    // empty fixture list, so a throttled fetch doesn't masquerade as "no games".
    return (
      <Box sx={{ py: 8, textAlign: "center" }}>
        <Typography sx={{ color: theme.palette.text.secondary }}>
          {isError
            ? "Couldn't load fixtures — retrying…"
            : "No World Cup fixtures available right now."}
        </Typography>
      </Box>
    );
  }

  return (
    // Full width — the trade page container supplies the horizontal padding,
    // so the view left-aligns with the tab bar like the All Markets table.
    <Box sx={{ py: 2 }}>
      {/* Points table + featured match (full width, above the two-column split) */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            md: "minmax(0, 2fr) minmax(0, 3fr)",
          },
          gap: 2,
          mb: 3,
          alignItems: { xs: "flex-start", md: "stretch" },
        }}
      >
        {Object.keys(standings).length > 0 && (
          <Box
            sx={{
              minWidth: 0,
              minHeight: 0,
              display: "flex",
              "& > *": { flex: 1 },
            }}
          >
            <PointsTable standings={pointsTable} />
          </Box>
        )}
        <Box sx={{ minWidth: 0, display: "flex", "& > *": { flex: 1 } }}>
          {featured ? (
            <FeaturedMatch
              cluster={featured.cluster}
              score={featured.score}
              liveCents={liveCents}
              onOpen={onCardClick}
            />
          ) : (
            <Hero nextISO={nextISO} onOpen={onCardClick} />
          )}
        </Box>
      </Box>

      {/* Segment pills + (odds/market dropdowns · search) */}
      <Box
        sx={{
          mb: 3,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
          flexWrap: "wrap",
        }}
      >
        <SegmentPills value={segment} onChange={setSegment} />
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            flexWrap: "wrap",
          }}
        >
          {segment !== "outrights" && (
            <>
              <OddsFormatDropdown />
              <MarketDropdown value={marketType} onChange={setMarketType} />
            </>
          )}
          <TextField
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search team or match"
            size="small"
            variant="outlined"
            sx={{
              // Match the right-rail trade panel width at desktop so the
              // search bar right-aligns with the panel below it.
              width: {
                xs: "100%",
                sm: "16rem",
                lg: "var(--trade-detail-right-rail-width)",
              },
              // Soft filled search control without an outline.
              "& .MuiOutlinedInput-root": {
                height: "2.25rem",
                fontSize: "var(--app-header-search-font-size)",
                borderRadius: "0.75rem",
                bgcolor:
                  theme.palette.mode === "dark"
                    ? "rgba(255,255,255,0.04)"
                    : "rgba(0,0,0,0.03)",
                "&:hover": { bgcolor: theme.palette.action.hover },
              },
              "& .MuiOutlinedInput-notchedOutline": {
                border: "none",
              },
              "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline":
                {
                  border: "none",
                },
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: "1.125rem", opacity: 0.7 }} />
                </InputAdornment>
              ),
            }}
          />
        </Box>
      </Box>

      {/* Two-column: list/table left, sticky trade panel right — the panel's
          top aligns with the table card. */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            lg:
              segment === "positions"
                ? "1fr"
                : "minmax(0,1fr) var(--trade-detail-right-rail-width)",
          },
          gap: "var(--trade-detail-panel-gap)",
          alignItems: "start",
        }}
      >
        {/* LEFT */}
        <Box sx={{ minWidth: 0 }}>
          {segment === "positions" ? (
            <WorldCupPositionsPanel clusters={clusters} />
          ) : segment === "outrights" ? (
            <OutrightsList
              outrights={filteredOutrights}
              onOpen={onOpenOutright}
            />
          ) : (
            <Box
              sx={{
                overflow: "visible",
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  mb: 2,
                }}
              >
                <PlayCircleIcon sx={{ fontSize: "1.5rem" }} />
                <Typography
                  sx={{
                    fontSize: "1.5rem",
                    fontWeight: 650,
                  }}
                >
                  {segment === "past"
                    ? "Past Matches"
                    : segment === "all"
                      ? "All Matches"
                      : "Live & Upcoming"}
                </Typography>
              </Box>
              {segment === "all" && (
                <DateRow
                  days={dayOptions}
                  value={selectedDate}
                  onChange={setSelectedDate}
                />
              )}

              {dated.length === 0 ? (
                <Box sx={{ py: 5, textAlign: "center" }}>
                  <Typography sx={{ color: theme.palette.text.secondary }}>
                    {segment === "past"
                      ? "No past matches yet."
                      : "No fixtures available."}
                  </Typography>
                </Box>
              ) : (
                dated.map(([key, list]) => (
                  <Box key={key}>
                    <Typography
                      sx={{
                        px: 2.5,
                        py: 1.25,
                        fontSize: "var(--app-table-body-font-size)",
                        fontWeight: 700,
                        color: theme.palette.text.secondary,
                      }}
                    >
                      {dateHeading(list[0]?.startTimeISO)}
                    </Typography>
                    {list.map((cluster) => (
                      <MatchRow
                        key={cluster.id}
                        cluster={cluster}
                        marketType={marketType}
                        liveCents={liveCents}
                        venueCents={venueRowPrices}
                        preferLive={rowPreferLive}
                        liveScore={scoreFor(cluster)}
                        onClick={() => onCardClick(cluster)}
                        onPrefetch={() => prefetchMatchDetail(cluster)}
                        selectedToken={panelSel?.token ?? null}
                        onSelectOutcome={(pick) =>
                          setPanelSel((current) => ({
                            ...pick,
                            providerMode: current?.providerMode ?? "best",
                          }))
                        }
                      />
                    ))}
                  </Box>
                ))
              )}
            </Box>
          )}
        </Box>

        {/* RIGHT: sticky trade panel bound to the chip-selected outcome.
            Hidden on the My Positions tab (table spans full width). */}
        <Box
          sx={{
            display: {
              xs: "none",
              lg: segment === "positions" ? "none" : "block",
            },
            position: { lg: "sticky" },
            top: { lg: "calc(var(--app-header-height, 72px) + 16px)" },
            maxHeight: {
              lg: "calc(100vh - var(--app-header-height, 72px) - 32px)",
            },
            overflowY: { lg: "auto" },
            scrollbarWidth: "none",
            "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          {panelSel && sel.eventModel ? (
            (() => {
              const em = sel.eventModel;
              const ps = panelSel;
              // Event-level venue set: every venue that has this match, not just
              // those pricing the selected outcome. `sel.visibleProviders` is
              // option-scoped, so a venue the compare matcher dropped on the
              // selected leg (e.g. Kalshi on "USA win") would vanish from the
              // picker. Union in every venue with an event key — mirrors the
              // detail view's `wcMatchVenues` — so it stays selectable.
              const wcVenues = Array.from(
                new Set<string>([
                  "polymarket",
                  ...sel.visibleProviders,
                  ...Object.keys(em.providerEventKeys ?? {}),
                ]),
              ) as typeof sel.visibleProviders;
              const away = ps.cluster.wcAway;
              const home = ps.cluster.wcHome;
              const isDraw = /\b(draw|tie)\b/i.test(ps.label);
              // Match the selected outcome back to its team for the flag (draw → "=").
              const team =
                ps.label === away?.name ||
                ps.label.startsWith(away?.name ?? " ")
                  ? away
                  : home;
              const headerMatchup =
                home?.name && away?.name
                  ? `${home.name} vs ${away.name}`
                  : undefined;
              return (
                <TradeOrderPanel
                  key={sel.tradePanelSelectionKey}
                  eventKey={panelEventKey}
                  market={sel.selectedMarket}
                  option={sel.selectedOption}
                  eventCategory={em.category}
                  eventTitle={em.title}
                  headerMatchup={headerMatchup}
                  headerOutcomeLabel={ps.label}
                  headerLogoUrl={isDraw ? null : (team?.logo ?? null)}
                  headerOutcomeIsDraw={isDraw}
                  provider={sel.effectiveProvider}
                  onProviderChange={(id) => {
                    sel.handleProviderChange(id);
                    setPanelSel((current) =>
                      current ? { ...current, providerMode: "fixed" } : current,
                    );
                    // Persist so the picked venue carries into the detail page.
                    useWorldCupVenueStore.getState().setVenue("fixed", id);
                  }}
                  providerSelectionMode={ps.providerMode}
                  bestProvider={liveBestProvider}
                  onProviderSelectionModeChange={(mode) => {
                    setPanelSel((current) =>
                      current ? { ...current, providerMode: mode } : current,
                    );
                    useWorldCupVenueStore
                      .getState()
                      .setVenue(
                        mode,
                        mode === "fixed" ? sel.effectiveProvider : null,
                      );
                  }}
                  side={sel.effectiveSide}
                  onSideChange={sel.setSelectedSide}
                  mode={sel.mode}
                  routeProvider={
                    sel.mode === "single" ? "polymarket" : undefined
                  }
                  visibleProviders={wcVenues}
                  resolvesAtISO={em.closesAtISO}
                  panelClassName="border-0 rounded-[10px] shadow-none"
                  wcStyle
                  amountPresetsOverride={[1, 5, 10, 100]}
                  compact
                />
              );
            })()
          ) : (
            <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
              <SolfaLoader size={56} />
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}

export default WorldCupView;
