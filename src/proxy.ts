import createMiddleware from "next-intl/middleware";

import { routing } from "./i18n/routing";

// Next.js 16 renamed `middleware` → `proxy`. SolFA's only routing concern is
// next-intl locale negotiation: it redirects bare `/` to the default locale
// (`/en`) and rewrites `/[locale]/*`. API routes are excluded from the matcher
// so `/api/*` (Kalshi fixtures, backend proxy) is never locale-rewritten.
const intlMiddleware = createMiddleware(routing);

export function proxy(req: Parameters<typeof intlMiddleware>[0]) {
  return intlMiddleware(req);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
