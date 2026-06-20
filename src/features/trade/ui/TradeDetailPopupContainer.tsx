"use client";

// TODO(solfa): Placeholder popup. The full predictefy TradeDetailPopupContainer
// renders the entire TradeDetailView (charts, orderbook, cross-venue compare),
// which is out of scope for the Kalshi list-first build. Phase D should replace
// this with a real Kalshi detail/trade popup.

import { X } from "lucide-react";
import { useEffect } from "react";
import type { TradePopupPayload } from "@/features/trade/model";

export type OpenPayload = TradePopupPayload;

type Props = {
  open: boolean;
  onClose: () => void;
  payload: OpenPayload | null;
};

export function TradeDetailPopupContainer({ open, onClose, payload }: Props) {
  useEffect(() => {
    if (!open) return;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
    };
  }, [open]);

  if (!open || !payload) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        aria-label="Close popup"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-md rounded-2xl border border-white/10 bg-neutral-900 p-6 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-black/60 text-white"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="text-sm opacity-80">
          {/* TODO(solfa): Kalshi trade detail popup not yet implemented. */}
          Trade detail coming soon.
        </div>
      </div>
    </div>
  );
}
