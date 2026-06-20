"use client";

import {
  PrivyProvider,
  useConnectWallet,
  useCreateWallet,
  usePrivy,
  useWallets as usePrivyWallets,
  useSigners,
  useToken,
} from "@privy-io/react-auth";
import {
  toSolanaWalletConnectors,
  useCreateWallet as useCreateSolanaWallet,
  useSignMessage as useSolanaSignMessage,
  useSignTransaction as useSolanaSignTransaction,
  useWallets as useSolanaWallets,
} from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { Connection, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isAddress } from "viem";
import { mainnet } from "viem/chains";
import CustomAuthModal from "@/components/auth/CustomAuthModal";
import PrivyIframeReveal from "@/components/privy/PrivyIframeReveal";
import { api } from "@/lib/api/client";
import {
  type EmbeddedEvmCreationState,
  type EmbeddedEvmReadiness,
  resolveEmbeddedEvmWalletReadiness,
} from "@/lib/wallet/embeddedWalletReadiness";
import { AuthModalProvider, useAuthModal } from "@/providers/AuthModalContext";
import { privyAppearanceForMode } from "@/providers/privyAppearance";
import { ColorModeContext } from "@/providers/ThemeProviderClient";
import {
  type SolanaTransactionSignOptions,
  WalletContext,
} from "@/providers/WalletContext";
import {
  hasNonWalletLogin,
  selectPrimaryEvmWallet,
} from "@/providers/walletSelection";

const SOLANA_RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ??
  "https://api.mainnet-beta.solana.com";
const SOLANA_WS_URL = SOLANA_RPC_URL.replace(/^https:\/\//, "wss://").replace(
  /^http:\/\//,
  "ws://",
);

function isEvmAddress(
  value: string | null | undefined,
): value is `0x${string}` {
  return typeof value === "string" && isAddress(value);
}

function errorMessage(error: unknown): string {
  return typeof error === "string"
    ? error
    : String((error as { message?: string })?.message ?? error);
}

function isPrivyEmbeddedWalletAlreadyExistsError(error: unknown): boolean {
  const msg = errorMessage(error);
  return (
    msg.includes("embedded_wallet_already_exists") ||
    msg.includes("already_exists") ||
    msg.includes("already has an embedded wallet")
  );
}

type EmbeddedEvmWalletWaiter = {
  reject: (error: Error) => void;
  resolve: () => void;
  timeoutId: ReturnType<typeof setTimeout>;
};

function WalletContextProvider({ children }: { children: ReactNode }) {
  const [embeddedEvmCreationState, setEmbeddedEvmCreationState] =
    useState<EmbeddedEvmCreationState>("idle");
  const embeddedEvmCreatePromiseRef = useRef<Promise<void> | null>(null);
  const embeddedEvmWaitersRef = useRef<EmbeddedEvmWalletWaiter[]>([]);
  const [
    hasAttemptedSolanaEmbeddedWallet,
    setHasAttemptedSolanaEmbeddedWallet,
  ] = useState(false);

  const { openAuthModal } = useAuthModal();
  const { wallets, ready } = usePrivyWallets();
  const { wallets: solanaWallets } = useSolanaWallets();
  const { connectWallet } = useConnectWallet();
  const { getAccessToken } = useToken();
  const { signMessage } = useSolanaSignMessage();
  const { signTransaction } = useSolanaSignTransaction();
  const {
    authenticated,
    user,
    getAccessToken: getPrivyAccessToken,
  } = usePrivy();
  const { addSigners } = useSigners();

  const { createWallet } = useCreateWallet({
    onSuccess: () => {
      setEmbeddedEvmCreationState("creating");
    },
    onError: (error?: unknown) => {
      if (isPrivyEmbeddedWalletAlreadyExistsError(error)) {
        setEmbeddedEvmCreationState("creating");
        return;
      }
      console.error("Failed to create embedded EVM wallet:", error);
      setEmbeddedEvmCreationState("failed");
    },
  });
  const { createWallet: createSolanaWallet } = useCreateSolanaWallet();

  const preferredAddress = String(user?.wallet?.address ?? "").toLowerCase();
  const usesNonWalletLogin = useMemo(
    () => hasNonWalletLogin(user?.linkedAccounts),
    [user?.linkedAccounts],
  );
  const wallet = useMemo(() => {
    return selectPrimaryEvmWallet({
      wallets,
      preferredAddress,
      usesNonWalletLogin,
    });
  }, [wallets, preferredAddress, usesNonWalletLogin]);
  const embeddedEvmWallet = useMemo(
    () =>
      wallets.find(
        (candidate) =>
          candidate.walletClientType === "privy" &&
          isEvmAddress(candidate.address),
      ) ?? null,
    [wallets],
  );
  const eoaAddress =
    authenticated && wallet && isEvmAddress(wallet.address)
      ? wallet.address
      : undefined;
  const embeddedEvmAddress =
    authenticated &&
    embeddedEvmWallet &&
    isEvmAddress(embeddedEvmWallet.address)
      ? embeddedEvmWallet.address
      : undefined;
  const embeddedEvmWalletId = useMemo<string | null>(() => {
    if (!embeddedEvmAddress) return null;
    const embeddedWalletAccount = user?.linkedAccounts?.find(
      (account) =>
        account.type === "wallet" &&
        "walletClientType" in account &&
        (account as { walletClientType: string }).walletClientType ===
          "privy" &&
        "address" in account &&
        isEvmAddress((account as { address?: string }).address) &&
        (account as { address?: string }).address?.toLowerCase() ===
          embeddedEvmAddress.toLowerCase(),
    ) as { id?: string } | undefined;
    return embeddedWalletAccount?.id ?? null;
  }, [embeddedEvmAddress, user?.linkedAccounts]);
  const embeddedEvmReadiness = useMemo(
    () =>
      resolveEmbeddedEvmWalletReadiness({
        authenticated,
        walletsReady: ready,
        hasEmbeddedEvmWallet: Boolean(embeddedEvmWallet),
        embeddedEvmAddress,
        embeddedEvmWalletId,
        creationState: embeddedEvmCreationState,
      }),
    [
      authenticated,
      ready,
      embeddedEvmWallet,
      embeddedEvmAddress,
      embeddedEvmWalletId,
      embeddedEvmCreationState,
    ],
  );
  const embeddedEvmReadinessRef = useRef(embeddedEvmReadiness);
  const embeddedEvmStatus = embeddedEvmReadiness.status;
  const walletId = useMemo<string | null>(() => {
    const activeWalletAccount = user?.linkedAccounts?.find(
      (account) =>
        account.type === "wallet" &&
        "address" in account &&
        isEvmAddress((account as { address?: string }).address) &&
        (account as { address?: string }).address?.toLowerCase() ===
          eoaAddress?.toLowerCase(),
    ) as { id?: string } | undefined;
    if (activeWalletAccount?.id) {
      return activeWalletAccount.id;
    }

    const isExternalActiveWallet =
      wallet?.walletClientType != null && wallet.walletClientType !== "privy";
    if (isExternalActiveWallet) {
      return null;
    }

    const embeddedWalletAccount = user?.linkedAccounts?.find(
      (a) =>
        a.type === "wallet" &&
        "walletClientType" in a &&
        (a as { walletClientType: string }).walletClientType === "privy" &&
        "address" in a &&
        isEvmAddress((a as { address?: string }).address),
    ) as { id?: string } | undefined;
    return embeddedWalletAccount?.id ?? null;
  }, [user?.linkedAccounts, eoaAddress, wallet]);
  const solanaWalletId = useMemo<string | null>(() => {
    const solanaAccount = user?.linkedAccounts?.find(
      (a) =>
        a.type === "wallet" &&
        "walletClientType" in a &&
        (a as { walletClientType: string }).walletClientType === "privy" &&
        "chainType" in a &&
        (a as { chainType: string }).chainType === "solana",
    ) as { id?: string } | undefined;
    return solanaAccount?.id ?? null;
  }, [user?.linkedAccounts]);
  const linkedEmbeddedSolanaAddress = useMemo<string | null>(() => {
    const solanaAccount = user?.linkedAccounts?.find(
      (a) =>
        a.type === "wallet" &&
        "walletClientType" in a &&
        (a as { walletClientType: string }).walletClientType === "privy" &&
        "chainType" in a &&
        (a as { chainType: string }).chainType === "solana" &&
        "address" in a,
    ) as { address?: string } | undefined;
    return solanaAccount?.address ?? null;
  }, [user?.linkedAccounts]);
  const activeSolanaWallet = useMemo(() => {
    if (solanaWallets.length === 0) return null;
    const linkedEmbedded = linkedEmbeddedSolanaAddress
      ? solanaWallets.find(
          (candidate) =>
            candidate.address.toLowerCase() ===
            linkedEmbeddedSolanaAddress.toLowerCase(),
        )
      : null;
    if (linkedEmbedded) return linkedEmbedded;

    const preferred = solanaWallets.find(
      (candidate) => candidate.address.toLowerCase() === preferredAddress,
    );
    return preferred ?? solanaWallets[0];
  }, [solanaWallets, preferredAddress, linkedEmbeddedSolanaAddress]);
  const solanaAddress =
    activeSolanaWallet?.address ?? linkedEmbeddedSolanaAddress;
  const solanaConnection = useMemo(
    () => new Connection(SOLANA_RPC_URL, "confirmed"),
    [],
  );
  const isSolanaConnected = Boolean(activeSolanaWallet && solanaAddress);

  const requestEmbeddedEvmWalletCreation = useCallback(
    async (
      readiness: EmbeddedEvmReadiness = embeddedEvmReadinessRef.current,
    ) => {
      const currentReadiness = readiness;
      if (currentReadiness.ready || currentReadiness.action !== "create") {
        return;
      }

      if (embeddedEvmCreatePromiseRef.current) {
        return embeddedEvmCreatePromiseRef.current;
      }

      setEmbeddedEvmCreationState("creating");
      const createPromise = (async () => {
        try {
          await createWallet();
        } catch (error) {
          if (isPrivyEmbeddedWalletAlreadyExistsError(error)) return;
          setEmbeddedEvmCreationState("failed");
          throw error;
        }
      })().finally(() => {
        embeddedEvmCreatePromiseRef.current = null;
      });

      embeddedEvmCreatePromiseRef.current = createPromise;
      return createPromise;
    },
    [createWallet],
  );

  const ensureEmbeddedEvmWallet = useCallback(async () => {
    const initialReadiness = embeddedEvmReadiness;
    if (initialReadiness.ready) return;

    if (initialReadiness.reason === "not_authenticated") {
      throw new Error("Connect wallet to continue.");
    }

    if (initialReadiness.reason === "wallets_loading") {
      throw new Error("Wallets are still loading. Please try again.");
    }

    if (initialReadiness.reason === "creation_failed") {
      throw new Error("Unable to prepare embedded wallet.");
    }

    if (initialReadiness.action === "create") {
      await requestEmbeddedEvmWalletCreation(initialReadiness);
    }

    const afterCreateReadiness = embeddedEvmReadinessRef.current;
    if (afterCreateReadiness.ready) return;
    if (afterCreateReadiness.status === "failed") {
      throw new Error("Unable to prepare embedded wallet.");
    }

    await new Promise<void>((resolve, reject) => {
      const waiter: EmbeddedEvmWalletWaiter = {
        resolve,
        reject,
        timeoutId: setTimeout(() => {
          embeddedEvmWaitersRef.current = embeddedEvmWaitersRef.current.filter(
            (item) => item !== waiter,
          );
          reject(
            new Error(
              "Preparing embedded wallet took too long. Please try again.",
            ),
          );
        }, 15_000),
      };
      embeddedEvmWaitersRef.current.push(waiter);
    });
  }, [embeddedEvmReadiness, requestEmbeddedEvmWalletCreation]);

  useEffect(() => {
    embeddedEvmReadinessRef.current = embeddedEvmReadiness;

    if (embeddedEvmReadiness.ready) {
      const waiters = embeddedEvmWaitersRef.current.splice(0);
      for (const waiter of waiters) {
        clearTimeout(waiter.timeoutId);
        waiter.resolve();
      }
      return;
    }

    if (embeddedEvmReadiness.status === "failed") {
      const waiters = embeddedEvmWaitersRef.current.splice(0);
      for (const waiter of waiters) {
        clearTimeout(waiter.timeoutId);
        waiter.reject(new Error("Unable to prepare embedded wallet."));
      }
    }
  }, [embeddedEvmReadiness]);

  useEffect(() => {
    if (authenticated) return;
    setEmbeddedEvmCreationState("idle");
  }, [authenticated]);

  useEffect(() => {
    if (!ready || !authenticated || !user?.id) {
      return;
    }

    let cancelled = false;
    const retryDelaysMs = [0, 500, 1500, 3000, 5000];

    async function syncIdentityWithRetry() {
      for (const delayMs of retryDelaysMs) {
        if (cancelled) return;
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          if (cancelled) return;
        }

        try {
          const accessToken = await getAccessToken();
          if (!accessToken || cancelled) continue;

          await api.post(
            "/auth/sync-identity",
            {},
            {
              headers: {
                authorization: `Bearer ${accessToken}`,
              },
              suppressErrorLog: true,
            },
          );
          if (cancelled) return;

          return;
        } catch (error) {
          if (!cancelled) {
            console.warn(
              "[WalletProvider] identity sync failed (non-blocking):",
              error,
            );
          }
        }
      }
    }

    void syncIdentityWithRetry();

    return () => {
      cancelled = true;
    };
  }, [authenticated, ready, user?.id, getAccessToken]);

  useEffect(() => {
    if (embeddedEvmReadiness.action !== "create") return;

    const id = setTimeout(() => {
      void requestEmbeddedEvmWalletCreation().catch((error: unknown) => {
        if (!isPrivyEmbeddedWalletAlreadyExistsError(error)) {
          console.error("Failed to create embedded EVM wallet:", error);
        }
      });
    }, 0);

    return () => clearTimeout(id);
  }, [embeddedEvmReadiness.action, requestEmbeddedEvmWalletCreation]);

  useEffect(() => {
    if (!authenticated || !ready) return;
    if (hasAttemptedSolanaEmbeddedWallet) return;
    if (solanaWallets.length > 0) return;

    const id = setTimeout(() => {
      setHasAttemptedSolanaEmbeddedWallet(true);
      createSolanaWallet().catch((error: unknown) => {
        const msg =
          typeof error === "string"
            ? error
            : String((error as { message?: string })?.message ?? error);
        if (
          !msg.includes("embedded_wallet_already_exists") &&
          !msg.includes("already_exists") &&
          !msg.includes("already has an embedded wallet")
        ) {
          console.error("Failed to create embedded Solana wallet:", error);
        }
      });
    }, 0);

    return () => clearTimeout(id);
  }, [
    authenticated,
    ready,
    solanaWallets.length,
    hasAttemptedSolanaEmbeddedWallet,
    createSolanaWallet,
  ]);

  // Auto-delegation: call addSigners() once per embedded address on login so the server
  // can sign on behalf of this wallet via PRIVY_AUTHORIZATION_PRIVATE_KEY.
  // Required before any server-side signing (withdrawal relay, sponsored tx).
  useEffect(() => {
    if (!authenticated || !embeddedEvmAddress) return;

    const signerId = process.env.NEXT_PUBLIC_PRIVY_SIGNER_ID;
    if (!signerId) return;

    const storageKey = `delegation_done_${embeddedEvmAddress.toLowerCase()}`;
    if (localStorage.getItem(storageKey) === "true") return;

    const id = setTimeout(async () => {
      try {
        if (!embeddedEvmWallet) return;

        try {
          await addSigners({
            address: embeddedEvmWallet.address,
            signers: [{ signerId }] as Parameters<
              typeof addSigners
            >[0]["signers"],
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (!msg.toLowerCase().includes("duplicate")) throw err;
        }

        localStorage.setItem(storageKey, "true");
      } catch (err) {
        console.warn(
          "[WalletProvider] auto-delegation failed (non-blocking):",
          err,
        );
      }
    }, 0);

    return () => clearTimeout(id);
  }, [authenticated, embeddedEvmAddress, addSigners, embeddedEvmWallet]);

  // Auto-delegation for Solana: register the server signer on the embedded Solana wallet so the
  // server can sign sponsored transactions with PRIVY_AUTHORIZATION_PRIVATE_KEY (key-only auth,
  // same pattern as EVM). Tracked per Solana address in localStorage.
  useEffect(() => {
    if (!authenticated || !solanaAddress) return;

    const signerId = process.env.NEXT_PUBLIC_PRIVY_SIGNER_ID;
    if (!signerId) return;

    const storageKey = `solana_delegation_done_${solanaAddress}`;
    if (localStorage.getItem(storageKey) === "true") return;

    // activeSolanaWallet is already solanaWallets[0] — use it directly since
    // walletClientType is not reliably set on Solana wallet objects.
    const solanaPriwyWallet = activeSolanaWallet;
    if (!solanaPriwyWallet) return;

    const id = setTimeout(async () => {
      try {
        await addSigners({
          address: solanaPriwyWallet.address,
          signers: [{ signerId }] as Parameters<
            typeof addSigners
          >[0]["signers"],
        });
        localStorage.setItem(storageKey, "true");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.toLowerCase().includes("duplicate")) {
          localStorage.setItem(storageKey, "true");
        } else {
          console.warn(
            "[WalletProvider] solana delegation failed (non-blocking):",
            err,
          );
        }
      }
    }, 0);

    return () => clearTimeout(id);
  }, [authenticated, solanaAddress, addSigners, activeSolanaWallet]);

  const connectSolanaWallet = useCallback(async () => {
    if (!authenticated) {
      if (ready) {
        openAuthModal();
      }
      return;
    }
    connectWallet({ walletChainType: "solana-only" });
  }, [authenticated, ready, openAuthModal, connectWallet]);

  const signSolanaMessage = useCallback(
    async (message: Uint8Array) => {
      if (!activeSolanaWallet) {
        throw new Error("Connect wallet to continue.");
      }
      const output = await signMessage({
        message,
        wallet: activeSolanaWallet,
      });
      return output.signature;
    },
    [activeSolanaWallet, signMessage],
  );

  const signSolanaTransaction = useCallback(
    async (
      tx: VersionedTransaction,
      options?: SolanaTransactionSignOptions,
    ) => {
      if (!activeSolanaWallet) {
        throw new Error("Connect wallet to continue.");
      }
      const output = await signTransaction({
        transaction: tx.serialize(),
        wallet: activeSolanaWallet,
        chain: "solana:mainnet",
        options:
          typeof options?.showWalletUIs === "boolean"
            ? { uiOptions: { showWalletUIs: options.showWalletUIs } }
            : undefined,
      });
      return VersionedTransaction.deserialize(output.signedTransaction);
    },
    [activeSolanaWallet, signTransaction],
  );

  const signAndSendSolanaTransaction = useCallback(
    async (tx: VersionedTransaction) => {
      if (!activeSolanaWallet || !solanaWalletId) {
        throw new Error("Connect wallet to continue.");
      }
      /** Privy `user_jwts` / wallets authenticate expects the *access* token, not the identity token. */
      const userJwt = (await getPrivyAccessToken()) ?? (await getAccessToken());
      const serialized = tx.serialize();
      const base64Tx = Buffer.from(serialized).toString("base64");
      // PrivyAuthGuard reads the token from `Authorization: Bearer <token>`.
      // Body must match SolanaSponsoredTxDto exactly — `forbidNonWhitelisted`
      // rejects extras like the legacy `userJwt` field.
      const data = await api.post<{
        success: boolean;
        signature?: string;
        error?: string;
      }>(
        "/wallet/solana-sponsored-tx",
        {
          walletId: solanaWalletId,
          transaction: base64Tx,
        },
        { accessToken: userJwt },
      );
      if (!data.success || !data.signature) {
        throw new Error(data.error ?? "Transaction failed");
      }
      return new Uint8Array(bs58.decode(data.signature));
    },
    [activeSolanaWallet, getAccessToken, getPrivyAccessToken, solanaWalletId],
  );

  return (
    <WalletContext.Provider
      value={{
        eoaAddress,
        embeddedEvmAddress,
        embeddedEvmWalletId,
        embeddedEvmStatus,
        ensureEmbeddedEvmWallet,
        walletId,
        solanaAddress,
        isSolanaConnected,
        solanaConnection,
        connectSolanaWallet,
        signSolanaMessage,
        signSolanaTransaction,
        signAndSendSolanaTransaction,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export default function WalletProvider({ children }: { children: ReactNode }) {
  const { mode } = useContext(ColorModeContext);

  return (
    <PrivyProvider
      appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID as string}
      config={{
        // SolFA is Kalshi-only (Solana). Privy still creates an embedded EVM
        // wallet on login, so it needs *a* default EVM chain — mainnet is a
        // harmless placeholder since we never trade on EVM here.
        defaultChain: mainnet,
        loginMethods: ["wallet", "email", "google", "twitter"],
        supportedChains: [mainnet],
        embeddedWallets: {
          ethereum: {
            createOnLogin: "all-users",
          },
        },
        // Enable external Solana wallets (Phantom / Solflare / Backpack …) so
        // users can connect their own wallet as the dflow trading account, in
        // addition to the Privy embedded wallet.
        externalWallets: {
          solana: { connectors: toSolanaWalletConnectors() },
        },
        solana: {
          rpcs: {
            "solana:mainnet": {
              rpc: createSolanaRpc(SOLANA_RPC_URL),
              rpcSubscriptions: createSolanaRpcSubscriptions(SOLANA_WS_URL),
              blockExplorerUrl: "https://solscan.io/",
            },
          },
        },
        appearance: {
          ...privyAppearanceForMode(mode),
        },
      }}
    >
      <AuthModalProvider>
        <WalletContextProvider>
          {children}
          <CustomAuthModal />
        </WalletContextProvider>
        <PrivyIframeReveal />
      </AuthModalProvider>
    </PrivyProvider>
  );
}
