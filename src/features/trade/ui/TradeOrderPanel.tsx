"use client";

// Kalshi-only dflow trade panel. SolFA is a single-venue (Kalshi) FIFA
// prediction-market app, so this replaces predictefy's 2500-line multi-venue
// panel with a focused BUY/SELL order ticket wired to `useKalshiTradeExecution`.
//
// The Props type is kept verbatim from the predictefy panel so every call site
// in WorldCupView / WorldCupDetailView keeps compiling unchanged. Many props
// (provider switching, scale orders, crypto slot styling, …) are accepted for
// signature compatibility but unused — SolFA always renders the Kalshi venue.

import { Box, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { AnimatePresence, motion } from "framer-motion";
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import { useToast } from "@/components/shared/Toast";
import { useKalshiTradeExecution } from "@/features/trade/execution/useKalshiTradeExecution";
import {
  getExecutableInstrumentForSide,
  getProviderDisplayCents,
  type TradeMarketModel,
  type TradeMode,
  type TradeOptionModel,
  type TradeProvider,
  type TradeSelectionSide,
} from "@/features/trade/model";
import {
  estimateProceedsFromShares,
  estimateSharesFromUsd,
  floorUsdCents,
  formatFixedTrimmed,
  formatUsd,
  isDecimalInput,
  parsePositiveNumber,
} from "@/features/trade/ui/tradePanelMath";
import { useDflowBalances } from "@/hooks/useDflowBalances";
import { useDflowFunding } from "@/hooks/useDflowFunding";
import { useWallet } from "@/providers/WalletContext";

type TradeOrderSide = "BUY" | "SELL";

type Props = {
  eventKey: string;
  market: TradeMarketModel | null;
  option: TradeOptionModel | null;
  eventCategory?: string | null;
  eventTitle?: string | null;
  provider: TradeProvider;
  onProviderChange: (provider: TradeProvider) => void;
  providerSelectionMode?: "best" | "fixed";
  bestProvider?: TradeProvider | null;
  onProviderSelectionModeChange?: (mode: "best" | "fixed") => void;
  side: TradeSelectionSide;
  onSideChange: (side: TradeSelectionSide) => void;
  mode: TradeMode;
  routeProvider?: TradeProvider;
  initialOrderSide?: TradeOrderSide;
  visibleProviders?: TradeProvider[];
  /**
   * Force the cross-venue provider switcher to render even in single mode. The WC
   * detail page renders a fixed venue via a single-mode engine but still needs the
   * venue dropdown so the user can switch venues. Default false = current behavior.
   */
  forceProviderSwitcher?: boolean;
  resolvesAtISO?: string | null;
  className?: string;
  panelClassName?: string;
  splitTopPanelStyle?: React.CSSProperties;
  onTradeSuccess?: () => void;
  compact?: boolean;
  surface?: "page" | "popup";
  slotStatus?: "past" | "live" | "future" | null;
  slotResult?: "up" | "down" | null;
  showAccountSection?: boolean;
  surfaceTone?: "trade" | "discovery";
  headerMatchup?: string;
  headerOutcomeLabel?: string;
  headerOutcomeColor?: string;
  headerLogoUrl?: string | null;
  eventImageUrl?: string | null;
  headerOutcomeIsDraw?: boolean;
  headerOutcomeMeta?: string;
  headerSubLabel?: string;
  wcStyle?: boolean;
  amountPresetsOverride?: number[];
};

// Mirrors KALSHI_MIN_SOL_FOR_NEW_TOKEN_ACCOUNT from the execution layer: the
// first on-chain Kalshi buy creates token accounts (rent) + pays network fees.
// Below this, the dflow tx will fail at sign/send time, so block the submit and
// surface a SOL-funding CTA up front.
const KALSHI_MIN_SOL_TO_TRADE = 0.005;

const DEFAULT_BUY_PRESETS = [1, 5, 10, 100];

function formatCents(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 10) / 10}¢`;
}

export function TradeOrderPanel({
  eventKey,
  market,
  option,
  side,
  onSideChange,
  initialOrderSide,
  headerMatchup,
  headerOutcomeLabel,
  className,
  panelClassName,
  amountPresetsOverride,
  onTradeSuccess,
}: Props) {
  const theme = useTheme();
  const toast = useToast();
  const { isSolanaConnected, connectSolanaWallet } = useWallet();
  const { usdcBalance, solBalance, refetch: refetchBalances } =
    useDflowBalances();
  const { openDeposit, openDepositSol } = useDflowFunding();
  const execution = useKalshiTradeExecution();

  const [orderSide, setOrderSide] = useState<TradeOrderSide>(
    initialOrderSide ?? "BUY",
  );
  const [amountInput, setAmountInput] = useState("");
  const [sharesInput, setSharesInput] = useState("");
  // Fancy fill overlay: { shares } briefly shown on a successful order.
  const [filled, setFilled] = useState<number | null>(null);

  // Resolve the executable Kalshi instrument (carries the MARKET TICKER and,
  // when the backend supplied them, the dflow YES/NO mints) for the selected
  // outcome + side. Public-API fixtures carry the ticker but no mints — the
  // execution adapter resolves mints from the backend at trade time.
  const instrument = useMemo(
    () =>
      getExecutableInstrumentForSide({
        market,
        option,
        provider: "kalshi",
        side,
      }),
    [market, option, side],
  );

  const ticker = instrument?.ticker ?? null;
  const quote = option?.providerQuotes.kalshi ?? null;
  const yesCents = getProviderDisplayCents(quote, "kalshi");
  // The quote is the YES price; NO is its complement for a binary Kalshi outcome.
  const priceCents =
    side === "NO" && yesCents != null
      ? Math.max(0, Math.min(100, 100 - yesCents))
      : yesCents;

  const amountUsd = parsePositiveNumber(amountInput) ?? 0;
  const sharesValue = parsePositiveNumber(sharesInput) ?? 0;

  const estimatedShares = useMemo(
    () => estimateSharesFromUsd(amountUsd, priceCents),
    [amountUsd, priceCents],
  );
  const estimatedProceeds = useMemo(
    () => estimateProceedsFromShares(sharesValue, priceCents),
    [sharesValue, priceCents],
  );

  const buyPresets =
    amountPresetsOverride && amountPresetsOverride.length > 0
      ? amountPresetsOverride
      : DEFAULT_BUY_PRESETS;

  const insufficientUsdc = orderSide === "BUY" && amountUsd > usdcBalance;
  const needsSolForFees =
    isSolanaConnected && solBalance < KALSHI_MIN_SOL_TO_TRADE;

  const hasOrderInput =
    orderSide === "BUY" ? amountUsd > 0 : sharesValue > 0;

  const canSubmit =
    isSolanaConnected &&
    Boolean(ticker) &&
    hasOrderInput &&
    !insufficientUsdc &&
    !needsSolForFees &&
    !execution.isSubmitting;

  const handleAmountChange = useCallback((value: string) => {
    if (isDecimalInput(value, 2)) setAmountInput(value);
  }, []);

  const handleSharesChange = useCallback((value: string) => {
    if (isDecimalInput(value, 4)) setSharesInput(value);
  }, []);

  const handleMax = useCallback(() => {
    if (orderSide === "BUY") {
      setAmountInput(formatFixedTrimmed(floorUsdCents(usdcBalance), 2));
    }
  }, [orderSide, usdcBalance]);

  const handleSubmit = useCallback(async () => {
    if (!ticker) {
      toast.showError("This Kalshi market is not enabled for trading yet.");
      return;
    }
    if (!isSolanaConnected) {
      toast.showError("Connect your wallet to trade on Kalshi.");
      return;
    }
    if (needsSolForFees) {
      toast.showError(
        "This Kalshi trade needs SOL for Solana account rent and network fees. Add about 0.03 SOL to your Kalshi wallet.",
        "Needs SOL for fees",
      );
      return;
    }
    if (orderSide === "BUY" && insufficientUsdc) {
      openDeposit();
      return;
    }

    toast.showLoading(
      orderSide === "BUY"
        ? `Buying ${side} on ${headerOutcomeLabel ?? "Kalshi"}…`
        : `Selling ${side} on ${headerOutcomeLabel ?? "Kalshi"}…`,
    );

    const result = await execution.submit({
      ticker,
      side,
      orderSide,
      yesTokenId:
        side === "YES" ? (instrument?.tokenId ?? null) : null,
      noTokenId: side === "NO" ? (instrument?.tokenId ?? null) : null,
      settlementMint: instrument?.settlementMint ?? null,
      amountUsd: orderSide === "BUY" ? amountUsd : null,
      shares: orderSide === "SELL" ? sharesValue : null,
      priceCents,
      eventKey,
      marketKey: market?.marketKey,
      optionKey: option?.optionKey,
      optionLabel: option?.label ?? side,
    });

    toast.hideLoading();

    if (result.ok) {
      const filledShares =
        orderSide === "BUY" ? estimatedShares : sharesValue;
      setFilled(filledShares > 0 ? filledShares : 0);
      window.setTimeout(() => setFilled(null), 2400);
      setAmountInput("");
      setSharesInput("");
      void refetchBalances();
      onTradeSuccess?.();
    } else {
      // Surface the fee-balance shortfall with a SOL deposit CTA.
      if (result.code === "fee_balance_required") {
        toast.showError(result.error, "Needs SOL for fees");
        openDepositSol();
      } else if (
        result.code === "insufficient_funds" ||
        result.code === "deposit_required"
      ) {
        toast.showError(result.error, "Insufficient USDC");
        openDeposit();
      } else {
        toast.showError(result.error, "Trade failed");
      }
    }
  }, [
    ticker,
    isSolanaConnected,
    needsSolForFees,
    orderSide,
    insufficientUsdc,
    openDeposit,
    openDepositSol,
    toast,
    side,
    headerOutcomeLabel,
    execution,
    instrument,
    amountUsd,
    sharesValue,
    priceCents,
    eventKey,
    market?.marketKey,
    option?.optionKey,
    option?.label,
    refetchBalances,
    onTradeSuccess,
  ]);

  const accent = theme.palette.success.main;
  const danger = theme.palette.error.main;
  const warn = theme.palette.warning.main;
  const borderColor = alpha(theme.palette.divider, 0.6);
  const subtle = alpha(theme.palette.text.primary, 0.04);

  // Context-aware primary action — fund states are TAPPABLE (deposit), not dead ends.
  type Tone = "accent" | "warn" | "muted";
  const primary: {
    label: string;
    tone: Tone;
    disabled: boolean;
    run: () => void;
  } = (() => {
    if (execution.isSubmitting)
      return { label: "Placing order…", tone: "accent", disabled: true, run: () => {} };
    if (!isSolanaConnected)
      return { label: "Connect wallet", tone: "accent", disabled: false, run: () => void connectSolanaWallet() };
    if (!ticker)
      return { label: "Trading unavailable", tone: "muted", disabled: true, run: () => {} };
    if (needsSolForFees)
      return { label: "Add SOL for fees", tone: "warn", disabled: false, run: () => openDepositSol() };
    if (orderSide === "BUY" && insufficientUsdc)
      return { label: "Add USDC", tone: "warn", disabled: false, run: () => openDeposit() };
    if (!hasOrderInput)
      return {
        label: orderSide === "BUY" ? "Enter amount" : "Enter shares",
        tone: "muted",
        disabled: true,
        run: () => {},
      };
    return { label: `${orderSide} ${side}`, tone: "accent", disabled: false, run: () => void handleSubmit() };
  })();
  const primaryBg =
    primary.tone === "warn" ? warn : primary.tone === "muted" ? alpha(accent, 0.3) : accent;

  // Each winning share pays out $1, so the BUY payout = est. shares.
  const payoutUsd = orderSide === "BUY" ? estimatedShares : 0;

  return (
    <Box
      className={className ?? panelClassName}
      sx={{
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        p: 2,
        borderRadius: "16px",
        border: `1px solid ${borderColor}`,
        background: theme.palette.background.paper,
        color: theme.palette.text.primary,
      }}
    >
      {/* Fill success overlay */}
      <AnimatePresence>
        {filled != null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 5,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              background: alpha(theme.palette.background.paper, 0.96),
              backdropFilter: "blur(2px)",
            }}
          >
            {Array.from({ length: 16 }).map((_, i) => {
              const ang = (i / 16) * Math.PI * 2;
              const d = 70 + (i % 4) * 22;
              return (
                <motion.div
                  key={i}
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{
                    x: Math.cos(ang) * d,
                    y: Math.sin(ang) * d - 16,
                    opacity: 0,
                    scale: 0.3,
                  }}
                  transition={{ duration: 1.1, ease: "easeOut" }}
                  style={{
                    position: "absolute",
                    top: "42%",
                    left: "50%",
                    width: 8,
                    height: 8,
                    borderRadius: i % 2 ? 2 : 8,
                    background: [accent, "#fbbf24", danger, "#38bdf8"][i % 4],
                  }}
                />
              );
            })}
            <motion.svg
              width={64}
              height={64}
              viewBox="0 0 52 52"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 240, damping: 15 }}
            >
              <motion.circle
                cx={26}
                cy={26}
                r={24}
                fill="none"
                stroke={accent}
                strokeWidth={3}
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.45 }}
              />
              <motion.path
                d="M15 27 l7 7 l15 -17"
                fill="none"
                stroke={accent}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.35, delay: 0.4 }}
              />
            </motion.svg>
            <Typography sx={{ fontWeight: 800, fontSize: 17 }}>
              Order filled
            </Typography>
            <Typography sx={{ fontSize: 13, color: theme.palette.text.secondary }}>
              {filled > 0
                ? `${formatFixedTrimmed(filled, 2)} ${side} shares`
                : "Done"}
            </Typography>
          </motion.div>
        )}
      </AnimatePresence>

      {(headerMatchup || headerOutcomeLabel) && (
        <Typography
          sx={{
            fontSize: 13,
            color: theme.palette.text.secondary,
            fontWeight: 600,
          }}
        >
          {headerMatchup}
          {headerMatchup && headerOutcomeLabel ? " · " : ""}
          {headerOutcomeLabel}
        </Typography>
      )}

      {/* BUY / SELL segmented control */}
      <Box
        sx={{
          display: "flex",
          gap: 0.5,
          p: 0.5,
          borderRadius: "12px",
          background: subtle,
          border: `1px solid ${borderColor}`,
        }}
      >
        {(["BUY", "SELL"] as const).map((os) => {
          const active = orderSide === os;
          return (
            <Box
              key={os}
              component="button"
              type="button"
              onClick={() => setOrderSide(os)}
              sx={{
                flex: 1,
                py: 0.9,
                borderRadius: "9px",
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: "0.03em",
                transition: "all 0.15s ease",
                color: active ? theme.palette.text.primary : theme.palette.text.secondary,
                background: active ? alpha(accent, 0.18) : "transparent",
                boxShadow: active ? `inset 0 0 0 1px ${alpha(accent, 0.5)}` : "none",
                "&:hover": { color: theme.palette.text.primary },
              }}
            >
              {os}
            </Box>
          );
        })}
      </Box>

      {/* YES / NO outcome selector — YES greens, NO reds when active */}
      <Box sx={{ display: "flex", gap: 1 }}>
        {(["YES", "NO"] as const).map((s) => {
          const active = side === s;
          const tint = s === "YES" ? accent : danger;
          return (
            <Box
              key={s}
              component="button"
              type="button"
              onClick={() => onSideChange(s)}
              sx={{
                flex: 1,
                py: 1.1,
                borderRadius: "10px",
                border: `1px solid ${active ? alpha(tint, 0.6) : borderColor}`,
                cursor: "pointer",
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: "0.02em",
                transition: "all 0.15s ease",
                color: active ? tint : theme.palette.text.secondary,
                background: active ? alpha(tint, 0.16) : subtle,
                "&:hover": { background: active ? alpha(tint, 0.22) : alpha(tint, 0.08) },
              }}
            >
              {s}
            </Box>
          );
        })}
      </Box>

      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <Typography sx={{ fontSize: 12, color: theme.palette.text.secondary }}>
          {side} price
        </Typography>
        <Typography sx={{ fontSize: 22, fontWeight: 700 }}>
          {formatCents(priceCents)}
        </Typography>
      </Box>

      {/* Amount / shares input */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 12,
            color: theme.palette.text.secondary,
          }}
        >
          <span>{orderSide === "BUY" ? "Amount (USDC)" : "Shares"}</span>
          <Box
            component="button"
            type="button"
            onClick={handleMax}
            sx={{
              background: "none",
              border: "none",
              color: theme.palette.text.secondary,
              cursor: "pointer",
              fontSize: 12,
              p: 0,
            }}
          >
            Balance: {formatUsd(usdcBalance)}
          </Box>
        </Box>
        <Box
          component="input"
          inputMode="decimal"
          placeholder={orderSide === "BUY" ? "0.00" : "0"}
          value={orderSide === "BUY" ? amountInput : sharesInput}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            orderSide === "BUY"
              ? handleAmountChange(e.target.value)
              : handleSharesChange(e.target.value)
          }
          sx={{
            width: "100%",
            py: 1.25,
            px: 1.5,
            borderRadius: "10px",
            border: `1px solid ${borderColor}`,
            background: subtle,
            color: theme.palette.text.primary,
            fontSize: 18,
            fontWeight: 600,
            outline: "none",
            boxSizing: "border-box",
          }}
        />
      </Box>

      {/* Quick presets (BUY only) */}
      {orderSide === "BUY" && (
        <Box sx={{ display: "flex", gap: 0.75 }}>
          {buyPresets.map((amt) => (
            <Box
              key={amt}
              component="button"
              type="button"
              onClick={() => setAmountInput(String(amt))}
              sx={{
                flex: 1,
                py: 0.75,
                borderRadius: "8px",
                border: `1px solid ${borderColor}`,
                background: subtle,
                color: theme.palette.text.secondary,
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              ${amt}
            </Box>
          ))}
        </Box>
      )}

      {/* Order summary */}
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 0.85,
          p: 1.5,
          borderRadius: "12px",
          background: subtle,
          border: `1px solid ${borderColor}`,
        }}
      >
        {(orderSide === "BUY"
          ? [
              ["You pay", amountUsd > 0 ? formatUsd(amountUsd) : "—"],
              ["Avg price", formatCents(priceCents)],
              ["Est. shares", estimatedShares > 0 ? formatFixedTrimmed(estimatedShares, 2) : "—"],
            ]
          : [
              ["Shares", sharesValue > 0 ? formatFixedTrimmed(sharesValue, 2) : "—"],
              ["Avg price", formatCents(priceCents)],
            ]
        ).map(([label, value]) => (
          <Box key={label} sx={{ display: "flex", justifyContent: "space-between" }}>
            <Typography sx={{ fontSize: 13, color: theme.palette.text.secondary }}>
              {label}
            </Typography>
            <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{value}</Typography>
          </Box>
        ))}
        <Box sx={{ height: "1px", background: borderColor, my: 0.25 }} />
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography sx={{ fontSize: 13, color: theme.palette.text.secondary }}>
            {orderSide === "BUY" ? "To win" : "Est. proceeds"}
          </Typography>
          <Typography sx={{ fontSize: 16, fontWeight: 800, color: accent }}>
            {orderSide === "BUY"
              ? payoutUsd > 0
                ? formatUsd(payoutUsd)
                : "—"
              : estimatedProceeds > 0
                ? formatUsd(estimatedProceeds)
                : "—"}
          </Typography>
        </Box>
      </Box>

      {/* Fund hint — tappable: opens the deposit modal for SOL or USDC */}
      {(needsSolForFees || (orderSide === "BUY" && insufficientUsdc)) && (
        <Box
          component="button"
          type="button"
          onClick={() => (needsSolForFees ? openDepositSol() : openDeposit())}
          sx={{
            textAlign: "left",
            p: 1.25,
            borderRadius: "10px",
            border: `1px solid ${alpha(warn, 0.4)}`,
            background: alpha(warn, 0.1),
            color: warn,
            cursor: "pointer",
            fontSize: 12.5,
            fontWeight: 600,
            lineHeight: 1.4,
            transition: "background 0.15s ease",
            "&:hover": { background: alpha(warn, 0.16) },
          }}
        >
          {needsSolForFees
            ? "Add ~0.03 SOL for Solana rent + network fees · tap to deposit SOL"
            : "Not enough USDC for this order · tap to deposit USDC"}
        </Box>
      )}

      {/* Primary action — context-aware (trade / connect / deposit) */}
      <Box
        component="button"
        type="button"
        disabled={primary.disabled}
        onClick={() => primary.run()}
        sx={{
          py: 1.6,
          mt: 0.25,
          borderRadius: "12px",
          border: "none",
          fontWeight: 800,
          fontSize: 14.5,
          letterSpacing: "0.02em",
          cursor: primary.disabled ? "not-allowed" : "pointer",
          color:
            primary.tone === "muted"
              ? theme.palette.text.secondary
              : theme.palette.success.contrastText,
          background: primary.disabled ? alpha(primaryBg, 0.4) : primaryBg,
          transition: "transform 0.1s ease, filter 0.15s ease",
          "&:hover": primary.disabled ? {} : { filter: "brightness(1.07)" },
          "&:active": primary.disabled ? {} : { transform: "scale(0.99)" },
        }}
      >
        {primary.label}
      </Box>
    </Box>
  );
}
