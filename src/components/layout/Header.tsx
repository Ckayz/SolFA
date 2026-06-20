"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  AppBar,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
} from "@mui/material";
import DarkModeIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeIcon from "@mui/icons-material/LightModeOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import * as React from "react";

import { Link } from "@/i18n/routing";
import { useDflowBalances } from "@/hooks/useDflowBalances";
import { useAuthModal } from "@/providers/AuthModalContext";
import { useDflowFunding } from "@/hooks/useDflowFunding";
import { ColorModeContext } from "@/providers/ThemeProviderClient";
import { useWallet } from "@/providers/WalletContext";

function shortAddress(addr: string | null | undefined): string {
  if (!addr) return "Account";
  return addr.length > 10 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
}

export default function Header() {
  const { ready, authenticated, logout } = usePrivy();
  const { openAuthModal } = useAuthModal();
  const { openDeposit } = useDflowFunding();
  const { usdcBalance } = useDflowBalances();
  const { solanaAddress, eoaAddress } = useWallet();
  const { mode, toggleColorMode } = React.useContext(ColorModeContext);

  const [menuAnchor, setMenuAnchor] = React.useState<null | HTMLElement>(null);
  const accountLabel = shortAddress(solanaAddress ?? eoaAddress);

  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={{
        bgcolor: "background.paper",
        borderBottom: 1,
        borderColor: "divider",
        color: "text.primary",
      }}
    >
      <Toolbar
        sx={{
          minHeight: "var(--app-header-toolbar-height) !important",
          px: { xs: 2, md: "var(--app-header-toolbar-padding-x)" },
          gap: 1.5,
        }}
      >
        {/* Brand */}
        <Box
          component={Link}
          href="/"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <Box
            component="img"
            src="/fifalogo/FIFA-2026-World-Cup-White-Logo.png"
            alt="FIFA World Cup 2026"
            sx={{ height: 32, width: "auto", display: "block" }}
          />
          <Typography
            sx={{ fontWeight: 700, fontSize: "1.125rem", letterSpacing: "-0.01em" }}
          >
            SolFA
          </Typography>
        </Box>

        <Box sx={{ flexGrow: 1 }} />

        {/* Theme toggle */}
        <IconButton onClick={toggleColorMode} size="small" aria-label="toggle theme">
          {mode === "dark" ? (
            <LightModeIcon fontSize="small" />
          ) : (
            <DarkModeIcon fontSize="small" />
          )}
        </IconButton>

        {!authenticated ? (
          <Button
            variant="contained"
            color="primary"
            disabled={!ready}
            onClick={openAuthModal}
            sx={{ fontWeight: 600, textTransform: "none", borderRadius: 1.5 }}
          >
            Sign in
          </Button>
        ) : (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Chip
              label={`$${usdcBalance.toFixed(2)} USDC`}
              size="small"
              sx={{ fontWeight: 600, bgcolor: "action.hover" }}
            />
            <Button
              variant="contained"
              color="primary"
              onClick={() => openDeposit()}
              sx={{ fontWeight: 600, textTransform: "none", borderRadius: 1.5 }}
            >
              Deposit
            </Button>
            <Button
              variant="outlined"
              color="inherit"
              onClick={(e) => setMenuAnchor(e.currentTarget)}
              sx={{ textTransform: "none", borderRadius: 1.5, borderColor: "divider" }}
            >
              {accountLabel}
            </Button>
            <Menu
              anchorEl={menuAnchor}
              open={Boolean(menuAnchor)}
              onClose={() => setMenuAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
            >
              <MenuItem disabled sx={{ opacity: 0.7, fontSize: "0.8rem" }}>
                {accountLabel}
              </MenuItem>
              <Divider />
              <MenuItem
                onClick={() => {
                  setMenuAnchor(null);
                  void logout();
                }}
              >
                <LogoutIcon fontSize="small" sx={{ mr: 1 }} />
                Log out
              </MenuItem>
            </Menu>
          </Box>
        )}
      </Toolbar>
    </AppBar>
  );
}
