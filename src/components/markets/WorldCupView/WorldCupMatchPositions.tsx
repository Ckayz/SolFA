"use client";

import { Box, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import * as React from "react";
import ActivePositionsTable, {
  type ActivePositionRow,
} from "@/components/activity/tables/ActivePositionsTable";
import type { TradePopupPayload } from "@/features/trade/model";
import { TradeDetailPopupContainer } from "@/features/trade/ui/TradeDetailPopupContainer";
import type { WorldCupFixtureCluster } from "@/lib/markets/worldCup";
import { useWorldCupPositions } from "./useWorldCupPositions";

/**
 * Match-detail "Your position" strip — the user's position(s) in THIS match,
 * shown above the Game Lines tabs. Hidden when the user holds nothing here.
 */
export function WorldCupMatchPositions({
  cluster,
}: {
  cluster: WorldCupFixtureCluster | null;
}) {
  const theme = useTheme();
  const { rows } = useWorldCupPositions(cluster ? [cluster] : []);
  const [popup, setPopup] = React.useState<TradePopupPayload | null>(null);

  const handleSell = React.useCallback((row: ActivePositionRow) => {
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
  }, []);

  if (rows.length === 0) return null;

  return (
    <Box sx={{ mb: 1 }}>
      <Typography
        sx={{
          fontSize: "0.8125rem",
          fontWeight: 800,
          letterSpacing: 0.4,
          textTransform: "uppercase",
          color: theme.palette.text.secondary,
          mb: 1,
        }}
      >
        Your position
      </Typography>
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
