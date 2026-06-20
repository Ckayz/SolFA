export type EmbeddedEvmStatus = "idle" | "creating" | "ready" | "failed";

export type EmbeddedEvmCreationState = Exclude<EmbeddedEvmStatus, "ready">;

export type EmbeddedEvmReadinessAction = "none" | "create" | "wait";

export type EmbeddedEvmReadinessReason =
  | "not_authenticated"
  | "wallets_loading"
  | "wallet_missing"
  | "wallet_address_missing"
  | "wallet_id_missing"
  | "creation_failed"
  | "ready";

export type EmbeddedEvmReadiness = {
  action: EmbeddedEvmReadinessAction;
  reason: EmbeddedEvmReadinessReason;
  ready: boolean;
  status: EmbeddedEvmStatus;
};

export function resolveEmbeddedEvmWalletReadiness({
  authenticated,
  walletsReady,
  hasEmbeddedEvmWallet,
  embeddedEvmAddress,
  embeddedEvmWalletId,
  creationState,
}: {
  authenticated: boolean;
  walletsReady: boolean;
  hasEmbeddedEvmWallet: boolean;
  embeddedEvmAddress: string | null | undefined;
  embeddedEvmWalletId: string | null | undefined;
  creationState: EmbeddedEvmCreationState;
}): EmbeddedEvmReadiness {
  if (!authenticated) {
    return {
      action: "wait",
      reason: "not_authenticated",
      ready: false,
      status: "idle",
    };
  }

  if (!walletsReady) {
    return {
      action: "wait",
      reason: "wallets_loading",
      ready: false,
      status: "idle",
    };
  }

  if (
    hasEmbeddedEvmWallet &&
    Boolean(embeddedEvmAddress) &&
    Boolean(embeddedEvmWalletId)
  ) {
    return {
      action: "none",
      reason: "ready",
      ready: true,
      status: "ready",
    };
  }

  if (creationState === "failed") {
    return {
      action: "wait",
      reason: "creation_failed",
      ready: false,
      status: "failed",
    };
  }

  if (!hasEmbeddedEvmWallet) {
    return {
      action: creationState === "creating" ? "wait" : "create",
      reason: "wallet_missing",
      ready: false,
      status: "creating",
    };
  }

  // Privy can expose the wallet object before linked account metadata catches up.
  if (!embeddedEvmAddress) {
    return {
      action: "wait",
      reason: "wallet_address_missing",
      ready: false,
      status: "creating",
    };
  }

  return {
    action: "wait",
    reason: "wallet_id_missing",
    ready: false,
    status: "creating",
  };
}
