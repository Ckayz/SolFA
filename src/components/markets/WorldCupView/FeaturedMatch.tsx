"use client";

import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import * as React from "react";
import { convertOdds } from "@/lib/markets/oddsFormat";
import { useOddsFormatStore } from "@/lib/markets/useOddsFormatStore";
import type { WorldCupFixtureCluster } from "@/lib/markets/worldCup";
import {
  DrawAvatar,
  TeamAvatar as TeamAvatarBase,
} from "../SportsbookView/TeamAvatar";
import {
  type ChartSeries,
  DRAW_COLOR,
  FIFA_GREEN,
  OutcomeProbChart,
  resolveSeriesColors,
  teamColor,
} from "./OutcomeProbChart";
import type { LiveCentsByToken } from "./useWorldCupLiveOdds";
import {
  type OutcomeHistoryPoint,
  useWorldCupOutcomeHistory,
} from "./useWorldCupOutcomeHistory";
import { phaseLabel, type WorldCupLiveScore } from "./useWorldCupScores";

// World Cup surfaces render raw flag artwork (no circle crop / backdrop).
const TeamAvatar = (props: React.ComponentProps<typeof TeamAvatarBase>) => (
  <TeamAvatarBase shape="flag" {...props} />
);

/** Re-render every `ms` so the countdown / kickoff state stays fresh. */
function useNow(ms: number): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

// ── Market widget (read-only; whole card click opens the detail page) ──────────

function PriceChip({
  label,
  cents,
  color,
  logo,
  isDraw,
  highlight,
  onClick,
}: {
  label: string;
  cents: number | null;
  color?: string | null;
  logo?: string | null;
  /** Render the neutral "=" draw avatar instead of a flag/initials. */
  isDraw?: boolean;
  highlight?: boolean;
  onClick?: () => void;
}) {
  const theme = useTheme();
  const textPrimary = theme.palette.text.primary;
  const { format } = useOddsFormatStore();
  const price =
    cents != null && Number.isFinite(cents)
      ? convertOdds(cents / 100, format)
      : "—";
  return (
    <Box
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      sx={{
        flex: 1,
        minWidth: 0,
        minHeight: "2.9rem",
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 1,
        borderRadius: "0.625rem",
        cursor: onClick ? "pointer" : "default",
        bgcolor: highlight
          ? alpha(textPrimary, 0.08)
          : alpha(textPrimary, 0.045),
        border: "none",
        transition: "background-color 0.14s ease",
        "&:hover": onClick
          ? {
              bgcolor: alpha(textPrimary, 0.075),
            }
          : undefined,
      }}
    >
      {isDraw ? (
        <DrawAvatar size={18} />
      ) : (
        logo !== undefined && (
          <TeamAvatar
            teamName={label}
            logoUrl={logo ?? null}
            color={color ?? null}
            size={18}
          />
        )
      )}
      <Typography
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: "var(--app-table-body-font-size)",
          fontWeight: 500,
          color: theme.palette.text.secondary,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          fontSize: "var(--app-table-header-font-size)",
          fontWeight: 650,
          color: textPrimary,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {price}
      </Typography>
    </Box>
  );
}

function MoneylineChoice({
  label,
  color,
  isDraw,
  onClick,
}: {
  label: string;
  color: string;
  isDraw?: boolean;
  onClick?: () => void;
}) {
  const theme = useTheme();
  const textPrimary = theme.palette.text.primary;
  const surface = isDraw
    ? alpha(theme.palette.text.primary, 0.045)
    : `linear-gradient(135deg, ${alpha(color, 0.3)} 0%, ${alpha(
        color,
        0.18,
      )} 100%)`;
  return (
    <Box
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      sx={{
        flex: isDraw ? 0.56 : 1,
        minWidth: 0,
        minHeight: "3.25rem",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 1.25,
        py: 1,
        borderRadius: "0.625rem",
        cursor: onClick ? "pointer" : "default",
        background: surface,
        transition: "background 0.14s ease, color 0.14s ease",
        "&:hover": onClick
          ? {
              background: isDraw
                ? alpha(theme.palette.text.primary, 0.065)
                : `linear-gradient(135deg, ${alpha(color, 0.36)} 0%, ${alpha(
                    color,
                    0.22,
                  )} 100%)`,
            }
          : undefined,
      }}
    >
      <Typography
        sx={{
          minWidth: 0,
          fontSize: "var(--app-table-header-font-size)",
          fontWeight: 650,
          color: textPrimary,
          overflow: "hidden",
          textAlign: "center",
          textShadow: "none",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {isDraw ? "DRAW" : label}
      </Typography>
    </Box>
  );
}

function MarketBlock({
  title,
  children,
  stepper,
}: {
  title: string;
  children: React.ReactNode;
  stepper?: { value: string; onPrev?: () => void; onNext?: () => void };
}) {
  const theme = useTheme();
  const arrowSx = (enabled: boolean) => ({
    display: "inline-flex",
    p: 0.25,
    borderRadius: "0.375rem",
    color: enabled ? theme.palette.text.secondary : theme.palette.text.disabled,
    cursor: enabled ? "pointer" : "default",
    "&:hover": enabled
      ? { bgcolor: alpha(theme.palette.text.primary, 0.08) }
      : undefined,
  });
  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mb: 0.5,
        }}
      >
        <Typography
          sx={{
            fontSize: "var(--app-table-secondary-font-size)",
            fontWeight: 600,
            letterSpacing: 0,
            textTransform: "uppercase",
            color: theme.palette.text.secondary,
          }}
        >
          {title}
        </Typography>
        {stepper && (
          <Box
            sx={{ display: "flex", alignItems: "center", gap: 0.25 }}
            onClick={(e) => e.stopPropagation()}
          >
            <Box
              component="span"
              sx={arrowSx(Boolean(stepper.onPrev))}
              onClick={stepper.onPrev}
            >
              <ChevronLeftIcon sx={{ fontSize: 16 }} />
            </Box>
            <Typography
              sx={{
                fontSize: "var(--app-table-header-font-size)",
                fontWeight: 650,
                color: theme.palette.text.primary,
                minWidth: "1.75rem",
                textAlign: "center",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {stepper.value}
            </Typography>
            <Box
              component="span"
              sx={arrowSx(Boolean(stepper.onNext))}
              onClick={stepper.onNext}
            >
              <ChevronRightIcon sx={{ fontSize: 16 }} />
            </Box>
          </Box>
        )}
      </Box>
      <Box sx={{ display: "flex", gap: 0.75 }}>{children}</Box>
    </Box>
  );
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

// ── Featured match panel ───────────────────────────────────────────────────────

export function FeaturedMatch({
  cluster,
  score,
  liveCents,
  onOpen,
}: {
  cluster: WorldCupFixtureCluster;
  score?: WorldCupLiveScore | null;
  liveCents?: LiveCentsByToken;
  /** Open the detail page; `sel` preselects that outcome's YES token. */
  onOpen?: (cluster: WorldCupFixtureCluster, sel?: string) => void;
}) {
  const theme = useTheme();
  const now = useNow(30_000);
  const pick = (token: string | null | undefined) => {
    if (onOpen) onOpen(cluster, token ?? undefined);
  };

  const outcomes = cluster.outcomesJson ?? [];
  const prices = cluster.outcomePricesJson ?? [];
  const tokens = cluster.outcomeTokenIds ?? [];
  const home = cluster.wcHome;
  const away = cluster.wcAway;
  const homeName = home?.name ?? outcomes[0] ?? "Home";
  const awayName = away?.name ?? outcomes[outcomes.length - 1] ?? "Away";

  // Resolve colour collisions (e.g. two green teams) — keep home, move away/draw.
  const [homeHex, drawHex, awayHex] = resolveSeriesColors([
    teamColor(home, "#0c6b39"),
    DRAW_COLOR,
    teamColor(away, FIFA_GREEN),
  ]);

  // Live cents (0..100) per token win over the REST snapshot probability.
  const centsFor = React.useCallback(
    (
      token: string | null | undefined,
      snapProb: number | null,
    ): number | null => {
      const live = token ? liveCents?.get(token) : undefined;
      if (live != null && Number.isFinite(live)) return live;
      return snapProb != null && Number.isFinite(snapProb)
        ? snapProb * 100
        : null;
    },
    [liveCents],
  );

  // Outcome-probability history — all 1X2 legs in ONE backend request.
  const homeToken = tokens[0] ?? null;
  const drawToken = outcomes.length >= 3 ? (tokens[1] ?? null) : null;
  const awayToken = tokens[outcomes.length - 1] ?? null;
  const { historyByToken } = useWorldCupOutcomeHistory({
    // tokens are Kalshi market tickers — the timeseries route reads kalshiIds
    kalshiIds: [homeToken, drawToken, awayToken],
  });
  const histFor = (token: string | null): OutcomeHistoryPoint[] =>
    token ? (historyByToken.get(token) ?? []) : [];

  const latestPct = (
    pts: OutcomeHistoryPoint[],
    token: string | null,
    snapProb: number | null,
  ): number | null => {
    if (pts.length) return pts[pts.length - 1].p * 100;
    return centsFor(token, snapProb);
  };

  const homePts = histFor(homeToken);
  const drawPts = histFor(drawToken);
  const awayPts = histFor(awayToken);

  const series: ChartSeries[] = [
    {
      key: "home",
      label: homeName,
      color: homeHex,
      points: homePts,
      latestPct: latestPct(homePts, homeToken, prices[0] ?? null),
    },
    ...(drawToken
      ? [
          {
            key: "draw",
            label: "Draw",
            color: drawHex,
            points: drawPts,
            latestPct: latestPct(drawPts, drawToken, prices[1] ?? null),
          },
        ]
      : []),
    {
      key: "away",
      label: awayName,
      color: awayHex,
      points: awayPts,
      latestPct: latestPct(
        awayPts,
        awayToken,
        prices[outcomes.length - 1] ?? null,
      ),
    },
  ];

  // ── State: kickoff / live ──
  const kickoffMs = cluster.startTimeISO
    ? Date.parse(cluster.startTimeISO)
    : Number.NaN;
  const isLive = score?.isLive ?? false;
  const hg = score?.homeGoals ?? 0;
  const ag = score?.awayGoals ?? 0;

  const countdown = (() => {
    if (!Number.isFinite(kickoffMs)) return null;
    const total = Math.max(0, Math.floor((kickoffMs - now) / 60_000));
    return {
      days: Math.floor(total / (60 * 24)),
      hours: Math.floor((total % (60 * 24)) / 60),
      minutes: total % 60,
    };
  })();

  const kickoffLabel = Number.isFinite(kickoffMs)
    ? new Date(kickoffMs).toLocaleString([], {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  // ── Spread / Total steppers ──
  const spreads = cluster.spreads ?? [];
  const totals = cluster.totals ?? [];
  const [spreadIdx, setSpreadIdx] = React.useState(0);
  const [totalIdx, setTotalIdx] = React.useState(0);
  const spread = spreads[Math.min(spreadIdx, spreads.length - 1)] ?? null;
  const total = totals[Math.min(totalIdx, totals.length - 1)] ?? null;

  const clickable = Boolean(onOpen);

  return (
    <Box
      onClick={onOpen ? () => onOpen(cluster) : undefined}
      sx={{
        position: "relative",
        flex: 4,
        minWidth: 0,
        display: "flex",
        borderRadius: "1rem",
        overflow: "hidden",
        minHeight: "11rem",
        color: theme.palette.text.primary,
        cursor: clickable ? "pointer" : "default",
        background:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.03)"
            : "rgba(0,0,0,0.018)",
      }}
    >
      <Box
        sx={{
          position: "relative",
          zIndex: 1,
          p: 2.25,
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header: home · center (kickoff / live score) · away */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              flex: 1,
              minWidth: 0,
            }}
          >
            <TeamAvatar
              teamName={homeName}
              logoUrl={home?.logo ?? null}
              color={home?.color ?? null}
              size={30}
            />
            <Typography
              sx={{
                fontSize: "var(--app-market-title-font-size)",
                fontWeight: 650,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {homeName}
            </Typography>
          </Box>

          <Box sx={{ textAlign: "center", px: 1, flexShrink: 0 }}>
            {isLive ? (
              <>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 0.5,
                    mb: 0.25,
                  }}
                >
                  <Box
                    sx={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      bgcolor: "#ff5a52",
                      animation: "wc-feat-dot 1.4s ease-in-out infinite",
                      "@keyframes wc-feat-dot": {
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
                    }}
                  >
                    {phaseLabel(
                      score?.statusSoccerId ?? null,
                      score?.minute ?? null,
                    )}
                  </Typography>
                </Box>
                <Typography
                  sx={{
                    fontSize: "1.625rem",
                    fontWeight: 650,
                    lineHeight: 1,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {hg} – {ag}
                </Typography>
              </>
            ) : (
              <Typography
                sx={{
                  fontSize: "var(--app-table-body-font-size)",
                  fontWeight: 600,
                  color: theme.palette.text.secondary,
                }}
              >
                {kickoffLabel}
              </Typography>
            )}
          </Box>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 1,
              flex: 1,
              minWidth: 0,
            }}
          >
            <Typography
              sx={{
                fontSize: "var(--app-market-title-font-size)",
                fontWeight: 650,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                textAlign: "right",
              }}
            >
              {awayName}
            </Typography>
            <TeamAvatar
              teamName={awayName}
              logoUrl={away?.logo ?? null}
              color={away?.color ?? null}
              size={30}
            />
          </Box>
        </Box>

        {/* Countdown (pre-match only) */}
        {!isLive && countdown && (
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              gap: 2,
              mt: 1,
              mb: 0.5,
            }}
          >
            {(
              [
                [countdown.days, "Days"],
                [countdown.hours, "Hours"],
                [countdown.minutes, "Minutes"],
              ] as const
            ).map(([v, l]) => (
              <Box key={l} sx={{ textAlign: "center" }}>
                <Typography
                  sx={{
                    fontSize: "var(--app-market-title-font-size)",
                    fontWeight: 650,
                    lineHeight: 1,
                  }}
                >
                  {v}
                </Typography>
                <Typography
                  sx={{
                    fontSize: "var(--app-table-secondary-font-size)",
                    color: theme.palette.text.secondary,
                  }}
                >
                  {l}
                </Typography>
              </Box>
            ))}
          </Box>
        )}

        {/* Body: markets (left) + probability chart (right) — grows to fill the
            card so the bottom isn't left empty when stretched. */}
        <Box
          sx={{
            flex: 1,
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: "stretch",
            gap: 2,
            mt: 0.75,
          }}
        >
          {/* Markets — centred as a group with comfortable spacing (fills the
              height without the awkward far-apart gaps of space-between). */}
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              justifyContent: "flex-start",
              gap: 2.25,
              pt: { xs: 0, sm: 0.5 },
            }}
          >
            <MarketBlock title="Moneyline">
              <MoneylineChoice
                label={homeName}
                color={homeHex}
                onClick={() => pick(homeToken)}
              />
              {drawToken && (
                <MoneylineChoice
                  label="Draw"
                  color={drawHex}
                  isDraw
                  onClick={() => pick(drawToken)}
                />
              )}
              <MoneylineChoice
                label={awayName}
                color={awayHex}
                onClick={() => pick(awayToken)}
              />
            </MarketBlock>

            {spread && (
              <MarketBlock
                title="Spread"
                stepper={{
                  value: signed(spread.line),
                  onPrev:
                    spreadIdx > 0
                      ? () => setSpreadIdx((i) => Math.max(0, i - 1))
                      : undefined,
                  onNext:
                    spreadIdx < spreads.length - 1
                      ? () =>
                          setSpreadIdx((i) =>
                            Math.min(spreads.length - 1, i + 1),
                          )
                      : undefined,
                }}
              >
                <PriceChip
                  label={`${home?.abbreviation ?? homeName} ${signed(spread.line)}`}
                  cents={centsFor(spread.homeToken, spread.homeProb)}
                  onClick={() => pick(spread.homeToken)}
                />
                <PriceChip
                  label={`${away?.abbreviation ?? awayName} ${signed(-spread.line)}`}
                  cents={centsFor(spread.awayToken, spread.awayProb)}
                  onClick={() => pick(spread.awayToken)}
                />
              </MarketBlock>
            )}

            {total && (
              <MarketBlock
                title="Total"
                stepper={{
                  value: `${total.line}`,
                  onPrev:
                    totalIdx > 0
                      ? () => setTotalIdx((i) => Math.max(0, i - 1))
                      : undefined,
                  onNext:
                    totalIdx < totals.length - 1
                      ? () =>
                          setTotalIdx((i) => Math.min(totals.length - 1, i + 1))
                      : undefined,
                }}
              >
                <PriceChip
                  label={`Over ${total.line}`}
                  cents={centsFor(total.overToken, total.overProb)}
                  onClick={() => pick(total.overToken)}
                />
                <PriceChip
                  label={`Under ${total.line}`}
                  cents={centsFor(total.underToken, total.underProb)}
                  onClick={() => pick(total.underToken)}
                />
              </MarketBlock>
            )}
          </Box>

          {/* Probability chart — vertically centred in the grown body. */}
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              alignItems: "center",
            }}
          >
            <OutcomeProbChart series={series} />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
