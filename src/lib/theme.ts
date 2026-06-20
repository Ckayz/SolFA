// src/lib/theme.ts

import type { PaletteMode } from "@mui/material";
import { createTheme } from "@mui/material/styles";

export const BRAND_RED = "#c41e3a";
const DARK_TEXT_PRIMARY = "rgba(255,255,255,0.76)";
const DARK_TEXT_SECONDARY = "rgba(255,255,255,0.56)";
const DARK_TEXT_DISABLED = "rgba(255,255,255,0.38)";
const LIGHT_TEXT_PRIMARY = "rgba(17,24,39,0.76)";
const LIGHT_TEXT_SECONDARY = "rgba(17,24,39,0.56)";
const LIGHT_TEXT_DISABLED = "rgba(17,24,39,0.38)";
const ON_BRAND_RED = "rgba(255,255,255,0.82)";
const ON_BRAND_RED_HOVER = "rgba(255,255,255,0.92)";
const ON_BRAND_RED_DISABLED = "rgba(255,255,255,0.56)";
const ON_WARNING = "rgba(17,24,39,0.82)";
const APP_FONT_SANS = [
  "var(--font-geist-sans)",
  "system-ui",
  "sans-serif",
].join(",");

// Module augmentation: add custom palette tokens accessible via theme.palette.custom
declare module "@mui/material/styles" {
  interface Palette {
    custom: {
      positiveChange: string;
      sparklineGreen: string;
      polymarketBlue: string;
      headerBorder: string;
      navDivider: string;
      imagePlaceholder: string;
      cardFill: string;
      cardBorder: string;
      activeNavUnderline: string;
      arbitrageGradient: string;
    };
    gradients: {
      rainbow: string | undefined;
    };
  }
  interface PaletteOptions {
    custom?: {
      positiveChange?: string;
      sparklineGreen?: string;
      polymarketBlue?: string;
      headerBorder?: string;
      navDivider?: string;
      imagePlaceholder?: string;
      cardFill?: string;
      cardBorder?: string;
      activeNavUnderline?: string;
      arbitrageGradient?: string;
    };
    gradients?: {
      rainbow?: string | undefined;
    };
  }
}

const commonOptions = {
  shape: { borderRadius: 5 },
  typography: {
    fontFamily: APP_FONT_SANS,
    fontWeightLight: 400,
    fontWeightRegular: 400,
    fontWeightMedium: 500,
    fontWeightBold: 600,
    h1: { fontWeight: 600 },
    h2: { fontWeight: 600 },
    h3: { fontWeight: 600 },
    h4: { fontWeight: 600 },
    h5: { fontWeight: 600 },
    h6: { fontWeight: 600 },
    subtitle1: { fontWeight: 500 },
    subtitle2: { fontWeight: 500 },
    button: {
      fontWeight: 500,
      textTransform: "none",
    },
    overline: {
      fontWeight: 500,
    },
  },
};

// Pull in the existing hard-coded colors and map them onto the palette
const getPalette = (mode: PaletteMode) => {
  if (mode === "dark") {
    // Dark mode: updated to match Figma design
    return {
      mode,
      primary: {
        main: BRAND_RED,
        contrastText: ON_BRAND_RED,
      },
      background: {
        // Updated: #0B0B0C → #101010 (slightly lighter dark bg per Figma)
        default: "#101010",
        // Updated: #111214 → #1A1A1A (flat card background per Figma)
        paper: "#1A1A1A",
      },
      text: {
        primary: DARK_TEXT_PRIMARY,
        secondary: DARK_TEXT_SECONDARY,
        disabled: DARK_TEXT_DISABLED,
      },
      // Updated: #1a1d21 → #353535 (more visible dividers per Figma)
      divider: "#353535",
      success: {
        // Updated: #16a34a → #00C853 (brighter green per Figma)
        main: "#00C853",
        light: "#4ade80",
        dark: "#15803d",
        contrastText: ON_BRAND_RED,
      },
      error: {
        main: "#C62828",
        light: "#e8a0aa",
        dark: "#9a1530",
        contrastText: ON_BRAND_RED,
      },
      warning: {
        main: "#f59e0b",
        contrastText: ON_WARNING,
      },
      info: {
        main: "#3b82f6",
        contrastText: ON_BRAND_RED,
      },
      // theme-specific gradients placed on the palette for consistent access
      gradients: {
        rainbow:
          "linear-gradient(90deg, #f6d365, #fda085, #fbc2eb, #a18cd1, #84fab0, #8fd3f4)",
      },
      // Custom tokens for Figma design (dark mode)
      custom: {
        positiveChange: "#00FFA3",
        sparklineGreen: "#09C285",
        polymarketBlue: "#2E5CFF",
        headerBorder: "#4D4D4D",
        navDivider: "#3B4754",
        imagePlaceholder: "#162022",
        cardFill:
          "linear-gradient(145deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0.01) 100%)",
        cardBorder:
          "linear-gradient(145deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.04) 100%)",
        activeNavUnderline: `linear-gradient(90deg, ${BRAND_RED} 0%, #ff4d6a 100%)`,
        arbitrageGradient:
          "linear-gradient(90deg, #f6d365, #fda085, #fbc2eb, #a18cd1, #84fab0, #8fd3f4)",
      },
    };
  }

  // Light mode: map to your CSS variables from globals.css
  return {
    mode,
    primary: {
      main: BRAND_RED,
      contrastText: ON_BRAND_RED,
    },
    background: {
      // matches :root --background
      default: "#f9fafb",
      // standard light cards / tables
      paper: "#ffffff",
    },
    text: {
      // matches :root --foreground
      primary: LIGHT_TEXT_PRIMARY,
      secondary: LIGHT_TEXT_SECONDARY,
      disabled: LIGHT_TEXT_DISABLED,
    },
    divider: "#e5e7eb",
    success: {
      main: "#16a34a",
      light: "#4ade80",
      dark: "#15803d",
      contrastText: ON_BRAND_RED,
    },
    error: {
      main: BRAND_RED,
      light: "#e8a0aa",
      dark: "#9a1530",
      contrastText: ON_BRAND_RED,
    },
    warning: {
      main: "#f59e0b",
      contrastText: ON_WARNING,
    },
    info: {
      main: "#2563eb",
      contrastText: ON_BRAND_RED,
    },
    gradients: {
      rainbow: undefined,
    },
    // Custom tokens for light mode (sensible equivalents)
    custom: {
      positiveChange: "#16a34a",
      sparklineGreen: "#16a34a",
      polymarketBlue: "#2E5CFF",
      headerBorder: "#e5e7eb",
      navDivider: "#e5e7eb",
      imagePlaceholder: "#f3f4f6",
      cardFill: "#ffffff",
      cardBorder: "#e5e7eb",
      activeNavUnderline: BRAND_RED,
      arbitrageGradient:
        "linear-gradient(90deg, #f6d365, #fda085, #fbc2eb, #a18cd1, #84fab0, #8fd3f4)",
    },
  };
};

export const createAppTheme = (mode: PaletteMode) =>
  createTheme({
    palette: getPalette(mode),
    spacing: (factor: number) => `${0.5 * factor}rem`,
    ...commonOptions,
    components: {
      MuiPaper: {
        styleOverrides: {
          root: () => ({
            backgroundImage: "none",
          }),
        },
      },
      MuiBackdrop: {
        styleOverrides: {
          root: ({ theme }) => ({
            backdropFilter: "blur(8px)",
            backgroundColor:
              theme.palette.mode === "dark"
                ? "rgba(0,0,0,0.72)"
                : "rgba(17,24,39,0.20)",
          }),
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: ({ theme }) => ({
            backgroundImage: "none",
            backgroundColor: theme.palette.background.paper,
            border: `1px solid ${theme.palette.divider}`,
            borderRadius: 12,
            boxShadow: "0 1.5rem 5rem rgba(0,0,0,0.6)",
          }),
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: "1rem 1.25rem",
            fontWeight: 600,
            borderBottom: `1px solid ${theme.palette.divider}`,
          }),
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: "1rem 1.25rem",
            color: theme.palette.text.secondary,
          }),
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: "1rem 1.25rem",
            borderTop: `1px solid ${theme.palette.divider}`,
          }),
        },
      },
      MuiTextField: {
        defaultProps: {
          variant: "outlined",
          size: "small",
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: ({ theme }) => ({
            borderRadius: 10,
            backgroundColor:
              theme.palette.mode === "dark"
                ? "rgba(255,255,255,0.04)"
                : theme.palette.background.paper,
            "& .MuiOutlinedInput-notchedOutline": {
              borderColor: theme.palette.divider,
            },
            "&:hover .MuiOutlinedInput-notchedOutline": {
              borderColor: theme.palette.text.secondary,
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              borderColor: BRAND_RED,
            },
          }),
          input: {
            padding: "0.625rem 0.75rem",
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: ({ theme }) => ({
            color: theme.palette.text.secondary,
            "&.Mui-focused": {
              color: BRAND_RED,
            },
          }),
        },
      },
      MuiFormHelperText: {
        styleOverrides: {
          root: {
            marginLeft: 0,
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            fontWeight: 500,
            textTransform: "none",
          },
          containedPrimary: () => ({
            fontWeight: 600,
            backgroundColor: BRAND_RED,
            color: ON_BRAND_RED,
            "&:hover": {
              backgroundColor: "#a81832",
              color: ON_BRAND_RED_HOVER,
            },
            "&.Mui-disabled": {
              color: ON_BRAND_RED_DISABLED,
            },
          }),
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            fontWeight: 500,
            textTransform: "none",
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          label: {
            fontWeight: 500,
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            fontWeight: 500,
          },
        },
      },
    },
  });
