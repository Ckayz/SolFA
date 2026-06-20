import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import Script from "next/script";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import React from "react";
import { GAPageView } from "@/components/analytics/GAPageView";
import AppProvidersWrapper from "@/components/layout/AppProvidersWrapper";
import { routing } from "@/i18n/routing";
import FeatureFlagsProvider from "@/providers/FeatureFlagsProvider";
import ThemeProviderClient from "@/providers/ThemeProviderClient";
import "../globals.css";

function resolveMetadataBase(): URL {
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ??
    (vercelHost ? `https://${vercelHost}` : "http://localhost:3035");

  try {
    return new URL(raw);
  } catch {
    // Keep local metadata generation working if an env var is malformed.
    return new URL("http://localhost:3035");
  }
}

export const metadata = {
  metadataBase: resolveMetadataBase(),
  title: "SolFA",
  description:
    "FIFA World Cup prediction markets on Solana, powered by Kalshi.",
  keywords: ["prediction markets", "FIFA", "World Cup", "Kalshi", "Solana"],
  authors: [{ name: "SolFA" }],
  creator: "SolFA",
  publisher: "SolFA",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    title: "SolFA — FIFA World Cup Prediction Markets",
    description:
      "FIFA World Cup prediction markets on Solana, powered by Kalshi.",
    siteName: "SolFA",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "SolFA — FIFA World Cup Prediction Markets",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "SolFA — FIFA World Cup Prediction Markets",
    description:
      "FIFA World Cup prediction markets on Solana, powered by Kalshi.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: [
      { url: "/fifalogo/FIFA-2026-World-Cup-Logo-75.png", type: "image/png" },
    ],
    shortcut: ["/fifalogo/FIFA-2026-World-Cup-Logo-75.png"],
    apple: [{ url: "/fifalogo/FIFA-2026-World-Cup-Logo-75.png" }],
  },
};

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;
const geistSans = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-sans",
});
const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-mono",
});

// The root layout for the locale subtree
export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  // Ensure that the incoming `locale` is valid
  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }

  // Providing all messages to the client side is the easiest way to get started
  const messages = await getMessages();

  // TODO(solfa): predictefy read invite-gate flags from GrowthBook (`@/flags`),
  // which is not in SolFA's dep set. Invite gating is disabled (always allowed).
  const isInviteGateAppEntryEnabled = false;
  const isInviteGateArbitrageEnabled = false;

  // Read theme preference from cookie so SSR renders the correct MUI theme.
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get("color-mode")?.value;
  const initialMode = (themeCookie === "light" ? "light" : "dark") as
    | "light"
    | "dark";

  const themeInitScript = `
  (function () {
    try {
      var stored = localStorage.getItem('color-mode');
      var prefersDark = false;
      try {
        prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      } catch (e) {}

      var mode =
        stored === 'light' || stored === 'dark'
          ? stored
          : 'dark';

      var root = document.documentElement;
      root.classList.toggle('dark', mode === 'dark');
      root.style.colorScheme = mode;

      // Sync cookie so the next SSR renders the correct theme on <html>,
      // handles edge case where cookie was cleared but localStorage wasn't.
      document.cookie = 'color-mode=' + mode + ';path=/;max-age=31536000;SameSite=Lax';
    } catch (e) {}
  })();
  `;

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} ${
        initialMode === "dark" ? "dark" : ""
      }`.trim()}
      style={{ colorScheme: initialMode }}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* Google Analytics (GA4) */}
        {GA_ID ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
              strategy="afterInteractive"
            />
            <Script id="gtag-init" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){window.dataLayer.push(arguments);}
                window.gtag = gtag;
                gtag('js', new Date());
                gtag('config', '${GA_ID}');
              `}
            </Script>
          </>
        ) : null}
      </head>
      <body className="font-sans">
        {/* Keep Emotion style tags in <head> during App Router streaming. */}
        <AppRouterCacheProvider options={{ key: "css" }}>
          <NextIntlClientProvider messages={messages}>
            {/* Tracks SPA route changes (recommended) */}
            {GA_ID ? (
              <React.Suspense fallback={null}>
                <GAPageView gaId={GA_ID} />
              </React.Suspense>
            ) : null}

            <FeatureFlagsProvider
              value={{
                inviteGateAppEntryEnabled: isInviteGateAppEntryEnabled,
                inviteGateArbitrageEnabled: isInviteGateArbitrageEnabled,
              }}
            >
              <ThemeProviderClient initialMode={initialMode}>
                {/* TODO(solfa): MainLayoutWrapper/Header/MobileBottomNav not
                    ported yet — render children directly inside providers. */}
                <AppProvidersWrapper>{children}</AppProvidersWrapper>
              </ThemeProviderClient>
            </FeatureFlagsProvider>
          </NextIntlClientProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
