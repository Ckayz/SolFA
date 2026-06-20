"use client";

import { Box, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import * as React from "react";
import ActivePositionsTable, {
  type ActivePositionRow,
} from "@/components/activity/tables/ActivePositionsTable";
import { SolfaLoader } from "@/components/shared/SolfaLoader";
import { useToast } from "@/components/shared/Toast";
import type { TradePopupPayload } from "@/features/trade/model";
import { TradeDetailPopupContainer } from "@/features/trade/ui/TradeDetailPopupContainer";
import { MOCK_TRADING, useMockTrading } from "@/lib/mock/mockTrading";
import type { WorldCupFixtureCluster } from "@/lib/markets/worldCup";
import { useWorldCupPositions } from "./useWorldCupPositions";

function usd(n: number): string {
  return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function StatBlock({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  const theme = useTheme();
  return (
    <Box>
      <Typography
        sx={{ fontSize: "0.6875rem", color: theme.palette.text.secondary }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          fontSize: "1.25rem",
          fontWeight: 900,
          color: color ?? theme.palette.text.primary,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </Typography>
    </Box>
  );
}

function EmptyState({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Box sx={{ py: 8, textAlign: "center" }}>
      <Typography sx={{ color: theme.palette.text.secondary }}>
        {text}
      </Typography>
    </Box>
  );
}

export function WorldCupPositionsPanel({
  clusters,
}: {
  clusters: WorldCupFixtureCluster[];
}) {
  const theme = useTheme();
  const toast = useToast();
  const sellPosition = useMockTrading((s) => s.sellPosition);
  const { rows, totalValue, totalPnl, isAuthenticated, isLoading } =
    useWorldCupPositions(clusters);
  const [popup, setPopup] = React.useState<TradePopupPayload | null>(null);

  const handleSell = React.useCallback(
    (row: ActivePositionRow) => {
      // DEMO: close the position and credit USDC back (shares × current price).
      if (MOCK_TRADING) {
        const id = String(row.marketId ?? row.conditionId ?? "").trim();
        if (!id) return;
        const proceeds = row.currentValue ?? 0;
        sellPosition(id, proceeds);
        toast.showSuccess(`Closed for ${usd(proceeds)}`, "Position sold");
        return;
      }
      const eventKey = String(row.eventId ?? row.eventSlug ?? "").trim();
      if (!eventKey) return;
      const optionKey =
        String(row.marketId ?? row.conditionId ?? "").trim() || null;
      setPopup({
        mode: "single",
        provider: "polymarket",
        eventKey,
        optionKey,
        side: "SELL",
        outcomeSide: row.outcomeSide,
      });
    },
    [sellPosition, toast],
  );

  let body: React.ReactNode;
  if (!isAuthenticated) {
    body = <EmptyState text="Connect your wallet to see your positions." />;
  } else if (isLoading) {
    body = (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <SolfaLoader size={64} />
      </Box>
    );
  } else if (rows.length === 0) {
    body = <EmptyState text="No World Cup positions yet." />;
  } else {
    body = (
      <Box
        sx={{
          overflowX: "auto",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        <ActivePositionsTable
          rows={rows}
          onSellClick={handleSell}
          providerBadgeMode="overlay"
          compact
        />
      </Box>
    );
  }

  const pnlColor =
    totalPnl > 0
      ? theme.palette.success.main
      : totalPnl < 0
        ? theme.palette.error.main
        : undefined;

  return (
    <Box>
      {isAuthenticated && rows.length > 0 ? (
        <Box
          sx={{
            display: "flex",
            gap: 4,
            mb: 2,
            px: 0.5,
          }}
        >
          <StatBlock label="Positions value" value={usd(totalValue)} />
          <StatBlock
            label="Unrealized PnL"
            value={`${totalPnl >= 0 ? "+" : ""}${usd(totalPnl)}`}
            color={pnlColor}
          />
        </Box>
      ) : null}
      {body}
      {popup ? (
        <TradeDetailPopupContainer
          open={!!popup}
          onClose={() => setPopup(null)}
          payload={popup}
        />
      ) : null}
    </Box>
  );
}
