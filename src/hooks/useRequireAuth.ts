// src/hooks/useRequireAuth.ts

"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useWallet } from "@/providers/WalletContext";

interface UseRequireAuthOptions {
  redirectTo?: string;
  showToast?: boolean;
}

/**
 * Hook to require wallet authentication
 * Shows prompt if user is not connected and optionally redirects
 */
export function useRequireAuth(options: UseRequireAuthOptions = {}) {
  const { eoaAddress: address } = useWallet();
  const router = useRouter();

  const isAuthenticated = !!address;

  useEffect(() => {
    if (!isAuthenticated && options.redirectTo) {
      router.push(options.redirectTo);
    }
  }, [isAuthenticated, options.redirectTo, router]);

  return {
    isAuthenticated,
    address,
  };
}
