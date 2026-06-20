import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactCompiler: true,
  turbopack: {
    root: process.cwd(),
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.amazonaws.com" },
      { protocol: "https", hostname: "**.cloudfront.net" },
      { protocol: "https", hostname: "storage.googleapis.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "imagedelivery.net" },
      { protocol: "https", hostname: "pbs.twimg.com" },
    ],
  },
  // Proxy /api/* to the (shared) predictefy NestJS backend. BACKEND_URL already
  // includes /api. `beforeFiles` for /api/trade/* so the [locale] page segment
  // doesn't greedily swallow it; `fallback` catches the rest after local route
  // handlers (e.g. /api/world-cup/*) get first chance.
  async rewrites() {
    const backendUrl = process.env.BACKEND_URL || "http://localhost:3135/api";
    return {
      beforeFiles: [
        {
          source: "/api/trade/:path*",
          destination: `${backendUrl}/trade/:path*`,
        },
      ],
      fallback: [
        {
          source: "/api/:path*",
          destination: `${backendUrl}/:path*`,
        },
      ],
    };
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.googletagmanager.com https://*.google-analytics.com https://*.vercel.app https://vercel.live https://*.privy.io",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.amazonaws.com https://*.cloudfront.net https://storage.googleapis.com https://lh3.googleusercontent.com https://imagedelivery.net https://pbs.twimg.com https://flagcdn.com https://*.google-analytics.com",
      "font-src 'self' data:",
      "connect-src 'self' https://*.privy.io wss://*.privy.io https://*.google-analytics.com https://*.googletagmanager.com https://*.vercel.app https://vercel.live https://*.alchemy.com https://*.alchemyapi.io https://*.helius.xyz https://*.helius-rpc.com https://api.devnet.solana.com https://api.mainnet-beta.solana.com",
      "frame-src 'self' https://*.privy.io https://vercel.live",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "upgrade-insecure-requests",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy-Report-Only", value: csp },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
          { key: "X-DNS-Prefetch-Control", value: "on" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
