"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type {
  DflowBalanceResponse,
  DflowMintBalance,
} from "@/lib/kalshi/dflowBalances";
import { MOCK_TRADING, useMockTrading } from "@/lib/mock/mockTrading";
import { useWallet } from "@/providers/WalletContext";

export type { DflowMintBalance } from "@/lib/kalshi/dflowBalances";

type State = {
  byMint: Map<string, DflowMintBalance>;
  usdcBalance: number;
  solBalance: number;
  loading: boolean;
  hasLoadedOnce: boolean;
  error: string | null;
  refetch: () => Promise<void>;
};

type DflowBalanceSnapshot = Pick<
  State,
  "byMint" | "usdcBalance" | "solBalance"
>;

const EMPTY_DFLOW_BALANCES: DflowBalanceSnapshot = {
  byMint: new Map(),
  usdcBalance: 0,
  solBalance: 0,
};

export function dflowBalancesQueryKey(
  solanaAddress: string | null | undefined,
) {
  return ["dflow-balances", solanaAddress ?? null] as const;
}

export function useDflowBalances(): State {
  const { solanaAddress } = useWallet();
  const mockUsdc = useMockTrading((s) => s.usdc);
  const mockSol = useMockTrading((s) => s.sol);

  const query = useQuery({
    queryKey: dflowBalancesQueryKey(solanaAddress),
    enabled: Boolean(solanaAddress),
    staleTime: 5_000,
    refetchOnWindowFocus: true,
    retry: 2,
    placeholderData: (previousData) => previousData,
    queryFn: async (): Promise<DflowBalanceSnapshot> => {
      if (!solanaAddress) {
        return EMPTY_DFLOW_BALANCES;
      }

      const res = await fetch(
        `/api/kalshi/balances?wallet=${encodeURIComponent(solanaAddress)}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        throw new Error(`kalshi_balance_${res.status}`);
      }

      const payload = (await res.json()) as DflowBalanceResponse;
      return {
        byMint: new Map(payload.byMint.map((token) => [token.mint, token])),
        usdcBalance: payload.usdcBalance,
        solBalance: payload.solBalance,
      };
    },
  });

  const data = query.data ?? EMPTY_DFLOW_BALANCES;
  const queryRefetch = query.refetch;

  const refetch = useCallback(async (): Promise<void> => {
    if (!solanaAddress) {
      return;
    }

    await queryRefetch();
  }, [queryRefetch, solanaAddress]);

  return useMemo(
    () => ({
      byMint: data.byMint,
      usdcBalance: MOCK_TRADING ? mockUsdc : data.usdcBalance,
      solBalance: MOCK_TRADING ? mockSol : data.solBalance,
      loading: MOCK_TRADING ? false : query.isLoading || query.isFetching,
      hasLoadedOnce: MOCK_TRADING
        ? true
        : query.isFetched && !query.isPlaceholderData,
      error: query.error instanceof Error ? query.error.message : null,
      refetch,
    }),
    [
      data.byMint,
      data.usdcBalance,
      data.solBalance,
      mockUsdc,
      mockSol,
      query.isLoading,
      query.isFetching,
      query.isFetched,
      query.isPlaceholderData,
      query.error,
      refetch,
    ],
  );
}
