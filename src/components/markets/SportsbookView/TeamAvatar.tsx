"use client";

import { Box, Typography, useTheme } from "@mui/material";
import { useEffect, useState } from "react";

type TeamAvatarProps = {
  teamName: string;
  logoUrl?: string | null;
  color?: string | null;
  size?: number;
  /** "circle" (default) crops into a circle; "flag" renders the raw logo. */
  shape?: "circle" | "flag";
};

// Muted palette that works on both dark and light themes
const FALLBACK_COLORS = [
  "#5C6BC0",
  "#42A5F5",
  "#26A69A",
  "#66BB6A",
  "#FFA726",
  "#EF5350",
  "#AB47BC",
  "#EC407A",
  "#7E57C2",
  "#29B6F6",
  "#26C6DA",
  "#8D6E63",
];

/** Deterministic color from team name */
function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

/** First letter of each word, max 2 chars */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function TeamAvatar({
  teamName,
  logoUrl,
  color,
  size = 28,
  shape = "circle",
}: TeamAvatarProps) {
  const [showLogo, setShowLogo] = useState(Boolean(logoUrl));

  useEffect(() => {
    setShowLogo(Boolean(logoUrl));
  }, [logoUrl]);

  if (logoUrl && showLogo) {
    return (
      <Box
        component="img"
        src={logoUrl}
        alt=""
        onError={() => setShowLogo(false)}
        sx={
          shape === "flag"
            ? {
                // Raw flag artwork — no circle crop, no backdrop.
                width: size,
                height: size,
                objectFit: "contain",
                flexShrink: 0,
              }
            : {
                width: size,
                height: size,
                borderRadius: "50%",
                objectFit: "cover",
                flexShrink: 0,
                bgcolor: "rgba(128,128,128,0.1)",
              }
        }
      />
    );
  }

  const bg = color || hashColor(teamName);

  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: "50%",
        bgcolor: bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Typography
        sx={{
          fontSize: size * 0.4,
          fontWeight: 700,
          color: "#fff",
          lineHeight: 1,
          userSelect: "none",
        }}
      >
        {initials(teamName)}
      </Typography>
    </Box>
  );
}

/** Neutral "Draw" avatar — an equals sign (two rounded bars) in a grey circle.
 *  Used for draw/tie outcomes, where a single team flag would be misleading. */
export function DrawAvatar({ size = 28 }: { size?: number }) {
  const theme = useTheme();
  const bar = {
    width: size * 0.42,
    height: Math.max(2, Math.round(size * 0.1)),
    borderRadius: size,
    bgcolor: theme.palette.text.secondary,
  };
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: "50%",
        bgcolor:
          theme.palette.mode === "dark"
            ? "rgba(255,255,255,0.1)"
            : "rgba(0,0,0,0.08)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: `${Math.round(size * 0.13)}px`,
        flexShrink: 0,
      }}
    >
      <Box sx={bar} />
      <Box sx={bar} />
    </Box>
  );
}
