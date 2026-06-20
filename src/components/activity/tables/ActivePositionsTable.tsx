"use client";

// TODO(solfa): Minimal positions table. The full predictefy ActivePositionsTable
// renders claim/redeem flows + provider badges. The World Cup positions panels
// only need the `ActivePositionRow` type and a renderable table. Phase D should
// replace this with the real Kalshi/dflow positions table.

import { Box, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import type { TradeSelectionSide } from "@/domain/markets-v2/types";

export type ActivePositionRow = {
  conditionId?: string;
  eventId?: string | number;
  eventSlug?: string;
  marketId?: string | number;
  title?: string;
  marketTitle?: string;
  outcome?: string;
  provider?: string;
  size?: number;
  avgPrice?: number;
  initialValue?: number;
  currentValue?: number;
  cashPnl?: number;
  percentPnl?: number;
  curPrice?: number;
  endDate?: string | null;
  icon?: string | null;
  image?: string | null;
  claim?: {
    isClaimable?: boolean;
    conditionId?: string | null;
  };
  claimable?: boolean;
  redeemable?: boolean;
  claimStatus?: number | string | null;
  resolutionState?: "active" | "settling" | "claimable" | "claimed" | null;
  settlementMint?: string | null;
  outcomeAmountRaw?: string | null;
  negativeRisk?: boolean;
  outcomeIndex?: number | string | null;
  quoteToken?: string;
  outcomeSide?: TradeSelectionSide;
};

type Props = {
  rows: ActivePositionRow[];
  onRowClick?: (row: ActivePositionRow) => void;
  onSellClick?: (row: ActivePositionRow) => void;
  onClaimClick?: (row: ActivePositionRow) => void;
  claimingKey?: string | null;
  pendingClaimKeys?: ReadonlySet<string>;
  readonly?: boolean;
  noBorder?: boolean;
  stickyHeader?: boolean;
  tableMaxHeight?: number | string;
  showHeader?: boolean;
  headerVariant?: "default" | "compact" | string;
  variant?: "default" | string;
  getRowKey?: (row: ActivePositionRow, index: number) => string;
  loadingMore?: boolean;
  providerBadgeMode?: "pill" | "overlay" | string;
  compact?: boolean;
};

function usd(n?: number): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

export default function ActivePositionsTable({
  rows,
  onRowClick,
  onSellClick,
}: Props) {
  const theme = useTheme();
  if (rows.length === 0) {
    return (
      <Box sx={{ py: 3, textAlign: "center" }}>
        <Typography variant="body2" sx={{ opacity: 0.6 }}>
          No positions yet.
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
      {rows.map((row, index) => {
        const pnl = row.cashPnl ?? 0;
        const pnlPos = pnl >= 0;
        const pnlColor = pnlPos ? "#09C285" : "#ef4444";
        const sideLabel = row.outcome ?? row.outcomeSide ?? "";
        const meta = [
          row.size != null ? `${row.size.toFixed(2)} sh` : null,
          row.avgPrice != null
            ? `@ ${Math.round(row.avgPrice * 100)}¢`
            : null,
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <Box
            key={row.conditionId ?? row.marketId ?? index}
            onClick={() => onRowClick?.(row)}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              px: 1.5,
              py: 1.1,
              borderRadius: "12px",
              border: `1px solid ${alpha(theme.palette.divider, 0.6)}`,
              background: alpha(theme.palette.text.primary, 0.02),
              cursor: onRowClick ? "pointer" : "default",
              transition: "background 0.15s ease",
              "&:hover": {
                background: alpha(theme.palette.text.primary, 0.05),
              },
            }}
          >
            {/* flag / outcome avatar */}
            {row.image ? (
              <Box
                component="img"
                src={row.image}
                alt=""
                sx={{
                  width: 30,
                  height: 30,
                  borderRadius: "8px",
                  objectFit: "cover",
                  flexShrink: 0,
                }}
              />
            ) : (
              <Box
                sx={{
                  width: 30,
                  height: 30,
                  borderRadius: "8px",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: alpha(theme.palette.success.main, 0.18),
                  color: theme.palette.success.main,
                }}
              >
                {String(sideLabel).slice(0, 2).toUpperCase() || "—"}
              </Box>
            )}

            {/* outcome + meta */}
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="body2"
                sx={{ fontWeight: 700, lineHeight: 1.2 }}
                noWrap
              >
                {sideLabel || row.title || "—"}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: theme.palette.text.secondary }}
                noWrap
              >
                {row.title ? `${row.title}` : ""}
                {row.title && meta ? " · " : ""}
                {meta}
              </Typography>
            </Box>

            {/* value + pnl */}
            <Box sx={{ textAlign: "right", flexShrink: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {usd(row.currentValue)}
              </Typography>
              <Typography variant="caption" sx={{ color: pnlColor }}>
                {pnlPos ? "+" : ""}
                {usd(pnl)}
                {row.percentPnl != null
                  ? ` (${pnlPos ? "+" : ""}${row.percentPnl.toFixed(1)}%)`
                  : ""}
              </Typography>
            </Box>

            {/* sell */}
            {onSellClick && (
              <Box
                component="button"
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSellClick(row);
                }}
                sx={{
                  flexShrink: 0,
                  px: 1.5,
                  py: 0.7,
                  borderRadius: "9px",
                  border: `1px solid ${alpha(theme.palette.error.main, 0.5)}`,
                  background: alpha(theme.palette.error.main, 0.12),
                  color: theme.palette.error.main,
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: "pointer",
                  transition: "background 0.15s ease",
                  "&:hover": {
                    background: alpha(theme.palette.error.main, 0.2),
                  },
                }}
              >
                Sell
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
