/**
 * Kalshi → World Cup fixture mapper (the inversion of predictefy's Gamma
 * producer). Anchors a fixture on the `KXWCGAME-<suffix>` moneyline event and
 * joins KXWC* companion events (spreads/totals/btts/team-totals/halftime/exact-
 * score/corners/first-to-score) by the shared `<suffix>` into the same
 * `WorldCupFixtureCluster` shape the UI already reads.
 *
 * Kalshi market field names consumed here (native + dflow-enriched variants):
 *   ticker, event_ticker, event_title/title, yes_sub_title, status, volume,
 *   liquidity, yes_ask/yes_ask_dollars, yes_bid/yes_bid_dollars, last_price,
 *   yes_mint/no_mint/settlement_mint, close_time/expiration_time, open_time.
 */
import {
  KALSHI_SERIES_BY_COMPANION,
  limitlessThresholdLineFromText,
  type WorldCupCompanionSuffix,
} from "./worldCupCompanionResolvers";
import type {
  WorldCupBinaryMarket,
  WorldCupExactScore,
  WorldCupFixtureCluster,
  WorldCupHalftimeLeg,
  WorldCupMarketLeg,
  WorldCupOutright,
  WorldCupPlayerProps,
  WorldCupSpreadLine,
  WorldCupStandings,
  WorldCupTeam,
  WorldCupTeamTotalLine,
  WorldCupTotalLine,
} from "./worldCup";

// ── Loose Kalshi record types ──

export type KalshiMarketRecord = Record<string, unknown>;
export type KalshiEventRecord = Record<string, unknown> & {
  event_ticker?: string;
  markets?: KalshiMarketRecord[];
};

const EMPTY_PLAYER_PROPS: WorldCupPlayerProps = {
  goals: [],
  assists: [],
  shots: [],
  shotsOnTarget: [],
  goalsAssists: [],
  saves: [],
};

// ── Primitive readers ──

function str(value: unknown): string {
  return String(value ?? "").trim();
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Normalize any Kalshi price (cents 0-100, dollars 0-1) to a probability 0..1. */
function prob01(value: unknown): number | null {
  const n = num(value);
  if (n == null) return null;
  if (n >= 0 && n <= 1) return n;
  if (n > 1 && n <= 100) return n / 100;
  if (n > 100 && n <= 10_000) return n / 10_000;
  return null;
}

function normName(value: unknown): string {
  return str(value).replace(/\s+/g, " ").toLowerCase();
}

/**
 * Aggressive country key (mirrors worldCup.ts `flagKey`): folds "&"/"and"/
 * hyphens/accents to a-z so spellings match across Kalshi event vs market.
 */
function flagKey(value: unknown): string {
  return str(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/\band\b/g, " ")
    .replace(/[^a-z]/g, "");
}

function toIso(value: unknown): string | null {
  const raw = str(value);
  if (!raw) return null;
  // Kalshi timestamps are usually ISO already; accept unix seconds too.
  if (/^\d+$/.test(raw)) {
    const ms = Number(raw) * (raw.length <= 10 ? 1000 : 1);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  const ms = Date.parse(raw.replace(" ", "T"));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

// ── Market field readers ──

function marketTicker(m: KalshiMarketRecord): string {
  return str(m.ticker ?? m.market_ticker ?? m.marketTicker);
}

function eventTickerOf(e: KalshiEventRecord): string {
  return str(
    e.event_ticker ??
      e.eventTicker ??
      e.event_event_ticker ??
      e.ticker ??
      (e.event as Record<string, unknown> | undefined)?.event_ticker,
  );
}

function eventTitleOf(e: KalshiEventRecord): string {
  return str(
    e.title ??
      e.event_title ??
      e.eventTitle ??
      (e.event as Record<string, unknown> | undefined)?.title ??
      (e.event as Record<string, unknown> | undefined)?.event_title,
  );
}

function eventMarkets(e: KalshiEventRecord): KalshiMarketRecord[] {
  const direct = Array.isArray(e.markets) ? e.markets : null;
  const nested = Array.isArray((e.event as KalshiEventRecord | undefined)?.markets)
    ? ((e.event as KalshiEventRecord).markets as KalshiMarketRecord[])
    : null;
  const rows = direct ?? nested ?? [];
  return rows.filter(
    (row): row is KalshiMarketRecord =>
      !!row && typeof row === "object" && !Array.isArray(row),
  );
}

function eventImage(e: KalshiEventRecord): string | null {
  const m = eventMarkets(e)[0] ?? {};
  return (
    str(
      e.image_url ??
        e.event_image_url ??
        e.event_featured_image_url ??
        m.image_url ??
        m.event_image_url,
    ) || null
  );
}

/** YES-side probability for a Kalshi market (mid of bid/ask, else last). */
function yesProb(m: KalshiMarketRecord): number | null {
  const ask =
    prob01(m.yes_ask_dollars ?? m.yesAskDollars ?? m.yes_ask ?? m.yesAsk) ??
    prob01(m.dflow_yes_ask);
  const bid =
    prob01(m.yes_bid_dollars ?? m.yesBidDollars ?? m.yes_bid ?? m.yesBid) ??
    prob01(m.dflow_yes_bid);
  if (ask != null && bid != null) return (ask + bid) / 2;
  const last = prob01(
    m.last_price_dollars ?? m.lastPriceDollars ?? m.last_price ?? m.lastPrice ?? m.dflow_last_price,
  );
  return last ?? ask ?? bid;
}

/** Best YES ask (buy price 0..1) — what you'd pay. */
function yesAsk(m: KalshiMarketRecord): number | null {
  return (
    prob01(m.yes_ask_dollars ?? m.yesAskDollars ?? m.yes_ask ?? m.yesAsk) ??
    prob01(m.dflow_yes_ask) ??
    null
  );
}

function marketStatusOpen(m: KalshiMarketRecord): boolean {
  const s = normName(m.status);
  if (!s) return true;
  return !(
    s === "closed" ||
    s === "settled" ||
    s === "finalized" ||
    s === "determined" ||
    s === "inactive"
  );
}

function yesSubTitle(m: KalshiMarketRecord): string {
  return str(m.yes_sub_title ?? m.yesSubTitle ?? m.subtitle ?? m.title);
}

function marketVol(m: KalshiMarketRecord): number | null {
  return num(m.volume_fp ?? m.volume ?? m.dflow_volume_24h);
}

function marketLiq(m: KalshiMarketRecord): number | null {
  return num(m.liquidity_dollars ?? m.liquidity ?? m.dflow_liquidity);
}

function marketCloseIso(m: KalshiMarketRecord): string | null {
  return toIso(
    m.close_time ?? m.expected_expiration_time ?? m.expiration_time ?? m.latest_expiration_time,
  );
}

function marketOpenIso(m: KalshiMarketRecord): string | null {
  return toIso(m.open_time ?? m.open_ts ?? m.expected_open_time);
}

function settlementMint(m: KalshiMarketRecord): string | null {
  return str(m.settlement_mint ?? m.settlementMint) || null;
}

function yesMint(m: KalshiMarketRecord): string | null {
  return str(m.yes_mint ?? m.yesMint) || null;
}

function noMint(m: KalshiMarketRecord): string | null {
  return str(m.no_mint ?? m.noMint) || null;
}

// ── Suffix helpers (KXWCGAME-<suffix> → companion KXWC*-<suffix>) ──

/** Extract the per-fixture `<suffix>` from an anchor event ticker. */
export function suffixFromAnchorTicker(eventTicker: string): string {
  const raw = str(eventTicker).replace(/^KXWCGAME-/, "");
  return raw.split("-")[0] ?? raw;
}

const MONTHS: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

/**
 * Kickoff DATE from the ticker suffix. Kalshi encodes it as `<YY><MON><DD>` at
 * the front of the suffix, e.g. `KXWCGAME-26JUN25ECUGER` → 2026-06-25. The
 * market's `open_time` is when betting opened (months earlier), so the ticker
 * date is the only reliable match-day signal. Time-of-day isn't in the feed, so
 * we anchor to 00:00Z and use `expected_expiration_time` as the intra-day tiebreak.
 */
export function kickoffFromTicker(eventTicker: string): string | null {
  const suffix = suffixFromAnchorTicker(eventTicker);
  const m = suffix.match(/^(\d{2})([A-Z]{3})(\d{2})/);
  if (!m) return null;
  const year = 2000 + Number(m[1]);
  const month = MONTHS[m[2]];
  const day = Number(m[3]);
  if (month == null || !Number.isFinite(day)) return null;
  const ms = Date.UTC(year, month, day, 0, 0, 0);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

const ALL_COMPANION_SERIES: string[] = Array.from(
  new Set(Object.values(KALSHI_SERIES_BY_COMPANION).flat()),
);

/** All KXWC* series (anchor + companions) we fan out for the World Cup feed. */
export const KALSHI_WORLD_CUP_SERIES: string[] = [
  "KXWCGAME",
  ...ALL_COMPANION_SERIES,
];

function seriesOfTicker(eventTicker: string): string {
  return str(eventTicker).split("-")[0] ?? "";
}

// ── Title → team split ──

function splitTitleTeams(title: string): [string, string] | null {
  const m = title.match(/^(.+?)\s+(?:vs\.?|v|@|at)\s+(.+?)(?:\s*[-:]|$)/i);
  if (!m) return null;
  return [m[1].trim(), m[2].trim()];
}

function teamFor(name: string): WorldCupTeam {
  return { name, abbreviation: null, logo: null, color: null };
}

// ── Line parsing for companion markets ──

/**
 * Best-effort numeric line from a Kalshi market. Kalshi encodes thresholds in
 * `cap_strike`/`floor_strike` (number) or in the yes_sub_title text.
 * TODO(solfa): verify against live backend — Kalshi line encoding for WC totals
 * /spreads is not documented here and may differ per series.
 */
function readLine(m: KalshiMarketRecord): number | null {
  const direct = num(
    m.cap_strike ??
      m.floor_strike ??
      m.strike ??
      m.line ??
      m.expected_value ??
      m.functional_strike,
  );
  if (direct != null) return direct;
  const fromText = limitlessThresholdLineFromText(
    `${yesSubTitle(m)} ${str(m.subtitle)} ${str(m.rules_primary)}`,
  );
  return fromText ? fromText.line : null;
}

// ── Moneyline (anchor) ──

type Leg = {
  yesProb: number | null;
  yesAsk: number | null;
  ticker: string;
  yesMint: string | null;
  noMint: string | null;
  settlementMint: string | null;
};

function legFor(m: KalshiMarketRecord | undefined): Leg {
  if (!m) {
    return {
      yesProb: null,
      yesAsk: null,
      ticker: "",
      yesMint: null,
      noMint: null,
      settlementMint: null,
    };
  }
  return {
    yesProb: yesProb(m),
    yesAsk: yesAsk(m),
    ticker: marketTicker(m),
    yesMint: yesMint(m),
    noMint: noMint(m),
    settlementMint: settlementMint(m),
  };
}

function isDrawMarket(m: KalshiMarketRecord): boolean {
  return /\b(draw|tie)\b/i.test(yesSubTitle(m));
}

// ── Companion parsers ──

function totalLineFrom(m: KalshiMarketRecord): WorldCupTotalLine | null {
  const line = readLine(m);
  if (line == null) return null;
  const yp = yesProb(m);
  return {
    line,
    overProb: yp,
    underProb: yp == null ? null : Math.round((1 - yp) * 1000) / 1000,
    overToken: marketTicker(m) || null,
    underToken: null,
    conditionId: null,
  };
}

function spreadLineFrom(
  m: KalshiMarketRecord,
  homeName: string,
  awayName: string,
): WorldCupSpreadLine | null {
  const line = readLine(m);
  if (line == null) return null;
  const sub = yesSubTitle(m);
  const yp = yesProb(m);
  const homeFirst = flagKey(sub).includes(flagKey(homeName));
  return {
    line,
    homeName,
    awayName,
    homeProb: homeFirst ? yp : yp == null ? null : 1 - yp,
    awayProb: homeFirst ? (yp == null ? null : 1 - yp) : yp,
    homeToken: marketTicker(m) || null,
    awayToken: null,
    conditionId: null,
  };
}

function teamTotalFrom(
  m: KalshiMarketRecord,
  homeName: string,
  awayName: string,
): WorldCupTeamTotalLine | null {
  const line = readLine(m);
  if (line == null) return null;
  const sub = yesSubTitle(m);
  const isHome = flagKey(sub).includes(flagKey(homeName));
  const isAway = flagKey(sub).includes(flagKey(awayName));
  if (!isHome && !isAway) return null;
  const team = isHome ? ("home" as const) : ("away" as const);
  const yp = yesProb(m);
  return {
    team,
    teamName: team === "home" ? homeName : awayName,
    line,
    overProb: yp,
    underProb: yp == null ? null : Math.round((1 - yp) * 1000) / 1000,
    overToken: marketTicker(m) || null,
    underToken: null,
    conditionId: null,
  };
}

function binaryFrom(m: KalshiMarketRecord): WorldCupBinaryMarket {
  const yp = yesProb(m);
  return {
    yesProb: yp,
    noProb: yp == null ? null : Math.round((1 - yp) * 1000) / 1000,
    yesToken: marketTicker(m) || null,
    noToken: null,
    conditionId: null,
  };
}

function exactScoreFrom(
  m: KalshiMarketRecord,
  homeName: string,
): WorldCupExactScore {
  const sub = yesSubTitle(m);
  const score = sub.match(/(\d+)\s*[-:]\s*(\d+)/);
  const isOther = /other|any other/i.test(sub);
  const leadingHome = flagKey(sub).includes(flagKey(homeName));
  let homeGoals: number | null = null;
  let awayGoals: number | null = null;
  if (score) {
    const a = Number(score[1]);
    const b = Number(score[2]);
    homeGoals = leadingHome ? a : b;
    awayGoals = leadingHome ? b : a;
  }
  return {
    homeGoals,
    awayGoals,
    isOther,
    label: sub || (score ? `${score[1]} - ${score[2]}` : "Other"),
    prob: yesProb(m),
    token: marketTicker(m) || null,
    conditionId: null,
  };
}

function legFrom(m: KalshiMarketRecord, label?: string): WorldCupMarketLeg {
  return {
    label: label ?? yesSubTitle(m),
    prob: yesProb(m),
    token: marketTicker(m) || null,
    conditionId: null,
  };
}

function halftimeFrom(
  m: KalshiMarketRecord,
  homeName: string,
  awayName: string,
): WorldCupHalftimeLeg {
  const sub = yesSubTitle(m);
  const tag: "1" | "X" | "2" = /\b(draw|tie|level)\b/i.test(sub)
    ? "X"
    : flagKey(sub).includes(flagKey(homeName))
      ? "1"
      : flagKey(sub).includes(flagKey(awayName))
        ? "2"
        : "X";
  return { ...legFrom(m), tag };
}

// ── Companion classification by series ──

type CompanionBuckets = {
  spreads: WorldCupSpreadLine[];
  totals: WorldCupTotalLine[];
  totals1h: WorldCupTotalLine[];
  teamTotals: WorldCupTeamTotalLine[];
  teamTotals1h: WorldCupTeamTotalLine[];
  btts: WorldCupBinaryMarket | null;
  btts1h: WorldCupBinaryMarket | null;
  exactScores: WorldCupExactScore[];
  halftime: WorldCupHalftimeLeg[];
  corners: WorldCupTotalLine[];
  cornersTeam: WorldCupTeamTotalLine[];
  firstToScore: WorldCupMarketLeg[];
};

function emptyBuckets(): CompanionBuckets {
  return {
    spreads: [],
    totals: [],
    totals1h: [],
    teamTotals: [],
    teamTotals1h: [],
    btts: null,
    btts1h: null,
    exactScores: [],
    halftime: [],
    corners: [],
    cornersTeam: [],
    firstToScore: [],
  };
}

/**
 * Route a companion event's markets into the right bucket by its SERIES prefix.
 * TODO(solfa): verify against live backend — the per-series market semantics
 * (which series carries team-totals vs game-totals, 1H vs full) are inferred.
 */
function bucketCompanion(
  buckets: CompanionBuckets,
  series: string,
  markets: KalshiMarketRecord[],
  homeName: string,
  awayName: string,
): void {
  for (const m of markets) {
    if (!marketStatusOpen(m)) continue;
    switch (series) {
      case "KXWCSPREAD": {
        const s = spreadLineFrom(m, homeName, awayName);
        if (s) buckets.spreads.push(s);
        break;
      }
      case "KXWC1HSPREAD": {
        // No dedicated 1H spread array in the type — fold into spreads is wrong;
        // skip (1H spreads are detail-only and uncommon).
        break;
      }
      case "KXWCTOTAL": {
        const t = totalLineFrom(m);
        if (t) buckets.totals.push(t);
        break;
      }
      case "KXWC1HTOTAL": {
        const t = totalLineFrom(m);
        if (t) buckets.totals1h.push(t);
        break;
      }
      case "KXWCTEAMTOTAL": {
        const t = teamTotalFrom(m, homeName, awayName);
        if (t) buckets.teamTotals.push(t);
        break;
      }
      case "KXWCBTTS": {
        buckets.btts = binaryFrom(m);
        break;
      }
      case "KXWC1HBTTS": {
        buckets.btts1h = binaryFrom(m);
        break;
      }
      case "KXWCSCORE": {
        buckets.exactScores.push(exactScoreFrom(m, homeName));
        break;
      }
      case "KXWC1H": {
        buckets.halftime.push(halftimeFrom(m, homeName, awayName));
        break;
      }
      case "KXWCCORNERS":
      case "KXWCTCORNERS": {
        const t = totalLineFrom(m);
        if (t) buckets.corners.push(t);
        break;
      }
      case "KXWCFTTS": {
        buckets.firstToScore.push(legFrom(m));
        break;
      }
      default:
        break;
    }
  }
}

function sortLines<T extends { line: number }>(arr: T[]): T[] {
  return [...arr].sort((a, b) => a.line - b.line);
}

// ── Cluster builder ──

/**
 * Build one fixture cluster from a `KXWCGAME-<suffix>` anchor event plus its
 * companion events (already filtered to the same `<suffix>`).
 */
export function kalshiEventToCluster(
  anchorEvent: KalshiEventRecord,
  companionEvents: KalshiEventRecord[] = [],
): WorldCupFixtureCluster | null {
  const eventTicker = eventTickerOf(anchorEvent);
  if (!eventTicker) return null;

  const title = eventTitleOf(anchorEvent);
  const teams = splitTitleTeams(title);
  const markets = eventMarkets(anchorEvent);
  if (markets.length === 0) return null;

  // Determine home/away from title; fall back to the first two non-draw markets.
  const nonDraw = markets.filter((m) => !isDrawMarket(m));
  const homeName = teams?.[0] ?? yesSubTitle(nonDraw[0]) ?? "Home";
  const awayName = teams?.[1] ?? yesSubTitle(nonDraw[1]) ?? "Away";

  const homeMarket =
    nonDraw.find((m) => flagKey(yesSubTitle(m)) === flagKey(homeName)) ??
    nonDraw[0];
  const awayMarket =
    nonDraw.find((m) => flagKey(yesSubTitle(m)) === flagKey(awayName)) ??
    nonDraw[1];
  // Verified live: Kalshi models the draw as a separate KXWCGAME child market
  // with yes_sub_title "Tie" (ticker suffix `-TIE`). `isDrawMarket` matches both
  // "tie" and "draw". Included as the middle 1X2 outcome when present.
  const drawMarket = markets.find((m) => isDrawMarket(m));

  if (!homeMarket || !awayMarket) return null;

  const homeLeg = legFor(homeMarket);
  const drawLeg = drawMarket ? legFor(drawMarket) : null;
  const awayLeg = legFor(awayMarket);

  const outcomesJson: string[] = [homeName];
  const outcomePricesJson: number[] = [homeLeg.yesProb ?? Number.NaN];
  const outcomeAskJson: (number | null)[] = [homeLeg.yesAsk];
  const outcomeTokenIds: string[] = [homeLeg.ticker];
  const outcomeConditionIds: string[] = [""];

  if (drawLeg) {
    outcomesJson.push("Draw");
    outcomePricesJson.push(drawLeg.yesProb ?? Number.NaN);
    outcomeAskJson.push(drawLeg.yesAsk);
    outcomeTokenIds.push(drawLeg.ticker);
    outcomeConditionIds.push("");
  }

  outcomesJson.push(awayName);
  outcomePricesJson.push(awayLeg.yesProb ?? Number.NaN);
  outcomeAskJson.push(awayLeg.yesAsk);
  outcomeTokenIds.push(awayLeg.ticker);
  outcomeConditionIds.push("");

  // Kickoff DATE from the ticker (market open_time is months-early betting open).
  const startTimeISO =
    kickoffFromTicker(eventTicker) ??
    marketOpenIso(homeMarket) ??
    marketOpenIso(markets[0]);
  const closesAtISO = marketCloseIso(homeMarket) ?? marketCloseIso(markets[0]);
  // Per-match resolution time — orders matches WITHIN a day (each expires a few
  // hours after its own kickoff), unlike the day-granular startTimeISO.
  const expectedExpiryISO =
    toIso(homeMarket.expected_expiration_time) ??
    toIso(markets[0]?.expected_expiration_time);

  // Aggregate volume/liquidity across the anchor's child markets.
  const aggVol = markets.reduce((sum, m) => sum + (marketVol(m) ?? 0), 0);
  const aggLiq = markets.reduce((sum, m) => sum + (marketLiq(m) ?? 0), 0);

  // ── Companions ──
  const buckets = emptyBuckets();
  for (const companion of companionEvents) {
    const series = seriesOfTicker(eventTickerOf(companion));
    bucketCompanion(
      buckets,
      series,
      eventMarkets(companion),
      homeName,
      awayName,
    );
  }

  const totals = sortLines(buckets.totals);
  const spreads = sortLines(buckets.spreads);
  const totals1h = sortLines(buckets.totals1h);
  const teamTotals = sortLines(buckets.teamTotals);
  const teamTotals1h = sortLines(buckets.teamTotals1h);
  const corners = sortLines(buckets.corners);

  const altCount =
    totals.length +
    spreads.length +
    totals1h.length +
    teamTotals.length +
    teamTotals1h.length +
    (buckets.btts ? 1 : 0) +
    (buckets.btts1h ? 1 : 0) +
    buckets.exactScores.length +
    buckets.halftime.length +
    corners.length +
    buckets.cornersTeam.length +
    buckets.firstToScore.length;

  return {
    id: eventTicker,
    title,
    topic: "worldcup",
    subcategoryKey: "soccer",
    eventKey: eventTicker,
    startTimeISO,
    closesAtISO,
    outcomesJson,
    outcomePricesJson,
    outcomeAskJson,
    outcomeTokenIds,
    outcomeConditionIds,
    computed_rep_price: homeLeg.yesProb ?? null,
    computed_rep_close_time: expectedExpiryISO,
    agg_vol24h: aggVol || null,
    agg_vol_total: aggVol || null,
    agg_liquidity: aggLiq || null,
    venues: [
      {
        provider: "kalshi",
        yes: homeLeg.yesProb ?? null,
        no:
          homeLeg.yesProb != null
            ? Math.round((1 - homeLeg.yesProb) * 1000) / 1000
            : null,
        yesTokenId: homeLeg.yesMint,
        noTokenId: homeLeg.noMint,
        kalshiTicker: homeLeg.ticker || null,
        liquidity: marketLiq(homeMarket),
        volume24h: marketVol(homeMarket),
        imageUrl: eventImage(anchorEvent),
        // dflow settlement mint for the home leg (used by deposit/redeem).
        // Carried in a loose extra field; Venue allows arbitrary keys upstream
        // only via the cluster, so keep it on kalshiTicker-adjacent metadata.
      },
    ],
    wcHome: teamFor(homeName),
    wcAway: teamFor(awayName),
    group: null, // TODO(solfa): Kalshi has no group-winner series mapping here.
    totals,
    spreads,
    totals1h,
    totals2h: [],
    teamTotals,
    teamTotals1h,
    teamTotals2h: [],
    btts: buckets.btts,
    btts1h: buckets.btts1h,
    btts2h: null,
    exactScores: buckets.exactScores,
    halftime: buckets.halftime,
    corners,
    cornersTeam: buckets.cornersTeam,
    corners1h: [],
    corners2h: [],
    cornersOddEven: [],
    cornersFirst: [],
    playerProps: EMPTY_PLAYER_PROPS,
    firstToScore: buckets.firstToScore,
    altCount,
  };
}

// ── Top-level builder ──

function isAnchorEvent(e: KalshiEventRecord): boolean {
  return seriesOfTicker(eventTickerOf(e)) === "KXWCGAME";
}

/**
 * Build the full World Cup feed from a flat list of KXWC* events (anchors +
 * companions). Companions are joined to their anchor by the shared `<suffix>`.
 *
 * Standings + outrights are not derivable from the moneyline/companion series
 * alone, so they return empty.
 * TODO(solfa): verify against live backend — if Kalshi exposes a
 * group-winner / tournament-winner series, wire standings/outrights here.
 */
export function buildKalshiWorldCupData(events: KalshiEventRecord[]): {
  clusters: WorldCupFixtureCluster[];
  standings: WorldCupStandings;
  outrights: WorldCupOutright[];
} {
  const anchors: KalshiEventRecord[] = [];
  // suffix → companion events
  const companionsBySuffix = new Map<string, KalshiEventRecord[]>();

  for (const e of events) {
    if (!e || typeof e !== "object") continue;
    const ticker = eventTickerOf(e);
    if (!ticker) continue;
    if (isAnchorEvent(e)) {
      anchors.push(e);
      continue;
    }
    if (!ALL_COMPANION_SERIES.includes(seriesOfTicker(ticker))) continue;
    const suffix = ticker.split("-").slice(1).join("-");
    const list = companionsBySuffix.get(suffix) ?? [];
    list.push(e);
    companionsBySuffix.set(suffix, list);
  }

  const clusters: WorldCupFixtureCluster[] = [];
  for (const anchor of anchors) {
    const suffix = suffixFromAnchorTicker(eventTickerOf(anchor));
    const companions: KalshiEventRecord[] = [];
    // Companions share the same base suffix as the anchor's `<suffix>`.
    for (const [companionSuffix, list] of companionsBySuffix) {
      if (companionSuffix.startsWith(suffix)) companions.push(...list);
    }
    const cluster = kalshiEventToCluster(anchor, companions);
    if (cluster) clusters.push(cluster);
  }

  const sortKey = (c: WorldCupFixtureCluster): number => {
    const day = c.startTimeISO ? Date.parse(c.startTimeISO) : Number.NaN;
    if (Number.isFinite(day)) {
      // intra-day tiebreak from the per-match resolution time
      const exp = c.computed_rep_close_time
        ? Date.parse(String(c.computed_rep_close_time))
        : Number.NaN;
      return day + (Number.isFinite(exp) ? (exp % 86_400_000) / 1e9 : 0);
    }
    return Number.MAX_SAFE_INTEGER;
  };
  clusters.sort((a, b) => sortKey(a) - sortKey(b));

  return { clusters, standings: {}, outrights: [] };
}

/** Map of companion suffix → series tickers for fixture-bundle fetches. */
export function companionSeriesForSuffix(
  suffix: WorldCupCompanionSuffix,
): readonly string[] {
  return KALSHI_SERIES_BY_COMPANION[suffix];
}
