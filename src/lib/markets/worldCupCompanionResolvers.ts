export const WORLD_CUP_COMPANION_SUFFIXES = [
  "more-markets",
  "exact-score",
  "halftime-result",
  "total-corners",
  "first-to-score",
] as const;

export type WorldCupCompanionSuffix =
  (typeof WORLD_CUP_COMPANION_SUFFIXES)[number];

export const KALSHI_SERIES_BY_COMPANION: Record<
  WorldCupCompanionSuffix,
  readonly string[]
> = {
  "more-markets": [
    "KXWCSPREAD",
    "KXWCTOTAL",
    "KXWCBTTS",
    "KXWCTEAMTOTAL",
    "KXWC1HSPREAD",
    "KXWC1HTOTAL",
    "KXWC1HBTTS",
  ],
  "exact-score": ["KXWCSCORE"],
  "halftime-result": ["KXWC1H"],
  "total-corners": ["KXWCCORNERS", "KXWCTCORNERS"],
  "first-to-score": ["KXWCFTTS"],
};

export function splitWorldCupCompanionEventKey(
  eventKey: string,
): { baseEventKey: string; suffix: WorldCupCompanionSuffix } | null {
  for (const suffix of WORLD_CUP_COMPANION_SUFFIXES) {
    const marker = `-${suffix}`;
    if (!eventKey.endsWith(marker)) continue;
    return {
      baseEventKey: eventKey.slice(0, -marker.length),
      suffix,
    };
  }
  return null;
}

export function kalshiCompanionEventTickers(
  moneylineEventTickers: readonly string[] | undefined,
  suffix: WorldCupCompanionSuffix,
): string[] {
  const series = KALSHI_SERIES_BY_COMPANION[suffix];
  const out: string[] = [];
  const seen = new Set<string>();

  for (const moneylineTicker of moneylineEventTickers ?? []) {
    const moneylineSuffix = String(moneylineTicker).replace(/^KXWCGAME-/, "");
    const baseSuffix = moneylineSuffix.split("-")[0] ?? "";
    if (!baseSuffix || baseSuffix === moneylineTicker) continue;

    for (const seriesTicker of series) {
      const eventTicker = `${seriesTicker}-${baseSuffix}`;
      if (seen.has(eventTicker)) continue;
      seen.add(eventTicker);
      out.push(eventTicker);
    }
  }

  return out;
}

export function limitlessThresholdLineFromText(
  value: string,
): { stat: "goals" | "corners"; line: number } | null {
  const text = value.toLowerCase().replace(/\s+/g, " ");
  const match = text.match(
    /(\d+)\s*(?:\+|or\s+more)\s+total\s+(goals?|corners?)/,
  );
  if (!match?.[1] || !match[2]) return null;

  const threshold = Number(match[1]);
  if (!Number.isFinite(threshold)) return null;

  return {
    stat: match[2].startsWith("corner") ? "corners" : "goals",
    line: threshold - 0.5,
  };
}

function statusText(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function statusIsTradeable(value: unknown): boolean {
  const status = statusText(value);
  return (
    status === "2" ||
    status === "activated" ||
    status === "active" ||
    status === "open" ||
    status === "registered"
  );
}

function statusIsResolved(value: unknown): boolean {
  const status = statusText(value);
  return (
    status === "resolved" ||
    status === "closed" ||
    status === "inactive" ||
    status === "cancelled" ||
    status === "canceled"
  );
}

export function worldCupOpinionDetailIsTradeable(
  detail: Record<string, unknown> | null | undefined,
): boolean {
  if (!detail) return false;

  const childMarkets = Array.isArray(detail.childMarkets)
    ? detail.childMarkets.filter(
        (child): child is Record<string, unknown> =>
          !!child && typeof child === "object" && !Array.isArray(child),
      )
    : [];

  if (childMarkets.length > 0) {
    return childMarkets.some((child) => {
      if (
        statusIsResolved(child.statusEnum) ||
        statusIsResolved(child.status)
      ) {
        return false;
      }
      return (
        statusIsTradeable(child.statusEnum) || statusIsTradeable(child.status)
      );
    });
  }

  if (statusIsResolved(detail.statusEnum) || statusIsResolved(detail.status)) {
    return false;
  }

  return (
    statusIsTradeable(detail.statusEnum) || statusIsTradeable(detail.status)
  );
}
