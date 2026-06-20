"use client";

import { useCallback } from "react";

import { useDepositModalStore } from "@/components/activity/modals/depositModalStore";
import { useWallet } from "@/providers/WalletContext";

/**
 * Open the dflow deposit flow. The connected Solana wallet IS the dflow trading
 * account, so "deposit" = fund that wallet. We open a modal showing the wallet
 * address + QR (send USDC straight to it — works with no Privy dashboard setup),
 * with a Privy card on-ramp button inside. If no wallet is connected yet, prompt
 * the Privy connect flow (Phantom / embedded) first.
 */
export function useDflowFunding() {
  const { solanaAddress, connectSolanaWallet } = useWallet();
  const setOpen = useDepositModalStore((s) => s.setOpen);

  const openDeposit = useCallback(() => {
    if (!solanaAddress) {
      void connectSolanaWallet();
      return;
    }
    setOpen(true);
  }, [solanaAddress, connectSolanaWallet, setOpen]);

  // SOL top-up uses the same modal (same address; the note covers USDC + SOL).
  const openDepositSol = openDeposit;

  return {
    openDeposit,
    openDepositSol,
    isReady: Boolean(solanaAddress),
  };
}
