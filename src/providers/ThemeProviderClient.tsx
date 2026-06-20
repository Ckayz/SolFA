// src/providers/ThemeProviderClient.tsx
"use client";

import { CssBaseline, ThemeProvider } from "@mui/material";
import * as React from "react";
import { createAppTheme } from "@/lib/theme";

type ColorMode = "light" | "dark";

/** Cookie Store API surface we use (some environments type `navigator.cookieStore` as `unknown`). */
type BrowserCookieStore = {
  set(details: {
    name: string;
    value: string;
    path?: string;
    maxAge?: number;
    sameSite?: "lax" | "strict" | "none";
  }): Promise<void>;
};

function getBrowserCookieStore(): BrowserCookieStore | undefined {
  if (typeof navigator === "undefined") return undefined;
  const raw = (navigator as Navigator & { cookieStore?: unknown }).cookieStore;
  if (
    raw !== null &&
    typeof raw === "object" &&
    "set" in raw &&
    typeof (raw as { set?: unknown }).set === "function"
  ) {
    return raw as BrowserCookieStore;
  }
  return undefined;
}

export const ColorModeContext = React.createContext<{
  mode: ColorMode;
  toggleColorMode: () => void;
}>(
  /* default value */ {
    mode: "dark",
    toggleColorMode: () => {},
  },
);

function getInitialMode(): ColorMode {
  // 1) Prefer persisted preference
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem("color-mode");
      if (stored === "light" || stored === "dark") return stored;
    } catch {}
  }

  // 2) Fallback to the <html> class set by the inline script in layout.tsx
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    return root.classList.contains("dark") ? "dark" : "light";
  }

  // 3) Final fallback: system preference
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
  ) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "dark";
  }

  return "dark";
}

export default function ThemeProviderClient({
  children,
  initialMode,
}: {
  children: React.ReactNode;
  initialMode?: ColorMode;
}) {
  const [mode, setMode] = React.useState<ColorMode>(
    () => initialMode ?? getInitialMode(),
  );

  React.useEffect(() => {
    const root = document.documentElement;

    // Single source of truth: only toggle "dark"
    root.classList.toggle("dark", mode === "dark");

    // Helps native controls match the active mode
    root.style.colorScheme = mode;

    try {
      window.localStorage.setItem("color-mode", mode);
    } catch {}

    const syncCookie = async () => {
      try {
        const cookieStore = getBrowserCookieStore();
        if (cookieStore) {
          await cookieStore.set({
            name: "color-mode",
            value: mode,
            path: "/",
            maxAge: 31536000,
            sameSite: "lax",
          });
          return;
        }
      } catch {}
      try {
        // biome-ignore lint/suspicious/noDocumentCookie: environments without Cookie Store API
        document.cookie = `color-mode=${mode};path=/;max-age=31536000;SameSite=Lax`;
      } catch {}
    };

    void syncCookie();
  }, [mode]);

  const theme = React.useMemo(() => createAppTheme(mode), [mode]);

  const toggleColorMode = React.useCallback(() => {
    setMode((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  return (
    <ColorModeContext.Provider value={{ mode, toggleColorMode }}>
      <ThemeProvider theme={theme}>
        <CssBaseline enableColorScheme />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}
