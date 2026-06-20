"use client";

import { Box, type SxProps, type Theme } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";

export type ProviderId =
  | "polymarket"
  | "kalshi"
  | "opinion"
  | "predictfun"
  | "probable"
  | "limitless"
  | "sxbet"
  | "gemini"
  | "alphaarcade"
  | "myriad"
  | "hydromancer";

const DISCOVERY_PROVIDER_ORDER: ProviderId[] = [
  "polymarket",
  "opinion",
  "predictfun",
  "gemini",
  "myriad",
  "hydromancer",
  "limitless",
  "kalshi",
  "probable",
  "sxbet",
  "alphaarcade",
];

const META: Record<
  ProviderId,
  {
    label: string;
    iconLight: string;
    iconDark?: string;
    filterIcon?: string;
    bgLight: string;
    bgDark?: string;
    height?: number;
    imgHeight: number;
    imgHeightDark?: number;
    minWidth?: number;
  }
> = {
  polymarket: {
    label: "Polymarket",
    iconLight: "/prediction-market/polymarket-text.svg",
    iconDark: "/prediction-market/polymarket-logo-blue.svg",
    filterIcon: "/prediction-market/polymarket.svg",
    bgLight: "#fafafa",
    bgDark: "#2E5CFF",
    imgHeight: 9,
  },
  kalshi: {
    label: "Kalshi",
    iconLight: "/prediction-market/kalshi-text.svg",
    iconDark: "/prediction-market/kalshi-logo.svg",
    filterIcon: "/prediction-market/kalshi2.webp",
    bgLight: "#fafafa",
    bgDark: "#09C285",
    imgHeight: 6,
  },
  opinion: {
    label: "Opinion",
    iconLight: "/prediction-market/opiniondark.webp",
    iconDark: "/prediction-market/opiniondark.webp",
    filterIcon: "/prediction-market/opinionlogo2.webp",
    bgLight: "#fafafa",
    bgDark: "#1a1d21",
    imgHeight: 9,
  },
  predictfun: {
    label: "Predict.fun",
    iconLight: "/prediction-market/predictfun-long.svg",
    iconDark: "/prediction-market/predictfun-long.svg",
    filterIcon: "/prediction-market/predictfun.svg",
    bgLight: "#fafafa",
    bgDark: "#1a1d21",
    imgHeight: 9,
  },
  probable: {
    label: "Probable",
    iconLight: "/prediction-market/probable.svg",
    iconDark: "/prediction-market/probable.svg",
    filterIcon: "/prediction-market/probable.svg",
    bgLight: "#fafafa",
    bgDark: "#1a1d21",
    imgHeight: 9,
  },
  limitless: {
    label: "Limitless",
    iconLight: "/prediction-market/limitless_light.jpg",
    iconDark: "/prediction-market/limitless_dark.jpg",
    filterIcon: "/prediction-market/limitless.svg",
    bgLight: "#fafafa",
    bgDark: "#d8ef84",
    imgHeight: 11,
    imgHeightDark: 12,
  },
  sxbet: {
    label: "SX Bet",
    iconLight: "/prediction-market/sxbet_long.png",
    iconDark: "/prediction-market/sxbet_long.png",
    filterIcon: "/prediction-market/sxbet.svg",
    bgLight: "#ffffff",
    bgDark: "#ffffff",
    imgHeight: 11,
  },
  gemini: {
    label: "Gemini",
    iconLight: "/prediction-market/gemini_light.svg",
    iconDark: "/prediction-market/gemini_dark.svg",
    filterIcon: "/prediction-market/gemini_icon.svg",
    bgLight: "#fafafa",
    bgDark: "#1a1d21",
    imgHeight: 9,
  },
  alphaarcade: {
    label: "Alpha Arcade",
    iconLight: "/prediction-market/alphaarcade.svg",
    iconDark: "/prediction-market/alphaarcade.svg",
    filterIcon: "/prediction-market/alphaarcade.svg",
    bgLight: "#fafafa",
    bgDark: "#1a1d21",
    imgHeight: 9,
  },
  myriad: {
    label: "Myriad",
    iconLight: "/prediction-market/myriad-long-black.svg",
    iconDark: "/prediction-market/myriad-long-white.svg",
    filterIcon: "/prediction-market/myriad.svg",
    bgLight: "#fafafa",
    bgDark: "#1a1d21",
    imgHeight: 8,
  },
  hydromancer: {
    label: "Hyperliquid",
    iconLight: "/prediction-market/hyperliquid_dark.svg",
    iconDark: "/prediction-market/hyperliquid.svg",
    filterIcon: "/prediction-market/hyperliquid_filter.svg",
    bgLight: "#fafafa",
    bgDark: "#072723",
    imgHeight: 12,
  },
};

const PROVIDER_PILL_WIDTH_PX = 64;

/**
 * Get metadata for a provider, with fallback for unknown providers
 */
function getProviderMeta(
  id: ProviderId | string,
): NonNullable<(typeof META)[ProviderId]> {
  const meta = META[id as ProviderId];

  if (!meta) {
    console.warn(`Unknown provider ID: "${id}"`);
    // Return fallback metadata for unknown providers
    return {
      label: String(id).charAt(0).toUpperCase() + String(id).slice(1),
      iconLight: "/prediction-market/default-provider.svg",
      filterIcon: "/prediction-market/default-provider.svg",
      bgLight: "#fafafa",
      bgDark: "#1a1d21",
      imgHeight: 9,
    };
  }

  return meta;
}

export function providerLabel(id: ProviderId): string {
  return getProviderMeta(id).label;
}

export function orderProviderIds(ids: ProviderId[]): ProviderId[] {
  const unique = Array.from(new Set(ids));
  return unique.sort((a, b) => {
    const aIndex = DISCOVERY_PROVIDER_ORDER.indexOf(a);
    const bIndex = DISCOVERY_PROVIDER_ORDER.indexOf(b);
    const safeA = aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex;
    const safeB = bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex;
    return safeA - safeB;
  });
}

export function ProviderSquareIcon({
  id,
  size = 28,
  variant = "plain",
}: {
  id: ProviderId;
  size?: number;
  variant?: "plain" | "card";
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const meta = getProviderMeta(id);

  const iconSrc =
    meta.filterIcon ??
    (isDark && meta.iconDark ? meta.iconDark : meta.iconLight);
  const bg = isDark && meta.bgDark ? meta.bgDark : meta.bgLight;
  const framed = variant === "card";
  const framePaddingPx = framed ? Math.max(4, Math.round(size * 0.16)) : 0;
  const innerSizePx = Math.max(18, size - framePaddingPx * 2);
  const iconSize = Math.max(12, Math.round(innerSizePx - 8));

  if (!framed) {
    return (
      <Box
        sx={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: size,
          height: size,
          flexShrink: 0,
        }}
      >
        <Box
          component="img"
          src={iconSrc}
          alt={meta.label}
          sx={{
            display: "block",
            width: size,
            height: size,
            objectFit: "contain",
          }}
        />
      </Box>
    );
  }

  return (
    <Box
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        p: `${framePaddingPx}px`,
        borderRadius: "0.625rem",
        border: `1px solid ${
          isDark ? alpha(bg, 0.52) : alpha(theme.palette.common.black, 0.12)
        }`,
        backgroundColor: isDark ? alpha(bg, 0.12) : alpha(bg, 0.08),
        flexShrink: 0,
      }}
    >
      <Box
        sx={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: innerSizePx,
          height: innerSizePx,
          borderRadius: "0.4375rem",
          overflow: "hidden",
          backgroundColor: bg,
        }}
      >
        <Box
          component="img"
          src={iconSrc}
          alt={meta.label}
          sx={{
            display: "block",
            width: iconSize,
            height: iconSize,
            objectFit: "contain",
            maxWidth: innerSizePx - 8,
          }}
        />
      </Box>
    </Box>
  );
}

export function ProviderPill({
  id,
  sx,
  forceDark = false,
}: {
  id: ProviderId;
  sx?: SxProps<Theme>;
  /** Always render the dark/brand variant (e.g. on a dark banner in light mode). */
  forceDark?: boolean;
}) {
  const theme = useTheme();
  const isDark = forceDark || theme.palette.mode === "dark";
  const meta = getProviderMeta(id);

  const iconSrc = isDark && meta.iconDark ? meta.iconDark : meta.iconLight;
  const bg = isDark && meta.bgDark ? meta.bgDark : meta.bgLight;
  const imgHeight =
    isDark && meta.imgHeightDark ? meta.imgHeightDark : meta.imgHeight;

  return (
    <Box
      sx={[
        {
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 0.5,
          width: PROVIDER_PILL_WIDTH_PX,
          height: meta.height ?? 15,
          px: "0.25rem",
          borderRadius: 0.5,
          overflow: "hidden",
          backgroundColor: `${bg} !important`, // <-- prevents overrides
          color: "#fff",
          flex: "0 0 auto",
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Box
        component="img"
        src={iconSrc}
        alt={meta.label}
        sx={{
          display: "block",
          height: imgHeight,
          width: "auto",
          objectFit: "contain",
          maxWidth: `${PROVIDER_PILL_WIDTH_PX - 8}px`,
        }}
      />
    </Box>
  );
}

export function ProviderFilterIcon({
  id,
  size = 20,
}: {
  id: ProviderId;
  size?: number;
}) {
  const meta = getProviderMeta(id);
  const iconSrc = meta.filterIcon ?? meta.iconLight;

  return (
    <Box
      component="img"
      src={iconSrc}
      alt={meta.label}
      sx={{
        width: size,
        height: size,
        objectFit: "contain",
        display: "block",
        borderRadius: "0.25rem",
        flexShrink: 0,
      }}
    />
  );
}

export function ProviderIconStrip({
  ids,
  maxVisible = 4,
  iconSize = 18,
  gap = 0.75,
  sx,
  overflowBadgeSx,
}: {
  ids: ProviderId[];
  maxVisible?: number;
  iconSize?: number;
  gap?: number;
  sx?: SxProps<Theme>;
  overflowBadgeSx?: SxProps<Theme>;
}) {
  const orderedIds = orderProviderIds(ids);
  if (!orderedIds.length) return null;

  const visibleIds = orderedIds.slice(0, maxVisible);
  const hiddenCount = Math.max(0, orderedIds.length - visibleIds.length);
  const hiddenTitle = orderedIds
    .slice(maxVisible)
    .map((id) => providerLabel(id))
    .join(", ");

  return (
    <Box
      sx={[
        {
          display: "flex",
          alignItems: "center",
          gap,
          minWidth: 0,
          flexWrap: "nowrap",
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {visibleIds.map((id) => (
        <Box
          key={id}
          title={providerLabel(id)}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flex: "0 0 auto",
          }}
        >
          <ProviderFilterIcon id={id} size={iconSize} />
        </Box>
      ))}
      {hiddenCount > 0 ? (
        <Box
          component="span"
          title={hiddenTitle}
          sx={[
            (theme) => ({
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: iconSize + 4,
              height: iconSize,
              px: 0.5,
              borderRadius: "0.375rem",
              bgcolor:
                theme.palette.mode === "dark"
                  ? "rgba(255,255,255,0.10)"
                  : "rgba(0,0,0,0.08)",
              color: theme.palette.text.secondary,
              fontSize: "var(--app-table-secondary-font-size)",
              fontWeight: 700,
              lineHeight: 1,
              flex: "0 0 auto",
            }),
            ...(Array.isArray(overflowBadgeSx)
              ? overflowBadgeSx
              : overflowBadgeSx
                ? [overflowBadgeSx]
                : []),
          ]}
        >
          +{hiddenCount}
        </Box>
      ) : null}
    </Box>
  );
}
