export const COMPARE_BASE_PROVIDER_PRIORITY = [
  "polymarket",
  "opinion",
  "kalshi",
  "predictfun",
  "limitless",
  "sxbet",
  "gemini",
  "myriad",
  "hydromancer",
] as const;

export const COMPARE_VENUE_DISPLAY_ORDER = [
  "polymarket",
  "kalshi",
  "predictfun",
  "opinion",
  "limitless",
  "sxbet",
  "gemini",
  "myriad",
  "hydromancer",
] as const;

export type CompareProvider = (typeof COMPARE_BASE_PROVIDER_PRIORITY)[number];

export const MAX_COMPARE_VISIBLE_VENUES = 4;

const COMPARE_ORDERBOOK_PROVIDER_ORDER = [
  "polymarket",
  "kalshi",
  "gemini",
  "opinion",
  "predictfun",
  "limitless",
  "sxbet",
  "myriad",
  "hydromancer",
] as const;

function isCompareProvider(value: string): value is CompareProvider {
  return (COMPARE_BASE_PROVIDER_PRIORITY as readonly string[]).includes(value);
}

function setsMatch(
  left: ReadonlySet<CompareProvider>,
  right: readonly CompareProvider[],
): boolean {
  if (left.size !== right.length) return false;
  return right.every((provider) => left.has(provider));
}

export function compareBaseProviderRank(provider: string): number {
  const index = COMPARE_BASE_PROVIDER_PRIORITY.indexOf(
    provider as CompareProvider,
  );
  return index >= 0 ? index : COMPARE_BASE_PROVIDER_PRIORITY.length + 1;
}

export function getOrderedCompareProviders(
  providers: readonly string[],
): CompareProvider[] {
  const seen = new Set<CompareProvider>();

  for (const provider of providers) {
    if (!isCompareProvider(provider) || seen.has(provider)) continue;
    seen.add(provider);
  }

  return COMPARE_VENUE_DISPLAY_ORDER.filter((provider) => seen.has(provider));
}

export function getCompareOrderbookProviders(
  providers: readonly string[],
): CompareProvider[] {
  const present = new Set(getOrderedCompareProviders(providers));
  // Keep the orderbook selector in a stable execution-oriented order, while
  // allowing every compare venue with an orderbook implementation through.
  return COMPARE_ORDERBOOK_PROVIDER_ORDER.filter((provider) =>
    present.has(provider),
  );
}

export function pickCompareBaseProvider(
  presence: Partial<Record<CompareProvider, boolean>>,
): CompareProvider | null {
  return (
    COMPARE_BASE_PROVIDER_PRIORITY.find((provider) => presence[provider]) ??
    null
  );
}

export function getDefaultCompareVisibleProviders(
  providers: readonly string[],
  maxVisible = MAX_COMPARE_VISIBLE_VENUES,
): CompareProvider[] {
  const ordered = getOrderedCompareProviders(providers);
  return ordered.slice(0, maxVisible);
}

export function getActiveCompareVisibleProviders(args: {
  providers: readonly string[];
  selectedProviders: ReadonlySet<string>;
  maxVisible?: number;
}): CompareProvider[] {
  const {
    providers,
    selectedProviders,
    maxVisible = MAX_COMPARE_VISIBLE_VENUES,
  } = args;
  const ordered = getOrderedCompareProviders(providers);
  if (selectedProviders.size === 0) {
    return getDefaultCompareVisibleProviders(ordered, maxVisible);
  }

  return ordered
    .filter((provider) => selectedProviders.has(provider))
    .slice(0, maxVisible);
}

export function toggleCompareVenueSelection(args: {
  providers: readonly string[];
  selectedProviders: ReadonlySet<string>;
  provider: string;
  maxVisible?: number;
}): {
  nextSelectedProviders: Set<CompareProvider>;
  warning: string | null;
} {
  const {
    providers,
    selectedProviders,
    provider,
    maxVisible = MAX_COMPARE_VISIBLE_VENUES,
  } = args;
  const ordered = getOrderedCompareProviders(providers);

  if (!isCompareProvider(provider) || !ordered.includes(provider)) {
    return {
      nextSelectedProviders: new Set(
        getActiveCompareVisibleProviders({
          providers,
          selectedProviders,
          maxVisible,
        }),
      ),
      warning: null,
    };
  }

  const active = new Set(
    getActiveCompareVisibleProviders({
      providers,
      selectedProviders,
      maxVisible,
    }),
  );
  const next = new Set(active);

  if (next.has(provider)) {
    next.delete(provider);
  } else {
    if (next.size >= Math.min(maxVisible, ordered.length)) {
      return {
        nextSelectedProviders: new Set(
          [...selectedProviders].filter((value): value is CompareProvider =>
            isCompareProvider(value),
          ),
        ),
        warning: `Max ${Math.min(maxVisible, ordered.length)} venues`,
      };
    }
    next.add(provider);
  }

  const defaultVisible = getDefaultCompareVisibleProviders(ordered, maxVisible);
  if (setsMatch(next, defaultVisible)) {
    return { nextSelectedProviders: new Set(), warning: null };
  }

  return {
    nextSelectedProviders: new Set(
      ordered.filter((candidate) => next.has(candidate)),
    ),
    warning: null,
  };
}
