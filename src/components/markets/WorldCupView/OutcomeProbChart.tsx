"use client";

import { Box, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import * as React from "react";
import type { WorldCupTeam } from "@/lib/markets/worldCup";
import type { OutcomeHistoryPoint } from "./useWorldCupOutcomeHistory";

export const DRAW_COLOR = "#9aa3ad";
export const FIFA_GREEN = "#1f9d55";

/** A team's primary colour as a usable CSS hex; falls back when missing/invalid. */
export function teamColor(
  t: WorldCupTeam | null | undefined,
  fallback: string,
): string {
  const raw = t?.color?.trim();
  if (raw && /^#?[0-9a-f]{3,8}$/i.test(raw)) {
    return raw.startsWith("#") ? raw : `#${raw}`;
  }
  return fallback;
}

// Distinct fallback palette for resolving outcome-colour collisions (legible on a
// dark bg; deliberately no greens, which clash with common kit colours).
const COLLISION_PALETTE = [
  "#4f8cff",
  "#f59e0b",
  "#e25bd0",
  "#22d3ee",
  "#a855f7",
  "#eab308",
];
const MIN_COLOR_DIST = 70;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = Number.parseInt(
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h,
    16,
  );
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Weighted-RGB distance (eye is most sensitive to green) — enough to catch two
// near-identical kit colours (e.g. two green national teams).
function colorDist(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.sqrt(
    2 * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + 3 * (b1 - b2) ** 2,
  );
}

/** Lighten (f>1) or darken (f<1) a hex colour, preserving its hue. */
function shade(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  const to2 = (v: number) => clamp(v).toString(16).padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

/**
 * Keep every series on its REAL team colour; only when two are near-identical,
 * nudge the colliding one to a lighter/darker shade of the SAME colour so the
 * lines stay distinguishable while still reading as that team. Unrelated palette
 * colours are a last resort (when no shade separates enough). Order = priority —
 * earlier colours are kept (home keeps its kit colour, the colliding away moves).
 */
export function resolveSeriesColors(colors: string[]): string[] {
  const out: string[] = [];
  for (const c of colors) {
    let col = c;
    if (out.some((o) => colorDist(o, col) < MIN_COLOR_DIST)) {
      const shades = [0.55, 1.6, 0.4, 2.1, 0.7, 1.35].map((f) => shade(c, f));
      col =
        shades.find((p) =>
          out.every((o) => colorDist(o, p) >= MIN_COLOR_DIST),
        ) ??
        COLLISION_PALETTE.find((p) =>
          out.every((o) => colorDist(o, p) >= MIN_COLOR_DIST),
        ) ??
        col;
    }
    out.push(col);
  }
  return out;
}

// ── Probability graph (custom SVG, no charting dep) ────────────────────────────

export type ChartSeries = {
  key: string;
  label: string;
  color: string;
  points: OutcomeHistoryPoint[];
  latestPct: number | null;
};

const CHART_W = 600;
const CHART_H = 208;
const CHART_PAD_Y = 12;
const GRID = [0, 0.25, 0.5, 0.75, 1] as const;

/** Linear-interpolate a series' probability (0..1) at time `t`. */
function probAt(points: OutcomeHistoryPoint[], t: number): number | null {
  if (!points.length) return null;
  if (t <= points[0].t) return points[0].p;
  const last = points[points.length - 1];
  if (t >= last.t) return last.p;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (b.t >= t) {
      const a = points[i - 1];
      const span = b.t - a.t || 1;
      return a.p + (b.p - a.p) * ((t - a.t) / span);
    }
  }
  return last.p;
}

/**
 * Polymarket-style multi-line probability chart: one team-coloured line per
 * 1X2 outcome, each ending in a dot with a big NN% + name label in a right
 * gutter, faint % gridlines, and time ticks along the bottom. The current
 * moneyline % always shows (from `latestPct`) even when there's no price
 * history to draw a line yet. Hovering the plot reveals a crosshair + tooltip
 * reading every outcome's probability at that moment (like the trade chart).
 */
export function OutcomeProbChart({ series }: { series: ChartSeries[] }) {
  const theme = useTheme();
  const guideColor = alpha(theme.palette.text.primary, 0.13);
  const mutedColor = alpha(theme.palette.text.primary, 0.55);
  const subtleColor = alpha(theme.palette.text.primary, 0.4);
  const chipBg = alpha(theme.palette.background.paper, 0.92);
  const chipBorder = alpha(theme.palette.text.primary, 0.14);
  const allPoints = series.flatMap((s) => s.points);
  const ts = allPoints.map((p) => p.t).filter((t) => Number.isFinite(t));
  const minT = ts.length ? Math.min(...ts) : 0;
  const maxT = ts.length ? Math.max(...ts) : 0;
  const span = maxT - minT;
  const hasLines = series.some((s) => s.points.length >= 2) && span > 0;

  const xFor = (t: number) =>
    span > 0 ? ((t - minT) / span) * CHART_W : CHART_W;
  // p is a 0..1 probability → map to the 0..100% vertical scale.
  const yFor = (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    return CHART_H - CHART_PAD_Y - clamped * (CHART_H - 2 * CHART_PAD_Y);
  };
  const topPctOf = (pct: number) => (yFor(pct / 100) / CHART_H) * 100;
  const pathD = (pts: OutcomeHistoryPoint[]) =>
    pts
      .map(
        (p, i) =>
          `${i === 0 ? "M" : "L"}${xFor(p.t).toFixed(2)},${yFor(p.p).toFixed(2)}`,
      )
      .join(" ");

  // Date for multi-day spans (price history can run for months), time otherwise.
  const wideSpan = span > 2 * 24 * 60 * 60 * 1000;
  const timeFmt = (t: number) =>
    wideSpan
      ? new Date(t).toLocaleDateString([], { month: "short", day: "numeric" })
      : new Date(t).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        });
  const tooltipTimeFmt = (t: number) =>
    new Date(t).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  // ── Hover crosshair + tooltip ──
  const plotRef = React.useRef<HTMLDivElement | null>(null);
  const [hoverFrac, setHoverFrac] = React.useState<number | null>(null);

  const handleMove = (clientX: number) => {
    const el = plotRef.current;
    if (!el || !hasLines) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    setHoverFrac(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)));
  };

  const hoverT = hoverFrac != null ? minT + hoverFrac * span : null;

  // Gutter labels show the LATEST (stable) value at each line's end. The live
  // hover readout rides the cursor instead (see hover dots below).
  const labelled = series
    .map((s) => ({ s, pct: s.latestPct }))
    .filter((r): r is { s: ChartSeries; pct: number } => r.pct != null)
    .sort((a, b) => b.pct - a.pct);

  // De-collide stacked labels by a min vertical gap, shifting the stack up on
  // overflow. Used by the beside-the-dot hover readout below.
  const LABEL_GAP = 40;
  const layout = (
    rows: Array<{ s: ChartSeries; pct: number }>,
    bounds: { top: number; bottom: number } = { top: 32, bottom: 22 },
  ) => {
    const items = rows
      .map(({ s, pct }) => ({
        s,
        pct,
        y: Math.max(
          bounds.top,
          Math.min(CHART_H - bounds.bottom, yFor(pct / 100)),
        ),
      }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i++) {
      if (items[i].y - items[i - 1].y < LABEL_GAP) {
        items[i].y = items[i - 1].y + LABEL_GAP;
      }
    }
    const overflow = items.length
      ? items[items.length - 1].y - (CHART_H - bounds.bottom)
      : 0;
    if (overflow > 0) for (const it of items) it.y -= overflow;
    return items;
  };
  const labelLayout = layout(labelled, { top: 58, bottom: 22 });

  const hoverRows =
    hoverT != null
      ? series
          .filter((s) => s.points.length >= 2)
          .map((s) => ({ s, p: probAt(s.points, hoverT) }))
          .filter((r): r is { s: ChartSeries; p: number } => r.p != null)
          .sort((a, b) => b.p - a.p)
      : [];
  // Beside-the-dot hover labels: start at each dot's height, then de-collide so
  // two close labels never overlap (the dot stays on its line; only the label
  // nudges). `y` is the % number's vertical centre (px).
  const hoverLabels = layout(
    hoverRows.map(({ s, p }) => ({ s, pct: p * 100 })),
  );
  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Box sx={{ display: "flex", height: CHART_H }}>
        {/* Plot */}
        <Box
          ref={plotRef}
          onPointerMove={(e) => handleMove(e.clientX)}
          onPointerLeave={() => setHoverFrac(null)}
          sx={{
            flex: 1,
            minWidth: 0,
            position: "relative",
            cursor: hasLines ? "crosshair" : "default",
            touchAction: "pan-y",
          }}
        >
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            preserveAspectRatio="none"
            width="100%"
            height={CHART_H}
            style={{ display: "block" }}
            role="img"
            aria-label="Outcome probability over time"
          >
            {GRID.map((g) => (
              <line
                key={g}
                x1={0}
                x2={CHART_W}
                y1={yFor(g)}
                y2={yFor(g)}
                stroke={guideColor}
                strokeWidth={1}
                strokeDasharray={g === 0 || g === 1 ? undefined : "2 4"}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {series.map((s) => {
              if (s.points.length < 2) return null;
              const stroke = {
                fill: "none" as const,
                strokeWidth: 2.5,
                strokeLinejoin: "round" as const,
                strokeLinecap: "round" as const,
                vectorEffect: "non-scaling-stroke" as const,
              };
              // No hover → one coloured line. Hover → colour up to the cursor,
              // grey the part to its right (scrub readout, like the trade chart).
              if (hoverT == null) {
                return (
                  <path
                    key={s.key}
                    d={pathD(s.points)}
                    stroke={s.color}
                    {...stroke}
                  />
                );
              }
              const cross = {
                t: hoverT,
                p: probAt(s.points, hoverT) ?? s.points[0].p,
              };
              const left = [...s.points.filter((p) => p.t <= hoverT), cross];
              const right = [cross, ...s.points.filter((p) => p.t > hoverT)];
              return (
                <g key={s.key}>
                  <path
                    d={pathD(right)}
                    stroke={alpha(theme.palette.text.primary, 0.2)}
                    {...stroke}
                  />
                  <path d={pathD(left)} stroke={s.color} {...stroke} />
                </g>
              );
            })}
          </svg>

          {/* Hover: a vertical rule, a dot on each line at the cursor, and the
              big name + % labels relocated to ride the cursor (same labels as
              the idle gutter — they move here, no second set). */}
          {hoverFrac != null && hoverT != null && hoverRows.length > 0 && (
            <>
              <Box
                sx={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${hoverFrac * 100}%`,
                  width: "1px",
                  bgcolor: alpha(theme.palette.text.primary, 0.35),
                  pointerEvents: "none",
                }}
              />
              {hoverRows.map(({ s, p }) => (
                <Box
                  key={s.key}
                  sx={{
                    position: "absolute",
                    left: `${hoverFrac * 100}%`,
                    top: `${topPctOf(p * 100)}%`,
                    transform: "translate(-50%, -50%)",
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    bgcolor: s.color,
                    boxShadow: `0 0 0 4px ${s.color}33`,
                    pointerEvents: "none",
                    zIndex: 2,
                  }}
                />
              ))}
              {/* NN% labels ride just to the RIGHT of the dots, travelling with
                  the cursor. Positioned at the dot height, then de-collided so two
                  close labels nudge apart instead of overlapping (dots stay on
                  their lines). */}
              {hoverLabels.map(({ s, y, pct }) => (
                <Box
                  key={`lbl-${s.key}`}
                  sx={{
                    position: "absolute",
                    left: `${hoverFrac * 100}%`,
                    top: `${y}px`,
                    transform: "translate(12px, -50%)",
                    pointerEvents: "none",
                    whiteSpace: "nowrap",
                    zIndex: 3,
                  }}
                >
                  <Typography
                    sx={{
                      position: "absolute",
                      bottom: "calc(100% + 1px)",
                      left: 0,
                      fontSize: "var(--app-table-secondary-font-size)",
                      fontWeight: 600,
                      color: theme.palette.text.primary,
                      lineHeight: 1.1,
                      whiteSpace: "nowrap",
                      textShadow:
                        theme.palette.mode === "dark"
                          ? "0 1px 4px rgba(0,0,0,0.75)"
                          : "none",
                    }}
                  >
                    {s.label}
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: "var(--app-market-title-font-size)",
                      fontWeight: 650,
                      color: s.color,
                      lineHeight: 1,
                      fontVariantNumeric: "tabular-nums",
                      textShadow:
                        theme.palette.mode === "dark"
                          ? "0 1px 6px rgba(0,0,0,0.6)"
                          : "none",
                    }}
                  >
                    {Math.round(pct)}%
                  </Typography>
                </Box>
              ))}
              {/* Small time chip — always to the LEFT of the crosshair. Anchor
                  its right edge 6px left of the cursor; clamp so it can't slide
                  off the plot's left edge near the start. */}
              <Box
                sx={{
                  position: "absolute",
                  top: 2,
                  right: `calc(${(1 - hoverFrac) * 100}% + 6px)`,
                  maxWidth: `calc(${hoverFrac * 100}% - 6px)`,
                  px: 0.75,
                  py: 0.25,
                  borderRadius: "0.375rem",
                  bgcolor: chipBg,
                  border: `1px solid ${chipBorder}`,
                  pointerEvents: "none",
                  zIndex: 3,
                }}
              >
                <Typography
                  sx={{
                    fontSize: "var(--app-table-secondary-font-size)",
                    color: theme.palette.text.secondary,
                    whiteSpace: "nowrap",
                  }}
                >
                  {tooltipTimeFmt(hoverT)}
                </Typography>
              </Box>
            </>
          )}

          {/* End-of-line dots at the plot's right edge (idle only — the dot
              rides the cursor while hovering). */}
          {hoverFrac == null &&
            labelled.map(({ s, pct }) => (
              <Box
                key={s.key}
                sx={{
                  position: "absolute",
                  right: 0,
                  top: `${topPctOf(pct)}%`,
                  transform: "translate(50%, -50%)",
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  bgcolor: s.color,
                  boxShadow: `0 0 0 4px ${s.color}33`,
                  pointerEvents: "none",
                }}
              />
            ))}
        </Box>

        {/* Right gutter: faint % axis on the far edge. */}
        <Box sx={{ position: "relative", width: 76, flexShrink: 0, ml: 2 }}>
          {GRID.map((g) => (
            <Typography
              key={g}
              sx={{
                position: "absolute",
                right: 0,
                top: `${topPctOf(g * 100)}%`,
                transform: "translateY(-50%)",
                fontSize: "0.5625rem",
                color: subtleColor,
                fontVariantNumeric: "tabular-nums",
                pointerEvents: "none",
              }}
            >
              {g * 100}%
            </Typography>
          ))}
          {/* Resting per-series end labels (team + latest %); hidden while
              hovering — the live readout rides the cursor instead. */}
          {hoverFrac == null &&
            labelLayout.map(({ s, y, pct }) => (
              <Box
                key={s.key}
                sx={{
                  position: "absolute",
                  left: 0,
                  top: `${y}px`,
                  transform: "translateY(-50%)",
                  width: 56,
                  pointerEvents: "none",
                }}
              >
                <Typography
                  sx={{
                    position: "absolute",
                    bottom: "calc(100% + 1px)",
                    left: 0,
                    width: "100%",
                    fontSize: "var(--app-table-secondary-font-size)",
                    fontWeight: 600,
                    color: theme.palette.text.secondary,
                    lineHeight: 1.1,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {s.label}
                </Typography>
                <Typography
                  sx={{
                    fontSize: "var(--app-market-title-font-size)",
                    fontWeight: 650,
                    color: s.color,
                    lineHeight: 1,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {Math.round(pct)}%
                </Typography>
              </Box>
            ))}
        </Box>
      </Box>

      {/* X-axis: time ticks when there are lines, else a live-odds caption. */}
      <Box
        sx={{
          display: "flex",
          justifyContent: hasLines ? "space-between" : "center",
          mt: 0.5,
          pr: "80px",
        }}
      >
        {hasLines ? (
          [minT, minT + span / 2, maxT].map((t, i) => (
            <Typography
              key={i}
              sx={{
                fontSize: "var(--app-table-secondary-font-size)",
                color: mutedColor,
              }}
            >
              {timeFmt(t)}
            </Typography>
          ))
        ) : (
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              color: mutedColor,
            }}
          >
            Live odds · history fills in as the market trades
          </Typography>
        )}
      </Box>
    </Box>
  );
}
