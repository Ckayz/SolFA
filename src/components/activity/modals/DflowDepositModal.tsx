"use client";

import {
  Box,
  Dialog,
  IconButton,
  Stack,
  Typography,
  alpha,
  useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { useFundWallet } from "@privy-io/react-auth/solana";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import * as React from "react";

import { useToast } from "@/components/shared/Toast";
import { SOLANA_USDC_MINT } from "@/lib/kalshi/dflowBalances";
import { MOCK_TRADING, useMockTrading } from "@/lib/mock/mockTrading";
import { useWallet } from "@/providers/WalletContext";
import { useDepositModalStore } from "./depositModalStore";

const PRESETS = [50, 100, 500, 1000];
const CONFETTI_COLORS = ["#22c55e", "#ffffff", "#c41e3a", "#fbbf24", "#38bdf8"];

function short(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-6)}` : addr;
}

function Confetti() {
  return (
    <Box sx={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {Array.from({ length: 20 }).map((_, i) => {
        const angle = (i / 20) * Math.PI * 2;
        const dist = 80 + (i % 5) * 26;
        return (
          <motion.div
            key={i}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(angle) * dist,
              y: Math.sin(angle) * dist - 24,
              opacity: 0,
              scale: 0.3,
              rotate: i * 48,
            }}
            transition={{ duration: 1.2, ease: "easeOut" }}
            style={{
              position: "absolute",
              left: "50%",
              top: "38%",
              width: 9,
              height: 9,
              borderRadius: i % 2 ? 2 : 9,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            }}
          />
        );
      })}
    </Box>
  );
}

function SuccessCheck({ color }: { color: string }) {
  return (
    <motion.svg
      width={72}
      height={72}
      viewBox="0 0 52 52"
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 240, damping: 16 }}
    >
      <motion.circle
        cx={26}
        cy={26}
        r={24}
        fill="none"
        stroke={color}
        strokeWidth={3}
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.5 }}
      />
      <motion.path
        d="M15 27 l7 7 l15 -17"
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.4, delay: 0.45 }}
      />
    </motion.svg>
  );
}

export function DflowDepositModal() {
  const theme = useTheme();
  const open = useDepositModalStore((s) => s.open);
  const setOpen = useDepositModalStore((s) => s.setOpen);
  const { solanaAddress } = useWallet();
  const toast = useToast();
  const queryClient = useQueryClient();
  const mockDeposit = useMockTrading((s) => s.deposit);
  const mockUsdc = useMockTrading((s) => s.usdc);

  const { fundWallet } = useFundWallet({
    onUserExited: () => {
      void queryClient.invalidateQueries({ queryKey: ["dflow-balances"] });
    },
  });

  const accent = theme.palette.success.main;
  const [amount, setAmount] = React.useState("100");
  const [phase, setPhase] = React.useState<"input" | "processing" | "done">("input");
  const [deposited, setDeposited] = React.useState(0);

  const close = React.useCallback(() => {
    setOpen(false);
    // reset shortly after the close animation
    window.setTimeout(() => setPhase("input"), 250);
  }, [setOpen]);

  const amt = Math.max(0, Number(amount) || 0);

  const runMockDeposit = React.useCallback(() => {
    if (amt <= 0) return;
    setPhase("processing");
    window.setTimeout(() => {
      mockDeposit(amt, 0.2); // demo: USDC + enough SOL to cover fees
      setDeposited(amt);
      setPhase("done");
      window.setTimeout(() => close(), 1900);
    }, 1100);
  }, [amt, mockDeposit, close]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.showSuccess("Address copied");
    } catch {
      toast.showError("Couldn't copy — copy it manually.");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      maxWidth="xs"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: "20px",
            overflow: "hidden",
            background:
              theme.palette.mode === "dark" ? "#0f1115" : "#fbfbfd",
            border: `1px solid ${alpha(theme.palette.divider, 0.6)}`,
          },
        },
      }}
    >
      {/* Gradient header */}
      <Box
        sx={{
          position: "relative",
          px: 3,
          pt: 2.5,
          pb: 2,
          background: `radial-gradient(120% 140% at 0% 0%, ${alpha(accent, 0.28)} 0%, transparent 60%), linear-gradient(180deg, ${alpha(accent, 0.1)}, transparent)`,
          borderBottom: `1px solid ${alpha(theme.palette.divider, 0.5)}`,
        }}
      >
        <Typography sx={{ fontWeight: 800, fontSize: "1.15rem", letterSpacing: "-0.01em" }}>
          {MOCK_TRADING ? "Add funds" : "Deposit to dflow"}
        </Typography>
        <Typography sx={{ fontSize: 12.5, color: theme.palette.text.secondary, mt: 0.25 }}>
          {MOCK_TRADING
            ? "Demo balance · funds your dflow trading wallet"
            : "Send USDC on Solana to your trading wallet"}
        </Typography>
        <IconButton
          onClick={close}
          size="small"
          sx={{ position: "absolute", top: 12, right: 12, color: theme.palette.text.secondary }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box sx={{ p: 3, position: "relative", minHeight: 230 }}>
        {MOCK_TRADING ? (
          <AnimatePresence mode="wait">
            {phase === "input" && (
              <motion.div
                key="input"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <Stack spacing={2}>
                  <Box>
                    <Typography sx={{ fontSize: 12, color: theme.palette.text.secondary, mb: 0.75 }}>
                      Amount (USDC) · balance ${mockUsdc.toFixed(2)}
                    </Typography>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        px: 1.75,
                        py: 1.5,
                        borderRadius: "14px",
                        background: alpha(theme.palette.text.primary, 0.04),
                        border: `1px solid ${alpha(theme.palette.divider, 0.6)}`,
                      }}
                    >
                      <Typography sx={{ fontSize: 26, fontWeight: 800, color: theme.palette.text.secondary }}>
                        $
                      </Typography>
                      <Box
                        component="input"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                          const v = e.target.value;
                          if (/^\d*\.?\d*$/.test(v)) setAmount(v);
                        }}
                        sx={{
                          flex: 1,
                          border: "none",
                          background: "transparent",
                          outline: "none",
                          color: theme.palette.text.primary,
                          fontSize: 26,
                          fontWeight: 800,
                          width: "100%",
                        }}
                      />
                    </Box>
                  </Box>

                  <Box sx={{ display: "flex", gap: 0.75 }}>
                    {PRESETS.map((p) => (
                      <Box
                        key={p}
                        component="button"
                        type="button"
                        onClick={() => setAmount(String(p))}
                        sx={{
                          flex: 1,
                          py: 0.9,
                          borderRadius: "10px",
                          border: `1px solid ${alpha(theme.palette.divider, 0.6)}`,
                          background:
                            Number(amount) === p ? alpha(accent, 0.16) : "transparent",
                          color:
                            Number(amount) === p ? accent : theme.palette.text.secondary,
                          cursor: "pointer",
                          fontSize: 12.5,
                          fontWeight: 700,
                          transition: "all 0.15s ease",
                        }}
                      >
                        ${p}
                      </Box>
                    ))}
                  </Box>

                  <Box
                    component={motion.button}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={amt <= 0}
                    onClick={runMockDeposit}
                    sx={{
                      mt: 0.5,
                      py: 1.6,
                      borderRadius: "14px",
                      border: "none",
                      cursor: amt > 0 ? "pointer" : "not-allowed",
                      fontWeight: 800,
                      fontSize: 15,
                      letterSpacing: "0.02em",
                      color: theme.palette.success.contrastText,
                      background:
                        amt > 0
                          ? `linear-gradient(135deg, ${accent}, ${alpha(accent, 0.75)})`
                          : alpha(accent, 0.35),
                      boxShadow: amt > 0 ? `0 8px 24px ${alpha(accent, 0.35)}` : "none",
                      transition: "filter 0.15s ease",
                      "&:hover": amt > 0 ? { filter: "brightness(1.07)" } : {},
                    }}
                  >
                    Deposit ${amt > 0 ? amt.toLocaleString() : "0"}
                  </Box>
                  <Typography sx={{ fontSize: 11, color: theme.palette.text.disabled, textAlign: "center" }}>
                    Demo mode · also tops up SOL for network fees
                  </Typography>
                </Stack>
              </motion.div>
            )}

            {phase === "processing" && (
              <motion.div
                key="processing"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                style={{ height: 210, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18 }}
              >
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, ease: "linear", duration: 0.9 }}
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    border: `4px solid ${alpha(accent, 0.2)}`,
                    borderTopColor: accent,
                  }}
                />
                <Typography sx={{ fontSize: 14, fontWeight: 600, color: theme.palette.text.secondary }}>
                  Confirming deposit…
                </Typography>
              </motion.div>
            )}

            {phase === "done" && (
              <motion.div
                key="done"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                style={{ height: 210, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, position: "relative" }}
              >
                <Confetti />
                <SuccessCheck color={accent} />
                <Typography sx={{ fontSize: 18, fontWeight: 800, mt: 1 }}>
                  ${deposited.toLocaleString()} deposited
                </Typography>
                <Typography sx={{ fontSize: 13, color: theme.palette.text.secondary }}>
                  New balance ${mockUsdc.toFixed(2)} · ready to trade
                </Typography>
              </motion.div>
            )}
          </AnimatePresence>
        ) : solanaAddress ? (
          // Real mode: receive address + QR + Privy on-ramp
          <Stack spacing={2} alignItems="center">
            <Typography sx={{ fontSize: 13, color: theme.palette.text.secondary, textAlign: "center" }}>
              Send <b>USDC</b> on <b>Solana</b> here. Add ~0.03 <b>SOL</b> for fees.
            </Typography>
            <Box sx={{ p: 1.5, bgcolor: "#fff", borderRadius: 2, lineHeight: 0 }}>
              <QRCodeSVG value={solanaAddress} size={160} />
            </Box>
            <Box
              sx={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                px: 1.5,
                py: 1,
                borderRadius: 1.5,
                bgcolor: alpha(theme.palette.text.primary, 0.05),
              }}
            >
              <Typography sx={{ fontFamily: "monospace", fontSize: "0.85rem" }}>
                {short(solanaAddress)}
              </Typography>
              <IconButton size="small" onClick={() => copy(solanaAddress)}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Box>
            <Typography sx={{ fontSize: 11, color: theme.palette.text.disabled, textAlign: "center" }}>
              USDC mint {short(SOLANA_USDC_MINT)} · Solana only
            </Typography>
            <Box
              component="button"
              type="button"
              onClick={() => fundWallet({ address: solanaAddress })}
              sx={{
                width: "100%",
                py: 1.25,
                borderRadius: "12px",
                border: "none",
                fontWeight: 700,
                cursor: "pointer",
                color: theme.palette.success.contrastText,
                background: accent,
              }}
            >
              Buy with card (on-ramp)
            </Box>
          </Stack>
        ) : (
          <Typography sx={{ color: theme.palette.text.secondary, py: 2 }}>
            Connect a wallet first to deposit.
          </Typography>
        )}
      </Box>
    </Dialog>
  );
}
