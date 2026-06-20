import type { GammaLooseRecord } from "@/lib/polymarket/gamma";
import type { MarketCluster } from "./types";

// ── Types ──

export type WorldCupTeam = {
  name: string;
  abbreviation: string | null;
  logo: string | null;
  color: string | null;
};

/** Totals (Over/Under) line, e.g. O/U 2.5 goals. */
export type WorldCupTotalLine = {
  line: number;
  overProb: number | null;
  underProb: number | null;
  overToken: string | null;
  underToken: string | null;
  conditionId: string | null;
};

/** Spread / handicap line from the home team's perspective, e.g. Home -1.5. */
export type WorldCupSpreadLine = {
  line: number; // home handicap (negative = favoured)
  homeName: string;
  awayName: string;
  homeProb: number | null;
  awayProb: number | null;
  homeToken: string | null;
  awayToken: string | null;
  conditionId: string | null;
};

/** One tradeable binary leg (YES side) with everything the depth dropdown needs. */
export type WorldCupMarketLeg = {
  label: string;
  prob: number | null;
  token: string | null;
  conditionId: string | null;
};

/** One player-prop YES leg, e.g. "Federico Valverde: 2+ goals". */
export type PlayerPropLeg = {
  player: string;
  /** The "N" in "N+" (line + 0.5). */
  threshold: number;
  /** Display label, e.g. "2+". */
  label: string;
  prob: number | null;
  token: string | null;
  conditionId: string | null;
  /** Flag of the team this player plays for, from the Gamma market image prefix. */
  teamLogo?: string | null;
};

/** Player props from the "-player-props" companion, bucketed by stat. */
export type WorldCupPlayerProps = {
  goals: PlayerPropLeg[];
  assists: PlayerPropLeg[];
  shots: PlayerPropLeg[];
  shotsOnTarget: PlayerPropLeg[];
  goalsAssists: PlayerPropLeg[];
  saves: PlayerPropLeg[];
};

/** Single Yes/No market (BTTS, BTTS first half, …). */
export type WorldCupBinaryMarket = {
  yesProb: number | null;
  noProb: number | null;
  yesToken: string | null;
  noToken: string | null;
  conditionId: string | null;
};

/** Per-team Over/Under goals line (full game or first half). */
export type WorldCupTeamTotalLine = {
  team: "home" | "away";
  teamName: string;
  line: number;
  overProb: number | null;
  underProb: number | null;
  overToken: string | null;
  underToken: string | null;
  conditionId: string | null;
};

/** One exact-score leg ("2 - 1") or the "Any Other Score" catch-all. */
export type WorldCupExactScore = {
  homeGoals: number | null;
  awayGoals: number | null;
  isOther: boolean;
  label: string;
  prob: number | null;
  token: string | null;
  conditionId: string | null;
};

/** Halftime-result leg: home leading ("1"), draw ("X") or away leading ("2"). */
export type WorldCupHalftimeLeg = WorldCupMarketLeg & {
  tag: "1" | "X" | "2";
};

/**
 * A World Cup fixture cluster: one soccer match collapsed from its 3 Polymarket
 * child markets (Home / Draw / Away) into a single 1X2 cluster.
 * `outcomesJson`, `outcomePricesJson` and `outcomeTokenIds` are aligned 1:1.
 * `totals`/`spreads` come from the companion "{teams} - More Markets" event
 * (empty until Polymarket creates it, typically near kickoff).
 */
export type WorldCupFixtureCluster = MarketCluster & {
  outcomeTokenIds: string[];
  /** Polymarket conditionId per outcome (aligned with outcomeTokenIds). */
  outcomeConditionIds: string[];
  /**
   * Best ask (buy price) per outcome, aligned with `outcomePricesJson`. This is
   * what you actually pay to buy — the same price the trade panel shows — vs
   * `outcomePricesJson` which is the snapshot mid. Null when Gamma has no ask.
   */
  outcomeAskJson: (number | null)[];
  wcHome: WorldCupTeam;
  wcAway: WorldCupTeam;
  /** Group letter "A".."L" (group stage) or null (knockout / unknown). */
  group: string | null;
  totals: WorldCupTotalLine[];
  spreads: WorldCupSpreadLine[];
  /** First-half O/U goal lines (`first_half_totals`). */
  totals1h: WorldCupTotalLine[];
  /** Second-half O/U goal lines (`second_half_totals`). */
  totals2h: WorldCupTotalLine[];
  /** Per-team O/U goal lines (`soccer_team_totals`). */
  teamTotals: WorldCupTeamTotalLine[];
  /** Per-team first-half O/U goal lines (`soccer_first_half_team_totals`). */
  teamTotals1h: WorldCupTeamTotalLine[];
  /** Per-team second-half O/U goal lines (`soccer_second_half_team_totals`). */
  teamTotals2h: WorldCupTeamTotalLine[];
  /** Both Teams to Score (`both_teams_to_score`). */
  btts: WorldCupBinaryMarket | null;
  /** Both Teams to Score in 1st half (`both_teams_to_score_first_half`). */
  btts1h: WorldCupBinaryMarket | null;
  /** Both Teams to Score in 2nd half (`both_teams_to_score_second_half`). */
  btts2h: WorldCupBinaryMarket | null;
  /** Exact-score legs from the "-exact-score" companion. */
  exactScores: WorldCupExactScore[];
  /** 1/X/2 halftime-result legs from the "-halftime-result" companion. */
  halftime: WorldCupHalftimeLeg[];
  /** Total-corners O/U lines from the "-total-corners" companion. */
  corners: WorldCupTotalLine[];
  /** Per-team corners O/U (`soccer_team_total_corners`). */
  cornersTeam: WorldCupTeamTotalLine[];
  /** 1st-half corners O/U (`soccer_first_half_total_corners`). */
  corners1h: WorldCupTotalLine[];
  /** 2nd-half corners O/U (`soccer_second_half_total_corners`). */
  corners2h: WorldCupTotalLine[];
  /** Odd/Even total corners (`soccer_game_corners_odd_even`). */
  cornersOddEven: WorldCupMarketLeg[];
  /** Team to take the first corner (`soccer_first_corner`). */
  cornersFirst: WorldCupMarketLeg[];
  /** Player props (goals/assists/shots/…) from the "-player-props" companion. */
  playerProps: WorldCupPlayerProps;
  /** First-to-score legs from the "-first-to-score" companion. */
  firstToScore: WorldCupMarketLeg[];
  /** Count of extra (non-moneyline) markets available — drives the "+N" badge. */
  altCount: number;
};

const EMPTY_PLAYER_PROPS: WorldCupPlayerProps = {
  goals: [],
  assists: [],
  shots: [],
  shotsOnTarget: [],
  goalsAssists: [],
  saves: [],
};

/**
 * Strip the heavy detail-only companion data from a fixture cluster so the list
 * (`/api/world-cup/fixtures`) payload stays small. These fields (player props,
 * exact scores, corners, team totals, halves, BTTS, first-to-score) are only read
 * by the match detail view, which lazy-loads the full cluster per fixture. The grid
 * keeps moneyline/totals/spreads + `altCount` (the "+N" badge is already counted).
 * Returns a fully-typed cluster with those arrays emptied — no type churn for the
 * grid, but ~75% smaller on the wire (playerProps alone was ~62% of the payload).
 */
export function toListCluster(
  cluster: WorldCupFixtureCluster,
): WorldCupFixtureCluster {
  return {
    ...cluster,
    playerProps: EMPTY_PLAYER_PROPS,
    exactScores: [],
    halftime: [],
    corners: [],
    cornersTeam: [],
    corners1h: [],
    corners2h: [],
    cornersOddEven: [],
    cornersFirst: [],
    teamTotals: [],
    teamTotals1h: [],
    teamTotals2h: [],
    totals1h: [],
    totals2h: [],
    btts: null,
    btts1h: null,
    btts2h: null,
    firstToScore: [],
  };
}

// Fixtures and the group-winner events sometimes name the same team
// differently. Map the fixture spelling → the group-winner spelling.
const TEAM_GROUP_ALIASES: Record<string, string> = {
  "korea republic": "south korea",
  "ir iran": "iran",
  "china pr": "china",
  usa: "united states",
};

const TEAM_CODE_ALIASES: Record<string, string[]> = {
  croatia: ["cro", "hrv"],
  "dr congo": ["drc", "cod", "cgo"],
  england: ["eng"],
  "korea republic": ["kor"],
  netherlands: ["nld", "ned"],
  portugal: ["por", "prt"],
  "saudi arabia": ["sau", "ksa"],
  spain: ["esp", "spa"],
  "south africa": ["rsa", "zaf"],
  "south korea": ["kor"],
  switzerland: ["sui", "che"],
  türkiye: ["tur"],
  turkey: ["tur"],
  "united states": ["usa"],
  usa: ["usa"],
};

// ── Helpers ──

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toNum(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * Aggressive key for matching the same country across Gamma's inconsistent
 * spellings: lowercases, folds "&" → "and", drops the standalone word "and",
 * then strips everything but a–z. So "Bosnia and Herzegovina", "Bosnia &
 * Herzegovina" and "Bosnia-Herzegovina" all collapse to "bosniaherzegovina".
 */
function flagKey(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\band\b/g, " ")
    .replace(/[^a-z]/g, "");
}

/** Convert Gamma's "2026-06-08 18:45:00+00" / ISO timestamps to a strict ISO string. */
function toIso(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  // Normalize "YYYY-MM-DD HH:MM:SS+00" → "YYYY-MM-DDTHH:MM:SS+00:00"
  let candidate = raw.replace(" ", "T");
  if (/[+-]\d{2}$/.test(candidate)) candidate += ":00";
  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function isDrawTitle(title: unknown): boolean {
  return /\b(draw|tie)\b/i.test(String(title ?? ""));
}

function teamFromGamma(raw: GammaLooseRecord | undefined): WorldCupTeam | null {
  if (!raw) return null;
  const name = String(raw.name ?? "").trim();
  if (!name) return null;
  return {
    name,
    abbreviation: raw.abbreviation ? String(raw.abbreviation) : null,
    logo: raw.logo ? String(raw.logo) : null,
    color: raw.color ? String(raw.color) : null,
  };
}

/** Split "Mexico vs. Korea Republic" → ["Mexico", "Korea Republic"]. */
function splitTitleTeams(title: string): [string, string] | null {
  const m = title.match(/^(.+?)\s+(?:vs\.?|v)\s+(.+)$/i);
  return m ? [m[1].trim(), m[2].trim()] : null;
}

type OutcomeLeg = {
  yesProb: number | null;
  /** Best ask (buy price) — what you pay; matches the trade panel. */
  yesAsk: number | null;
  yesTokenId: string | null;
  noTokenId: string | null;
  conditionId: string | null;
};

function legFromMarket(market: GammaLooseRecord): OutcomeLeg {
  const prices = parseJsonArray(market.outcomePrices);
  const tokens = parseJsonArray(market.clobTokenIds);
  return {
    yesProb: toNum(prices[0]),
    yesAsk: toNum(market.bestAsk),
    yesTokenId: tokens[0] != null ? String(tokens[0]) : null,
    noTokenId: tokens[1] != null ? String(tokens[1]) : null,
    conditionId: market.conditionId != null ? String(market.conditionId) : null,
  };
}

/**
 * Build a `normalized team name → group letter` map from the "World Cup Group X
 * Winner" futures events (which list each group's teams as child markets).
 */
function buildTeamGroupMap(events: GammaLooseRecord[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const event of events) {
    const title = String(event.title ?? "");
    const m = title.match(/world cup group ([a-l]) winner/i);
    if (!m) continue;
    const letter = m[1].toUpperCase();
    const markets = parseJsonArray(event.markets) as GammaLooseRecord[];
    for (const market of markets) {
      const team = normalizeName(market.groupItemTitle);
      if (!team || team === "other") continue;
      map.set(team, letter);
    }
  }
  return map;
}

function lookupGroup(
  team: WorldCupTeam | null,
  groupMap: Map<string, string>,
): string | null {
  if (!team) return null;
  const key = normalizeName(team.name);
  return (
    groupMap.get(key) ?? groupMap.get(TEAM_GROUP_ALIASES[key] ?? "") ?? null
  );
}

// Companion-event slug suffixes Polymarket attaches to a fixture's base slug.
const COMPANION_SUFFIXES = [
  "more-markets",
  "exact-score",
  "halftime-result",
  "total-corners",
  "first-to-score",
  "player-props",
] as const;
type CompanionKind = (typeof COMPANION_SUFFIXES)[number];

type CompanionEvents = Partial<Record<CompanionKind, GammaLooseRecord>>;

/** True when the slug is a per-fixture companion event (not a standalone market). */
export function isCompanionSlug(slug: string): boolean {
  return COMPANION_SUFFIXES.some((s) => slug.endsWith(`-${s}`));
}

/** Map `baseSlug → { suffix → companion event }` for all known companion kinds. */
function buildCompanionMap(
  events: GammaLooseRecord[],
): Map<string, CompanionEvents> {
  const map = new Map<string, CompanionEvents>();
  for (const e of events) {
    const slug = String(e.slug ?? "");
    for (const suffix of COMPANION_SUFFIXES) {
      if (!slug.endsWith(`-${suffix}`)) continue;
      const base = slug.slice(0, -(suffix.length + 1));
      const entry = map.get(base) ?? {};
      entry[suffix] = e;
      map.set(base, entry);
      break;
    }
  }
  return map;
}

function companionMarkets(
  event: GammaLooseRecord | undefined,
): GammaLooseRecord[] {
  return event ? (parseJsonArray(event.markets) as GammaLooseRecord[]) : [];
}

function marketCondition(m: GammaLooseRecord): string | null {
  return m.conditionId != null ? String(m.conditionId) : null;
}

type MoreMarkets = {
  totals: WorldCupTotalLine[];
  spreads: WorldCupSpreadLine[];
  totals1h: WorldCupTotalLine[];
  totals2h: WorldCupTotalLine[];
  teamTotals: WorldCupTeamTotalLine[];
  teamTotals1h: WorldCupTeamTotalLine[];
  teamTotals2h: WorldCupTeamTotalLine[];
  btts: WorldCupBinaryMarket | null;
  btts1h: WorldCupBinaryMarket | null;
  btts2h: WorldCupBinaryMarket | null;
};

/**
 * Parse everything inside the "-more-markets" companion: full-game + 1st-half
 * totals (incl. per-team) and spreads (home-perspective), plus BTTS markets.
 */
function parseMoreMarkets(
  event: GammaLooseRecord | undefined,
  homeName: string,
  awayName: string,
): MoreMarkets {
  const out: MoreMarkets = {
    totals: [],
    spreads: [],
    totals1h: [],
    totals2h: [],
    teamTotals: [],
    teamTotals1h: [],
    teamTotals2h: [],
    btts: null,
    btts1h: null,
    btts2h: null,
  };
  for (const m of companionMarkets(event)) {
    const type = String(m.sportsMarketType ?? "");
    const line = toNum(m.line);
    const prices = parseJsonArray(m.outcomePrices);
    const tokens = parseJsonArray(m.clobTokenIds);
    const tok = (i: number) => (tokens[i] != null ? String(tokens[i]) : null);
    const conditionId = marketCondition(m);
    const totalLine = (): WorldCupTotalLine | null =>
      line == null
        ? null
        : {
            line,
            overProb: toNum(prices[0]),
            underProb: toNum(prices[1]),
            overToken: tok(0),
            underToken: tok(1),
            conditionId,
          };
    // Per-team totals carry the team in the question ("…: Mexico O/U 1.5").
    const teamTotalLine = (): WorldCupTeamTotalLine | null => {
      if (line == null) return null;
      const q = String(m.question ?? "");
      const team = q.includes(homeName)
        ? ("home" as const)
        : q.includes(awayName)
          ? ("away" as const)
          : null;
      // Question format is "A vs. B: <team> …" — match on the part after ":".
      const tail = q.split(":").slice(1).join(":");
      const teamFromTail = tail.includes(homeName)
        ? ("home" as const)
        : tail.includes(awayName)
          ? ("away" as const)
          : team;
      if (!teamFromTail) return null;
      return {
        team: teamFromTail,
        teamName: teamFromTail === "home" ? homeName : awayName,
        line,
        overProb: toNum(prices[0]),
        underProb: toNum(prices[1]),
        overToken: tok(0),
        underToken: tok(1),
        conditionId,
      };
    };
    const binary = (): WorldCupBinaryMarket => ({
      yesProb: toNum(prices[0]),
      noProb: toNum(prices[1]),
      yesToken: tok(0),
      noToken: tok(1),
      conditionId,
    });

    if (type === "totals") {
      const t = totalLine();
      if (t) out.totals.push(t);
    } else if (type === "first_half_totals") {
      const t = totalLine();
      if (t) out.totals1h.push(t);
    } else if (type === "soccer_team_totals") {
      const t = teamTotalLine();
      if (t) out.teamTotals.push(t);
    } else if (type === "soccer_first_half_team_totals") {
      const t = teamTotalLine();
      if (t) out.teamTotals1h.push(t);
    } else if (type === "second_half_totals") {
      const t = totalLine();
      if (t) out.totals2h.push(t);
    } else if (type === "soccer_second_half_team_totals") {
      const t = teamTotalLine();
      if (t) out.teamTotals2h.push(t);
    } else if (type === "both_teams_to_score") {
      out.btts = binary();
    } else if (type === "both_teams_to_score_first_half") {
      out.btts1h = binary();
    } else if (type === "both_teams_to_score_second_half") {
      out.btts2h = binary();
    } else if (type === "spreads") {
      if (line == null) continue;
      const outs = parseJsonArray(m.outcomes).map((x) => String(x ?? ""));
      // The feed lists each handicap from both teams' views. Home-perspective
      // markets give the home negative ladder (Qatar -1.5…); away-perspective
      // markets ARE the home positive ladder (Switzerland -1.5 ≡ Qatar +1.5),
      // so flip them to home perspective instead of dropping them.
      const homeFirst = normalizeName(outs[0]) === normalizeName(homeName);
      const awayFirst = normalizeName(outs[0]) === normalizeName(awayName);
      if (!homeFirst && !awayFirst) continue;
      out.spreads.push(
        homeFirst
          ? {
              line,
              homeName: outs[0],
              awayName: outs[1] ?? "",
              homeProb: toNum(prices[0]),
              awayProb: toNum(prices[1]),
              homeToken: tok(0),
              awayToken: tok(1),
              conditionId,
            }
          : {
              line: -line,
              homeName: outs[1] ?? homeName,
              awayName: outs[0],
              homeProb: toNum(prices[1]),
              awayProb: toNum(prices[0]),
              homeToken: tok(1),
              awayToken: tok(0),
              conditionId,
            },
      );
    }
  }
  // Both perspectives can resolve to the same home line — keep one per line.
  const seenSpreadLines = new Set<number>();
  out.spreads = out.spreads.filter((s) => {
    if (seenSpreadLines.has(s.line)) return false;
    seenSpreadLines.add(s.line);
    return true;
  });
  out.totals.sort((a, b) => a.line - b.line);
  out.totals1h.sort((a, b) => a.line - b.line);
  out.spreads.sort((a, b) => a.line - b.line);
  out.teamTotals.sort((a, b) => a.line - b.line);
  out.teamTotals1h.sort((a, b) => a.line - b.line);
  return out;
}

/**
 * Parse "-exact-score" legs. Question format:
 * "Exact Score: Mexico 2 - 1 South Africa?" / "Exact Score: Any Other Score?".
 * Goals are mapped onto home/away by matching the leading team name.
 */
function parseExactScores(
  event: GammaLooseRecord | undefined,
  homeName: string,
): WorldCupExactScore[] {
  const out: WorldCupExactScore[] = [];
  for (const m of companionMarkets(event)) {
    if (String(m.sportsMarketType ?? "") !== "soccer_exact_score") continue;
    const q = String(m.question ?? "");
    const tokens = parseJsonArray(m.clobTokenIds);
    const prices = parseJsonArray(m.outcomePrices);
    const base = {
      prob: toNum(prices[0]),
      token: tokens[0] != null ? String(tokens[0]) : null,
      conditionId: marketCondition(m),
    };
    if (/any other score/i.test(q)) {
      out.push({
        ...base,
        homeGoals: null,
        awayGoals: null,
        isOther: true,
        label: "Any Other Score",
      });
      continue;
    }
    const match = q.match(
      /exact score:\s*(.+?)\s+(\d+)\s*-\s*(\d+)\s+(.+?)\?/i,
    );
    if (!match) continue;
    const firstIsHome = normalizeName(match[1]) === normalizeName(homeName);
    const a = Number(match[2]);
    const b = Number(match[3]);
    const homeGoals = firstIsHome ? a : b;
    const awayGoals = firstIsHome ? b : a;
    out.push({
      ...base,
      homeGoals,
      awayGoals,
      isOther: false,
      label: `${homeGoals} - ${awayGoals}`,
    });
  }
  out.sort((x, y) => {
    if (x.isOther !== y.isOther) return x.isOther ? 1 : -1;
    return (
      (x.homeGoals ?? 0) - (y.homeGoals ?? 0) ||
      (x.awayGoals ?? 0) - (y.awayGoals ?? 0)
    );
  });
  return out;
}

/**
 * Parse "-halftime-result" legs ("Mexico leading at halftime?", "… Draw at
 * halftime?") into ordered 1 / X / 2 rows.
 */
function parseHalftime(
  event: GammaLooseRecord | undefined,
  homeName: string,
  awayName: string,
): WorldCupHalftimeLeg[] {
  const out: WorldCupHalftimeLeg[] = [];
  for (const m of companionMarkets(event)) {
    if (String(m.sportsMarketType ?? "") !== "soccer_halftime_result") continue;
    const q = String(m.question ?? "");
    const tokens = parseJsonArray(m.clobTokenIds);
    const prices = parseJsonArray(m.outcomePrices);
    const base = {
      prob: toNum(prices[0]),
      token: tokens[0] != null ? String(tokens[0]) : null,
      conditionId: marketCondition(m),
    };
    if (/draw at halftime/i.test(q)) {
      out.push({ ...base, tag: "X", label: "Draw at Halftime" });
    } else if (q.includes(homeName)) {
      out.push({ ...base, tag: "1", label: homeName });
    } else if (q.includes(awayName)) {
      out.push({ ...base, tag: "2", label: awayName });
    }
  }
  const order = { "1": 0, X: 1, "2": 2 } as const;
  out.sort((a, b) => order[a.tag] - order[b.tag]);
  return out;
}

type ParsedCorners = {
  /** Total corners O/U (`total_corners`). */
  total: WorldCupTotalLine[];
  /** Per-team corners O/U (`soccer_team_total_corners`). */
  team: WorldCupTeamTotalLine[];
  /** 1st-half total corners O/U (`soccer_first_half_total_corners`). */
  h1: WorldCupTotalLine[];
  /** 2nd-half total corners O/U (`soccer_second_half_total_corners`). */
  h2: WorldCupTotalLine[];
  /** Odd/Even total corners (`soccer_game_corners_odd_even`). */
  oddEven: WorldCupMarketLeg[];
  /** Team to take the first corner (`soccer_first_corner`). */
  first: WorldCupMarketLeg[];
};

/**
 * Parse every market in the "-total-corners" companion: total / per-team / 1st &
 * 2nd half O/U lines, plus the Odd-Even and First-Corner novelty markets. They all
 * share one companion event (and one trade engine on the frontend).
 */
function parseCorners(
  event: GammaLooseRecord | undefined,
  homeName: string,
  awayName: string,
): ParsedCorners {
  const total: WorldCupTotalLine[] = [];
  const team: WorldCupTeamTotalLine[] = [];
  const h1: WorldCupTotalLine[] = [];
  const h2: WorldCupTotalLine[] = [];
  const oddEven: WorldCupMarketLeg[] = [];
  const first: WorldCupMarketLeg[] = [];
  for (const m of companionMarkets(event)) {
    const type = String(m.sportsMarketType ?? "");
    const prices = parseJsonArray(m.outcomePrices);
    const tokens = parseJsonArray(m.clobTokenIds);
    const tok = (i: number) => (tokens[i] != null ? String(tokens[i]) : null);
    const cond = marketCondition(m);
    const line = toNum(m.line);
    const ou = (): WorldCupTotalLine | null =>
      line == null
        ? null
        : {
            line,
            overProb: toNum(prices[0]),
            underProb: toNum(prices[1]),
            overToken: tok(0),
            underToken: tok(1),
            conditionId: cond,
          };
    if (type === "total_corners") {
      const t = ou();
      if (t) total.push(t);
    } else if (type === "soccer_first_half_total_corners") {
      const t = ou();
      if (t) h1.push(t);
    } else if (type === "soccer_second_half_total_corners") {
      const t = ou();
      if (t) h2.push(t);
    } else if (type === "soccer_team_total_corners") {
      if (line == null) continue;
      // Question is "A vs. B: <team> O/U {line} Corners" — match the part after ":".
      const tail = String(m.question ?? "")
        .split(":")
        .slice(1)
        .join(":");
      const side = tail.includes(homeName)
        ? ("home" as const)
        : tail.includes(awayName)
          ? ("away" as const)
          : null;
      if (!side) continue;
      team.push({
        team: side,
        teamName: side === "home" ? homeName : awayName,
        line,
        overProb: toNum(prices[0]),
        underProb: toNum(prices[1]),
        overToken: tok(0),
        underToken: tok(1),
        conditionId: cond,
      });
    } else if (type === "soccer_game_corners_odd_even") {
      parseJsonArray(m.outcomes).forEach((o, i) => {
        oddEven.push({
          label: String(o ?? "") || (i === 0 ? "Odd" : "Even"),
          prob: toNum(prices[i]),
          token: tok(i),
          conditionId: cond,
        });
      });
    } else if (type === "soccer_first_corner") {
      parseJsonArray(m.outcomes).forEach((o, i) => {
        first.push({
          label: String(o ?? ""),
          prob: toNum(prices[i]),
          token: tok(i),
          conditionId: cond,
        });
      });
    }
  }
  const byLine = (a: WorldCupTotalLine, b: WorldCupTotalLine) =>
    a.line - b.line;
  total.sort(byLine);
  h1.sort(byLine);
  h2.sort(byLine);
  team.sort((a, b) => a.team.localeCompare(b.team) || a.line - b.line);
  return { total, team, h1, h2, oddEven, first };
}

/**
 * Parse "-first-to-score" legs ("Mexico to score first vs. …?", "… Neither
 * team to score first?") ordered home / neither / away.
 */
/**
 * Parse the "-player-props" companion: Yes/No markets like "Player: N+ goals".
 * Bucketed by `sportsMarketType`; the player name is the `groupItemTitle`/question
 * text before ":" and the threshold is `line + 0.5` (0.5 → "1+", 1.5 → "2+").
 */
function parsePlayerProps(
  event: GammaLooseRecord | undefined,
): WorldCupPlayerProps {
  const out: WorldCupPlayerProps = {
    goals: [],
    assists: [],
    shots: [],
    shotsOnTarget: [],
    goalsAssists: [],
    saves: [],
  };
  const bucket: Record<string, keyof WorldCupPlayerProps> = {
    soccer_player_goals: "goals",
    soccer_player_assists: "assists",
    soccer_player_shots: "shots",
    soccer_player_shots_on_target: "shotsOnTarget",
    soccer_player_goals_plus_assists: "goalsAssists",
    soccer_player_goalkeeper_saves: "saves",
  };
  // Map each possible team code/name prefix → flag. The player-prop image URL
  // encodes the player's team as its filename prefix
  // (".../worldcup-goal-props/qat-name.png"), but Gamma can mix FIFA/ISO codes
  // (e.g. Croatia can be CRO in the asset and HRV in the fixture metadata).
  const teamsByAbbr: Record<string, string> = {};
  const teams = parseJsonArray((event as GammaLooseRecord | undefined)?.teams);
  const addTeamLogoKey = (key: string, logo: string) => {
    const normalized = key.toLowerCase().trim();
    if (normalized) teamsByAbbr[normalized] = logo;
  };
  if (Array.isArray(teams)) {
    for (const t of teams as GammaLooseRecord[]) {
      const name = String(t?.name ?? "").trim();
      const abbr = String(t?.abbreviation ?? "")
        .toLowerCase()
        .trim();
      const logo = t?.logo != null ? String(t.logo) : "";
      if (!logo) continue;
      addTeamLogoKey(abbr, logo);
      addTeamLogoKey(flagKey(name), logo);
      addTeamLogoKey(flagKey(name).slice(0, 3), logo);
      for (const alias of TEAM_CODE_ALIASES[normalizeName(name)] ?? []) {
        addTeamLogoKey(alias, logo);
      }
    }
  }
  const teamLogoFromImage = (m: GammaLooseRecord): string | null => {
    const url = String(m.image ?? m.icon ?? "");
    const base = url.split("/").pop() ?? "";
    const abbr = base.split("-")[0]?.toLowerCase() ?? "";
    return teamsByAbbr[abbr] ?? teamsByAbbr[flagKey(abbr)] ?? null;
  };
  for (const m of companionMarkets(event)) {
    const key = bucket[String(m.sportsMarketType ?? "")];
    if (!key) continue;
    const line = toNum(m.line);
    if (line == null) continue;
    const title = String(m.groupItemTitle ?? m.question ?? "");
    const player = title.split(":")[0]?.trim();
    if (!player) continue;
    const threshold = Math.round(line + 0.5);
    const tokens = parseJsonArray(m.clobTokenIds);
    const prices = parseJsonArray(m.outcomePrices);
    out[key].push({
      player,
      threshold,
      label: `${threshold}+`,
      prob: toNum(prices[0]), // Yes side
      token: tokens[0] != null ? String(tokens[0]) : null,
      conditionId: marketCondition(m),
      teamLogo: teamLogoFromImage(m),
    });
  }
  for (const key of Object.keys(out) as (keyof WorldCupPlayerProps)[]) {
    out[key].sort(
      (a, b) => a.player.localeCompare(b.player) || a.threshold - b.threshold,
    );
  }
  return out;
}

function parseFirstToScore(
  event: GammaLooseRecord | undefined,
  homeName: string,
  awayName: string,
): WorldCupMarketLeg[] {
  const out: Array<WorldCupMarketLeg & { order: number }> = [];
  for (const m of companionMarkets(event)) {
    if (String(m.sportsMarketType ?? "") !== "soccer_first_to_score") continue;
    const q = String(m.question ?? "");
    const tokens = parseJsonArray(m.clobTokenIds);
    const prices = parseJsonArray(m.outcomePrices);
    const base = {
      prob: toNum(prices[0]),
      token: tokens[0] != null ? String(tokens[0]) : null,
      conditionId: marketCondition(m),
    };
    if (/neither team/i.test(q)) {
      out.push({ ...base, label: "No Goal", order: 1 });
    } else if (q.startsWith(homeName)) {
      out.push({ ...base, label: homeName, order: 0 });
    } else if (q.startsWith(awayName)) {
      out.push({ ...base, label: awayName, order: 2 });
    }
  }
  out.sort((a, b) => a.order - b.order);
  return out.map(({ order: _order, ...leg }) => leg);
}

// ── Mapper ──

/**
 * Map a single Polymarket Gamma World Cup fixture event into a 1X2 cluster.
 * Returns null if the event has no usable moneyline markets / teams.
 *
 * The child markets are NOT positionally ordered (Draw can come first), so legs
 * are matched by `groupItemTitle` against the team names, not by array index.
 */
export function worldCupEventToCluster(
  event: GammaLooseRecord,
  groupMap: Map<string, string> = new Map(),
  companionMap: Map<string, CompanionEvents> = new Map(),
): WorldCupFixtureCluster | null {
  const markets = parseJsonArray(event.markets) as GammaLooseRecord[];
  const moneyline = markets.filter(
    (m) => String(m.sportsMarketType ?? "") === "moneyline",
  );
  if (moneyline.length === 0) return null;

  const title = String(event.title ?? "").trim();
  const teams = parseJsonArray(event.teams) as GammaLooseRecord[];

  // Determine home/away from the explicit `ordering` field, falling back to the
  // title order ("A vs B" → A=home, B=away).
  let home = teamFromGamma(teams.find((t) => t.ordering === "home"));
  let away = teamFromGamma(teams.find((t) => t.ordering === "away"));
  if (!home || !away) {
    const split = splitTitleTeams(title);
    if (!split) return null;
    home = home ?? {
      name: split[0],
      abbreviation: null,
      logo: null,
      color: null,
    };
    away = away ?? {
      name: split[1],
      abbreviation: null,
      logo: null,
      color: null,
    };
  }

  // Match by flagKey (folds "&"/"and"/hyphens/accents → a-z) so a team named
  // differently between the event title and the market question still matches —
  // e.g. "Bosnia-Herzegovina" (title) vs "Bosnia and Herzegovina" (market).
  const drawMarket = moneyline.find((m) => isDrawTitle(m.groupItemTitle));
  const homeMarket = moneyline.find(
    (m) => flagKey(m.groupItemTitle) === flagKey(home?.name),
  );
  const awayMarket = moneyline.find(
    (m) => flagKey(m.groupItemTitle) === flagKey(away?.name),
  );
  if (!homeMarket || !awayMarket) return null;

  const homeLeg = legFromMarket(homeMarket);
  const awayLeg = legFromMarket(awayMarket);
  const drawLeg = drawMarket ? legFromMarket(drawMarket) : null;

  // Aligned outcome arrays. Draw is included only when the market exists.
  const outcomesJson: string[] = [home.name];
  const outcomePricesJson: Array<number> = [];
  const outcomeAskJson: Array<number | null> = [];
  const outcomeTokenIds: string[] = [];
  const outcomeConditionIds: string[] = [];

  outcomePricesJson.push(homeLeg.yesProb ?? Number.NaN);
  outcomeAskJson.push(homeLeg.yesAsk);
  outcomeTokenIds.push(homeLeg.yesTokenId ?? "");
  outcomeConditionIds.push(homeLeg.conditionId ?? "");

  if (drawLeg) {
    outcomesJson.push("Draw");
    outcomePricesJson.push(drawLeg.yesProb ?? Number.NaN);
    outcomeAskJson.push(drawLeg.yesAsk);
    outcomeTokenIds.push(drawLeg.yesTokenId ?? "");
    outcomeConditionIds.push(drawLeg.conditionId ?? "");
  }

  outcomesJson.push(away.name);
  outcomePricesJson.push(awayLeg.yesProb ?? Number.NaN);
  outcomeAskJson.push(awayLeg.yesAsk);
  outcomeTokenIds.push(awayLeg.yesTokenId ?? "");
  outcomeConditionIds.push(awayLeg.conditionId ?? "");

  const slug = String(event.slug ?? event.id ?? "").trim();
  const startTimeISO =
    toIso(homeMarket.gameStartTime) ?? toIso(event.startDate) ?? null;

  return {
    id: slug || title,
    title,
    topic: "worldcup",
    subcategoryKey: "soccer",
    eventKey: slug,
    startTimeISO,
    closesAtISO: toIso(event.endDate),
    outcomesJson,
    // Non-finite entries (missing leg price) serialize to null over JSON; the
    // card finite-checks each value before display.
    outcomePricesJson,
    outcomeAskJson,
    outcomeTokenIds,
    outcomeConditionIds,
    computed_rep_price: homeLeg.yesProb ?? null,
    agg_vol24h: toNum(event.volume24hr),
    agg_vol_total: toNum(event.volume),
    agg_liquidity: toNum(event.liquidity),
    venues: [
      {
        provider: "polymarket",
        yes: homeLeg.yesProb ?? null,
        no:
          homeLeg.yesProb != null
            ? Math.round((1 - homeLeg.yesProb) * 1000) / 1000
            : null,
        yesTokenId: homeLeg.yesTokenId,
        noTokenId: homeLeg.noTokenId,
        liquidity: toNum(homeMarket.liquidity),
        volume24h: toNum(homeMarket.volume24hr),
        imageUrl: event.image ? String(event.image) : null,
      },
    ],
    wcHome: home,
    wcAway: away,
    group: lookupGroup(home, groupMap) ?? lookupGroup(away, groupMap),
    ...(() => {
      const companions = companionMap.get(slug) ?? {};
      const more = parseMoreMarkets(
        companions["more-markets"],
        home.name,
        away.name,
      );
      const exactScores = parseExactScores(
        companions["exact-score"],
        home.name,
      );
      const halftime = parseHalftime(
        companions["halftime-result"],
        home.name,
        away.name,
      );
      const corners = parseCorners(
        companions["total-corners"],
        home.name,
        away.name,
      );
      const firstToScore = parseFirstToScore(
        companions["first-to-score"],
        home.name,
        away.name,
      );
      const playerProps = parsePlayerProps(companions["player-props"]);
      // "+N" badge = every tradeable market beyond the 3 moneyline legs.
      const altCount =
        more.totals.length +
        more.spreads.length +
        more.totals1h.length +
        more.teamTotals.length +
        more.teamTotals1h.length +
        (more.btts ? 1 : 0) +
        (more.btts1h ? 1 : 0) +
        exactScores.length +
        halftime.length +
        corners.total.length +
        corners.team.length +
        corners.h1.length +
        corners.h2.length +
        corners.oddEven.length +
        corners.first.length +
        firstToScore.length +
        playerProps.goals.length +
        playerProps.assists.length +
        playerProps.shots.length +
        playerProps.shotsOnTarget.length +
        playerProps.goalsAssists.length +
        playerProps.saves.length;
      return {
        ...more,
        exactScores,
        halftime,
        corners: corners.total,
        cornersTeam: corners.team,
        corners1h: corners.h1,
        corners2h: corners.h2,
        cornersOddEven: corners.oddEven,
        cornersFirst: corners.first,
        playerProps,
        firstToScore,
        altCount,
      };
    })(),
  };
}

/** Map a list of Gamma World Cup events into fixture clusters, sorted by kickoff. */
export function worldCupEventsToClusters(
  events: GammaLooseRecord[],
): WorldCupFixtureCluster[] {
  // The tag query returns both fixtures AND the group-winner futures, so the
  // team→group map is derived from the same payload (no extra fetch).
  const groupMap = buildTeamGroupMap(events);
  const companionMap = buildCompanionMap(events);
  const clusters: WorldCupFixtureCluster[] = [];
  for (const event of events) {
    const cluster = worldCupEventToCluster(event, groupMap, companionMap);
    if (cluster) clusters.push(cluster);
  }
  clusters.sort((a, b) => {
    const ta = a.startTimeISO
      ? Date.parse(a.startTimeISO)
      : Number.MAX_SAFE_INTEGER;
    const tb = b.startTimeISO
      ? Date.parse(b.startTimeISO)
      : Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });
  return clusters;
}

// ── Standings + outrights ──

export type WorldCupStanding = {
  name: string;
  logo: string | null;
  abbreviation: string | null;
  pl: number;
  w: number;
  d: number;
  l: number;
  pts: number;
};

/** Group letter "A".."L" → standings rows. */
export type WorldCupStandings = Record<string, WorldCupStanding[]>;

export type WorldCupOutrightOption = {
  name: string;
  cents: number | null;
  image: string | null;
};

/** Section a tournament future belongs to in the Outrights accordion. */
export type WorldCupOutrightCategory = "winner" | "groups" | "props";

export type WorldCupOutright = {
  title: string;
  slug: string;
  image: string | null;
  volume: number | null;
  category: WorldCupOutrightCategory;
  /** Top outcomes (team/name + implied cents), sorted by cents desc. */
  options: WorldCupOutrightOption[];
};

/**
 * Build `flagKey(country) → flag URL` from the whole tag payload. The group-
 * winner markets only carry a generic per-group image, so real per-country
 * flags are sourced from two reliable places:
 *  1. Fixture `teams[].logo` (square flags, same assets the match cards use).
 *  2. The `world-cup-winner` event's per-team market `image` (fills any team
 *     without a scheduled fixture). Added fill-only so fixtures win on conflict.
 */
function buildFlagMap(events: GammaLooseRecord[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const event of events) {
    const teams = parseJsonArray(event.teams) as GammaLooseRecord[];
    for (const t of teams) {
      const key = flagKey(t.name);
      if (key && t.logo) map.set(key, String(t.logo));
    }
  }
  for (const event of events) {
    if (String(event.slug ?? "") !== "world-cup-winner") continue;
    const markets = parseJsonArray(event.markets) as GammaLooseRecord[];
    for (const market of markets) {
      const key = flagKey(market.groupItemTitle);
      if (key && market.image && !map.has(key)) {
        map.set(key, String(market.image));
      }
    }
  }
  return map;
}

/**
 * Pre-tournament standings (PL/W/D/L/PTS all 0) per group. Team flags resolve
 * from `buildFlagMap` via `flagKey`, so every country gets its real flag
 * regardless of spelling. Real numbers come from TxOdds standings later.
 */
export function buildGroupStandings(
  events: GammaLooseRecord[],
): WorldCupStandings {
  const flags = buildFlagMap(events);
  const standings: WorldCupStandings = {};
  for (const event of events) {
    const m = String(event.title ?? "").match(
      /world cup group ([a-l]) winner/i,
    );
    if (!m) continue;
    const letter = m[1].toUpperCase();
    const markets = parseJsonArray(event.markets) as GammaLooseRecord[];
    const rows: WorldCupStanding[] = [];
    for (const market of markets) {
      const name = String(market.groupItemTitle ?? "").trim();
      if (!name || normalizeName(name) === "other") continue;
      rows.push({
        name,
        logo: flags.get(flagKey(name)) ?? null,
        abbreviation: null,
        pl: 0,
        w: 0,
        d: 0,
        l: 0,
        pts: 0,
      });
    }
    if (rows.length) {
      rows.sort((a, b) => a.name.localeCompare(b.name));
      standings[letter] = rows;
    }
  }
  return standings;
}

/** A finished group-stage match result, used to compute the points table. */
export type GroupResult = {
  group: string;
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
};

/**
 * Overlay finished match results onto the group-standings skeleton (from
 * `buildGroupStandings`) to compute PL/W/D/L/PTS. Team names are matched across
 * the fixture vs group-winner spellings via `flagKey` + `TEAM_GROUP_ALIASES`.
 * Each group is sorted by points, then wins, then name.
 */
export function computeStandings(
  skeleton: WorldCupStandings,
  results: GroupResult[],
): WorldCupStandings {
  const out: WorldCupStandings = {};
  const index = new Map<string, WorldCupStanding>(); // `${group}:${key}` → row
  // Alias-aware key so the skeleton spelling and the fixture spelling collapse to
  // the same value (e.g. "USA" vs "United States", "Korea Republic" vs "South
  // Korea"). Applied to BOTH the skeleton index and the result lookup — applying
  // it to only one side dropped aliased teams (USA wins never counted).
  const teamKey = (name: string) =>
    flagKey(TEAM_GROUP_ALIASES[normalizeName(name)] ?? name);
  for (const [group, rows] of Object.entries(skeleton)) {
    out[group] = rows.map((r) => {
      const row = { ...r, pl: 0, w: 0, d: 0, l: 0, pts: 0 };
      index.set(`${group}:${teamKey(row.name)}`, row);
      return row;
    });
  }
  for (const r of results) {
    const h = index.get(`${r.group}:${teamKey(r.home)}`);
    const a = index.get(`${r.group}:${teamKey(r.away)}`);
    if (!h || !a) continue;
    h.pl += 1;
    a.pl += 1;
    if (r.homeGoals > r.awayGoals) {
      h.w += 1;
      a.l += 1;
      h.pts += 3;
    } else if (r.homeGoals < r.awayGoals) {
      a.w += 1;
      h.l += 1;
      a.pts += 3;
    } else {
      h.d += 1;
      a.d += 1;
      h.pts += 1;
      a.pts += 1;
    }
  }
  for (const group of Object.keys(out)) {
    out[group].sort(
      (x, y) => y.pts - x.pts || y.w - x.w || x.name.localeCompare(y.name),
    );
  }
  return out;
}

/** Categorise a future by slug/title into a WorldCupOutrightCategory. */
function outrightCategory(
  slug: string,
  title: string,
): WorldCupOutrightCategory {
  if (slug === "world-cup-winner") return "winner";
  if (/world cup group [a-l] winner/i.test(title)) return "groups";
  return "props";
}

/**
 * Extract sorted option chips (name + implied cents + country flag) from an
 * event's markets. The per-market `image` is generic for group-stage-winner
 * events, so flags resolve from `flags` (real per-country) first.
 */
function outrightOptions(
  markets: GammaLooseRecord[],
  flags: Map<string, string>,
): WorldCupOutrightOption[] {
  const opts: WorldCupOutrightOption[] = [];
  // Single-binary future (e.g. "Will Neymar play in the World Cup?") — one market
  // with no groupItemTitle. Show the YES side so the card isn't empty.
  if (markets.length === 1) {
    const m = markets[0];
    const name = String(m?.groupItemTitle ?? "").trim();
    if (!name) {
      const prob = toNum(parseJsonArray(m?.outcomePrices)[0]);
      if (prob != null) {
        opts.push({
          name: "Yes",
          cents: Math.round(prob * 1000) / 10,
          image: m?.image ? String(m.image) : null,
        });
      }
      return opts;
    }
  }
  for (const market of markets) {
    // Some multi-outcome futures (e.g. "Player to be in Starting 11") leave
    // groupItemTitle empty and carry the option name in `question` instead.
    const name =
      String(market.groupItemTitle ?? "").trim() ||
      String(market.question ?? "").trim();
    if (!name || normalizeName(name) === "other") continue;
    const prob = toNum(parseJsonArray(market.outcomePrices)[0]);
    if (prob == null) continue;
    opts.push({
      name,
      cents: Math.round(prob * 1000) / 10,
      image:
        flags.get(flagKey(name)) ??
        (market.image ? String(market.image) : null),
    });
  }
  opts.sort((a, b) => (b.cents ?? 0) - (a.cents ?? 0));
  return opts;
}

/** Tournament-level futures (Winner, Golden Boot, group winners, …). */
export function buildOutrights(events: GammaLooseRecord[]): WorldCupOutright[] {
  const flags = buildFlagMap(events);
  const out: WorldCupOutright[] = [];
  for (const event of events) {
    const markets = parseJsonArray(event.markets) as GammaLooseRecord[];
    if (markets.length === 0) continue;
    // Skip per-match fixtures (those are the 1X2 clusters).
    if (markets.some((mk) => String(mk.sportsMarketType ?? "") === "moneyline"))
      continue;
    const title = String(event.title ?? "").trim();
    if (!title) continue;
    const slug = String(event.slug ?? event.id ?? "");
    // Skip per-fixture companion events (exact score, corners, …) — they
    // belong to the match detail page, not the Outrights accordion.
    if (isCompanionSlug(slug)) continue;
    out.push({
      title,
      slug,
      image: event.image ? String(event.image) : null,
      volume: toNum(event.volume),
      category: outrightCategory(slug, title),
      options: outrightOptions(markets, flags),
    });
  }
  out.sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  return out;
}

/** Everything the World Cup section needs, from one tag fetch. */
export function buildWorldCupData(events: GammaLooseRecord[]): {
  clusters: WorldCupFixtureCluster[];
  standings: WorldCupStandings;
  outrights: WorldCupOutright[];
} {
  return {
    clusters: worldCupEventsToClusters(events),
    standings: buildGroupStandings(events),
    outrights: buildOutrights(events),
  };
}
