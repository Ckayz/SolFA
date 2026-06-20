"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Shared, persisted venue selection for the World Cup section — so the venue a
 * user picks on the list carries into the match detail page (and survives a
 * refresh) until they change it. `mode === "best"` lets the panel auto-pick the
 * best venue; `"fixed"` pins `provider`. `provider` is a provider key string
 * (compatible with ProviderId / MarketProvider / TradeProvider unions).
 */
type WorldCupVenueState = {
  mode: "best" | "fixed";
  provider: string | null;
  setVenue: (mode: "best" | "fixed", provider: string | null) => void;
};

export const useWorldCupVenueStore = create<WorldCupVenueState>()(
  persist(
    (set) => ({
      mode: "best",
      provider: null,
      setVenue: (mode, provider) =>
        set({ mode, provider: mode === "fixed" ? provider : null }),
    }),
    {
      name: "solfa-wc-venue",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ mode: state.mode, provider: state.provider }),
    },
  ),
);
