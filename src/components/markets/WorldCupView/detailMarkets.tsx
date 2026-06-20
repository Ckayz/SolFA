"use client";

import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import * as React from "react";

import type {
  MarketProvider,
  ProviderInstrumentId,
} from "@/features/trade/model";
import { convertOdds } from "@/lib/markets/oddsFormat";
import { useOddsFormatStore } from "@/lib/markets/useOddsFormatStore";
import { TeamAvatar as TeamAvatarBase } from "../SportsbookView/TeamAvatar";
import { RowMarketDepth } from "./marketDepth";

// World Cup surfaces render raw flag artwork (no circle crop / backdrop).
const TeamAvatar = (props: React.ComponentProps<typeof TeamAvatarBase>) => (
  <TeamAvatarBase shape="flag" {...props} />
);

// Teal used for the winning-outcome highlight (matches the stats colors).
const WON_COLOR = "#2dd4bf";

/** One outcome row inside a MarketCard — display + trade + depth identities. */
export type WcOutcomeRow = {
  label: string;
  /** Trade-panel binding (null until the engine's event model loads). */
  marketKey: string | null;
  optionKey: string | null;
  /** Live cents from the event model (preferred over snapProb). */
  cents: number | null;
  /** REST snapshot probability (0..1) — fallback before the model loads. */
  snapProb?: number | null;
  /** Country flag for rows that show one (outrights). */
  logo?: string | null;
  /** 1X2-style tag chip (moneyline / halftime-result rows). */
  tag?: string;
  /** Which fixture team this outcome belongs to (null = neutral, e.g. O/U, BTTS). */
  teamSide?: "home" | "away" | null;
  /** True when this outcome won (finished match). */
  won?: boolean;
  /** False when the active venue doesn't offer this outcome (row hidden). */
  available?: boolean;
  /** Polymarket YES token id — keys the inline market-depth dropdown. */
  token: string | null;
  /** Polymarket conditionId — feeds holders/traders in the dropdown. */
  conditionId: string | null;
  /** Per-venue instruments used by the inline depth dropdown. */
  providerIds: Partial<Record<MarketProvider, ProviderInstrumentId>>;
};

// ── Tab bar ──

export type MarketTab<K extends string = string> = { key: K; label: string };

export function MarketTabBar<K extends string>({
  tabs,
  value,
  onChange,
  rightSlot,
}: {
  tabs: MarketTab<K>[];
  value: K;
  onChange: (key: K) => void;
  /** Optional right-aligned content (e.g. odds-format dropdown), same row. */
  rightSlot?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Box
      sx={{
        display: "flex",
        gap: 0.5,
        overflowX: "auto",
        mb: 1.5,
        scrollbarWidth: "none",
        "&::-webkit-scrollbar": { display: "none" },
      }}
    >
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          // Red filter-pill design (matches the markets-page "All Markets" pill).
          <Box
            component="button"
            key={t.key}
            onClick={() => onChange(t.key)}
            sx={{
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
            }}
          >
            {t.label}
          </Box>
        );
      })}
      {rightSlot ? (
        <Box
          sx={{
            ml: "auto",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
          }}
        >
          {rightSlot}
        </Box>
      ) : null}
    </Box>
  );
}

// ── Line picker (‹ 0.5 1.5 ●2.5 3.5 ›) ──

export function LinePicker({
  lines,
  value,
  onChange,
}: {
  lines: number[];
  value: number;
  onChange: (line: number) => void;
}) {
  const theme = useTheme();
  const idx = lines.indexOf(value);
  const step = (delta: number) => {
    const next = lines[idx + delta];
    if (next != null) onChange(next);
  };
  const arrow = (dir: -1 | 1, disabled: boolean) => (
    <Box
      component="button"
      onClick={() => step(dir)}
      disabled={disabled}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 26,
        height: 26,
        borderRadius: "0.375rem",
        border: "none",
        cursor: disabled ? "default" : "pointer",
        bgcolor: "transparent",
        color: disabled
          ? theme.palette.text.disabled
          : theme.palette.text.secondary,
        "&:hover": disabled ? undefined : { color: theme.palette.text.primary },
      }}
    >
      {dir === -1 ? (
        <ChevronLeftIcon fontSize="small" />
      ) : (
        <ChevronRightIcon fontSize="small" />
      )}
    </Box>
  );
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 0.5,
        px: 1.5,
        py: 0.75,
      }}
    >
      {arrow(-1, idx <= 0)}
      <Box
        sx={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 0.5,
          overflowX: "auto",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        {lines.map((l) => {
          const on = l === value;
          return (
            <Box
              component="button"
              key={l}
              onClick={() => onChange(l)}
              sx={{
                flexShrink: 0,
                px: 1.25,
                py: 0.375,
                borderRadius: "0.5rem",
                border: "none",
                cursor: "pointer",
                fontSize: on ? "0.9375rem" : "0.8125rem",
                fontWeight: on ? 900 : 600,
                fontVariantNumeric: "tabular-nums",
                bgcolor: "transparent",
                color: on
                  ? theme.palette.text.primary
                  : theme.palette.text.disabled,
                "&:hover": { color: theme.palette.text.primary },
              }}
            >
              {l}
            </Box>
          );
        })}
      </Box>
      {arrow(1, idx < 0 || idx >= lines.length - 1)}
    </Box>
  );
}

// ── Market card (outcome rows + optional line picker + inline depth) ──

export function MarketCard({
  title,
  rows: allRows,
  linePicker,
  finished,
  selectedKey,
  openDepthToken,
  selectedProvider,
  onRowClick,
  onPriceClick,
  homeColor,
  awayColor,
  keepUnpriced = false,
}: {
  title: string;
  rows: WcOutcomeRow[];
  linePicker?: {
    lines: number[];
    value: number;
    onChange: (line: number) => void;
  };
  finished: boolean;
  /** Keep markets visible even when no venue prices them yet (WC companions). */
  keepUnpriced?: boolean;
  /** `${marketKey}:${optionKey}` of the trade panel's current selection. */
  selectedKey: string | null;
  /** Token whose Order Book / Holders / Traders dropdown is open. */
  openDepthToken: string | null;
  /** Venue selected in the right trade panel. */
  selectedProvider: MarketProvider;
  /** Row / empty-space click — binds the trade panel + toggles the order book. */
  onRowClick: (row: WcOutcomeRow) => void;
  /** Price-cell click — binds the trade panel only (no order book dropdown). */
  onPriceClick?: (row: WcOutcomeRow) => void;
  /** Team flag colors — selected row tints by the outcome's team. */
  homeColor?: string | null;
  awayColor?: string | null;
}) {
  const theme = useTheme();
  const oddsFormat = useOddsFormatStore((s) => s.format);
  const surface =
    theme.palette.mode === "dark"
      ? "rgba(255,255,255,0.03)"
      : "rgba(0,0,0,0.02)";
  // Normally hide outcomes the active venue doesn't price (available === false).
  // WC companion markets (exact-score / corners / halftime) pass `keepUnpriced` so
  // the market list stays visible before Polymarket seeds prices pre-tournament.
  const rows = keepUnpriced
    ? allRows
    : allRows.filter((r) => r.available !== false);
  if (rows.length === 0) return null;
  // Dim losers only when at least one row actually won (result is knowable).
  const anyWon = rows.some((r) => r.won);
  // Display price: a live venue quote wins; otherwise the Gamma snapshot mid (what
  // Polymarket itself shows). For WC companion markets (keepUnpriced) an exactly
  // 0/1 snapshot is an unseeded placeholder → no price yet.
  const priceCentsOf = (r: WcOutcomeRow): number | null => {
    if (r.cents != null && Number.isFinite(r.cents)) return r.cents;
    if (r.snapProb == null || !Number.isFinite(r.snapProb)) return null;
    if (keepUnpriced && (r.snapProb <= 0 || r.snapProb >= 1)) return null;
    return r.snapProb * 100;
  };
  const anyPriced = rows.some((r) => priceCentsOf(r) != null);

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
          justifyContent: "space-between",
          px: 2,
          py: 1.5,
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
        {keepUnpriced && !anyPriced && (
          <Typography
            sx={{
              fontSize: "var(--app-table-secondary-font-size)",
              fontWeight: 600,
              color: theme.palette.text.disabled,
            }}
          >
            Awaiting prices
          </Typography>
        )}
      </Box>
      {rows.map((r, i) => {
        const selected =
          !!r.marketKey && `${r.marketKey}:${r.optionKey}` === selectedKey;
        const accent =
          r.teamSide === "home"
            ? homeColor
            : r.teamSide === "away"
              ? awayColor
              : null;
        // Selected-row highlight color: team flag color, else the app accent.
        const selBg = accent?.startsWith("#")
          ? accent
          : theme.palette.primary.main;
        const displayCents = priceCentsOf(r);
        const display =
          displayCents != null
            ? convertOdds(displayCents / 100, oddsFormat)
            : "—";
        // Snapshot rows can render before the trade model hydrates. They become
        // interactive only once the model provides market/option keys.
        const clickable =
          !finished &&
          !!r.token &&
          !!r.marketKey &&
          !!r.optionKey &&
          displayCents != null;
        const depthOpen = !!r.token && r.token === openDepthToken;
        return (
          <React.Fragment key={r.token ?? `${r.label}:${i}`}>
            <Box
              onClick={clickable ? () => onRowClick(r) : undefined}
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                px: 2,
                py: 1.75,
                cursor: clickable ? "pointer" : "default",
                opacity: finished && anyWon && !r.won ? 0.55 : 1,
                // Left accent bar so the resolved winner reads at a glance.
                borderLeft: r.won
                  ? `4px solid ${WON_COLOR}`
                  : "4px solid transparent",
                bgcolor: r.won
                  ? theme.palette.mode === "light"
                    ? `${WON_COLOR}73`
                    : `${WON_COLOR}30`
                  : selected
                    ? `${selBg}1f`
                    : surface,
                "&:hover":
                  clickable && !selected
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
              {/* Price cell binds the trade panel only — stopPropagation keeps
                  it from also toggling the order book (that's the row's job). */}
              <Box
                onClick={
                  clickable && onPriceClick
                    ? (event) => {
                        event.stopPropagation();
                        onPriceClick(r);
                      }
                    : undefined
                }
                sx={{
                  minWidth: "5rem",
                  textAlign: "center",
                  cursor: clickable ? "pointer" : "default",
                  px: 1.5,
                  py: 1,
                  borderRadius: "0.5rem",
                  fontWeight: 650,
                  fontVariantNumeric: "tabular-nums",
                  transition: "background-color 0.15s ease, color 0.15s ease",
                  // Selected: filled in the outcome colour with inverted text.
                  color: selected ? "#fff" : theme.palette.primary.main,
                  bgcolor: selected
                    ? selBg
                    : theme.palette.mode === "dark"
                      ? "rgba(0,0,0,0.35)"
                      : "rgba(0,0,0,0.04)",
                }}
              >
                {display}
              </Box>
            </Box>
            {depthOpen && r.token && (
              <RowMarketDepth
                provider={selectedProvider}
                providerIds={r.providerIds}
              />
            )}
          </React.Fragment>
        );
      })}
      {linePicker && linePicker.lines.length > 1 && (
        <LinePicker
          lines={linePicker.lines}
          value={linePicker.value}
          onChange={linePicker.onChange}
        />
      )}
    </Box>
  );
}
