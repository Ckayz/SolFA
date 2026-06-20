import type { PrivyClientConfig } from "@privy-io/react-auth";

type ColorMode = "light" | "dark";
type PrivyAppearance = Pick<
  NonNullable<PrivyClientConfig["appearance"]>,
  "theme" | "accentColor" | "landingHeader" | "loginMessage"
>;

const PRIVY_APPEARANCE_BY_MODE = {
  dark: {
    theme: "#0C0C0C",
    accentColor: "#F2F2F2",
    // Do not pass `logo` here. Privy injects a hidden preload image for it,
    // which can reorder with Emotion's server style tag during hydration.
    landingHeader: "",
    loginMessage: "Sign in to start trading on prediction markets.",
  },
  light: {
    theme: "#FFFFFF",
    accentColor: "#141414",
    // Do not pass `logo` here. Privy injects a hidden preload image for it,
    // which can reorder with Emotion's server style tag during hydration.
    landingHeader: "",
    loginMessage: "Sign in to start trading on prediction markets.",
  },
} satisfies Record<ColorMode, PrivyAppearance>;

export function privyAppearanceForMode(mode: ColorMode): PrivyAppearance {
  return PRIVY_APPEARANCE_BY_MODE[mode];
}
