"use client";

import type { Connection, VersionedTransaction } from "@solana/web3.js";
import { createContext, useContext } from "react";
import type { EmbeddedEvmStatus } from "@/lib/wallet/embeddedWalletReadiness";

export type SolanaTransactionSignOptions = {
  showWalletUIs?: boolean;
};

export interface WalletContextType {
  // Privy EVM identity. SolFA is Kalshi-only (Solana deposits) but Privy still
  // creates an embedded EVM wallet on login, and downstream wallet-target
  // resolvers read these fields. EVM *trading* (ethers signer / viem clients /
  // Polygon switching) was removed — see TODO(solfa) notes in WalletProvider.
  eoaAddress: `0x${string}` | undefined;
  embeddedEvmAddress: `0x${string}` | undefined;
  embeddedEvmWalletId: string | null;
  embeddedEvmStatus: EmbeddedEvmStatus;
  ensureEmbeddedEvmWallet: () => Promise<void>;
  walletId: string | null;
  // --- Solana (dflow deposit / Kalshi backbone) ---
  solanaAddress: string | null;
  isSolanaConnected: boolean;
  solanaConnection: Connection | null;
  connectSolanaWallet: () => Promise<void>;
  signSolanaMessage: (message: Uint8Array) => Promise<Uint8Array>;
  signSolanaTransaction: (
    tx: VersionedTransaction,
    options?: SolanaTransactionSignOptions,
  ) => Promise<VersionedTransaction>;
  signAndSendSolanaTransaction: (
    tx: VersionedTransaction,
  ) => Promise<Uint8Array>;
}

export const WalletContext = createContext<WalletContextType>({
  eoaAddress: undefined,
  embeddedEvmAddress: undefined,
  embeddedEvmWalletId: null,
  embeddedEvmStatus: "idle",
  ensureEmbeddedEvmWallet: async () => {},
  walletId: null,
  solanaAddress: null,
  isSolanaConnected: false,
  solanaConnection: null,
  connectSolanaWallet: async () => {},
  signSolanaMessage: async () => {
    throw new Error("Solana wallet is not connected.");
  },
  signSolanaTransaction: async () => {
    throw new Error("Solana wallet is not connected.");
  },
  signAndSendSolanaTransaction: async () => {
    throw new Error("Solana wallet is not connected.");
  },
});

export function useWallet() {
  return useContext(WalletContext);
}
