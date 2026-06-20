"use client";

import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Menu, MenuItem } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import * as React from "react";

import { ODDS_FORMAT_OPTIONS } from "@/lib/markets/oddsFormat";
import { useOddsFormatStore } from "@/lib/markets/useOddsFormatStore";

// Odds-format selector (drives the global store; price chips read it via
// useOddsFormatStore + convertOdds, so they re-render on change).
export function OddsFormatDropdown() {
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
          fontSize: "0.875rem",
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
