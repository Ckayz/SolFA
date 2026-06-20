import { create } from "zustand";

type DepositModalState = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

/** Tiny store toggling the dflow deposit modal (opened from Header + trade panel). */
export const useDepositModalStore = create<DepositModalState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
