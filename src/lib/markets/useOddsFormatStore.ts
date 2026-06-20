"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { OddsFormat } from "./oddsFormat";

type OddsFormatState = {
  format: OddsFormat;
  setFormat: (format: OddsFormat) => void;
};

export const useOddsFormatStore = create<OddsFormatState>()(
  persist(
    (set) => ({
      format: "cents",
      setFormat: (format) => set({ format }),
    }),
    {
      name: "solfa-odds-format",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ format: state.format }),
    },
  ),
);
