import { isAddress } from "viem";

export type SelectableEvmWallet = {
  address: string;
  walletClientType?: string | null;
};

function isEvmAddress(
  value: string | null | undefined,
): value is `0x${string}` {
  return typeof value === "string" && isAddress(value);
}

export function hasNonWalletLogin(
  linkedAccounts: Array<{ type: string }> | null | undefined,
): boolean {
  return Boolean(
    linkedAccounts?.some(
      (account) => account.type !== "wallet" && account.type !== "smart_wallet",
    ),
  );
}

export function selectPrimaryEvmWallet<TWallet extends SelectableEvmWallet>({
  wallets,
  preferredAddress,
  usesNonWalletLogin,
}: {
  wallets: TWallet[];
  preferredAddress: string | null | undefined;
  usesNonWalletLogin: boolean;
}): TWallet | null {
  const normalizedPreferredAddress = String(
    preferredAddress ?? "",
  ).toLowerCase();
  const embedded =
    wallets.find(
      (candidate) =>
        candidate.walletClientType === "privy" &&
        isEvmAddress(candidate.address),
    ) ?? null;

  // Privy's current wallet is the strongest signal. Linked email/social
  // accounts alone should not move a wallet-login user onto embedded signing.
  const preferred =
    wallets.find(
      (candidate) =>
        candidate.address.toLowerCase() === normalizedPreferredAddress &&
        isEvmAddress(candidate.address),
    ) ?? null;
  if (preferred) return preferred;

  // Social/email sessions without a selected wallet stay on the embedded
  // wallet, so linked MetaMask accounts cannot steal app-managed flows.
  if (usesNonWalletLogin && embedded) return embedded;

  if (embedded) return embedded;

  return (
    wallets.find(
      (candidate) =>
        candidate.walletClientType !== "privy" &&
        isEvmAddress(candidate.address),
    ) ??
    wallets.find((candidate) => isEvmAddress(candidate.address)) ??
    null
  );
}
