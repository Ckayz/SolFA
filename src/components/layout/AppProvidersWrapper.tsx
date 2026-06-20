"use client";

import React from "react";
import { DflowDepositModal } from "@/components/activity/modals/DflowDepositModal";
import LoginModal from "@/components/auth/LoginModal";
import MainLayout from "@/components/layout/MainLayout";
import { ToastProvider } from "@/components/shared/Toast";
import { useAuthModal } from "@/providers/AuthModalContext";
import { NotificationProvider } from "@/providers/NotificationProvider";
import ReactQueryProvider from "@/providers/ReactQueryProvider";
import WalletProvider from "@/providers/WalletProvider";

/**
 * Shell rendered inside the full provider stack: the page chrome (Header + the
 * centered content container) plus the login modal, controlled by AuthModalContext
 * so the Header's "Sign in" button (`openAuthModal()`) actually opens it.
 */
function Shell({ children }: { children: React.ReactNode }) {
  const { isOpen, closeAuthModal } = useAuthModal();
  const [hasMounted, setHasMounted] = React.useState(false);
  React.useEffect(() => {
    setHasMounted(true);
  }, []);

  return (
    <>
      {hasMounted ? (
        <LoginModal
          open={isOpen}
          onOpenChange={(open) => {
            if (!open) closeAuthModal();
          }}
        />
      ) : null}
      {hasMounted ? <DflowDepositModal /> : null}
      <MainLayout>{children}</MainLayout>
    </>
  );
}

/**
 * SolFA provider stack (Kalshi-only). TradingProvider (Polymarket CLOB) was
 * dropped entirely vs predictefy.
 *
 * ReactQueryProvider > WalletProvider > ToastProvider > NotificationProvider >
 * Shell (Header + container + LoginModal) + {children}. Deposits use Privy's
 * native funding (see useDflowFunding) — Glide was removed.
 */
export default function AppProvidersWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ReactQueryProvider>
      <WalletProvider>
        <ToastProvider>
          <NotificationProvider>
            <Shell>{children}</Shell>
          </NotificationProvider>
        </ToastProvider>
      </WalletProvider>
    </ReactQueryProvider>
  );
}
