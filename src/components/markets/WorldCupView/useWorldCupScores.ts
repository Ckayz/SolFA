"use client";

import { useEffect, useState } from "react";

// TxOdds soccer game-phase codes (statusSoccerId, 1..19). "Live" = the match is
// in progress or in a mid-match break (HT, waiting-for-ET, ET HT, waiting-pens).
// Everything else is pre-match, finished, or off (interrupted/abandoned/etc).
const LIVE_PHASES = new Set([2, 3, 4, 6, 7, 8, 9, 11, 12]);

// Phases that mean the match is OVER: FT, FT(AET), FT(Pens). "Finished" must
// check these explicitly — `!isLive` alone also matches a not-started frame
// (statusSoccerId 1; lineups/weather arrive ~1h before kickoff) and would
// render an upcoming match as Full-time.
const FINISHED_PHASES = new Set([5, 10, 13]);
export const isFinishedScore = (
  s?: { statusSoccerId: number | null } | null,
): boolean =>
  !!s && s.statusSoccerId != null && FINISHED_PHASES.has(s.statusSoccerId);

export type WorldCupMatchEvent = {
  minute: number | null;
  type:
    | "goal"
    | "penalty"
    | "yellow"
    | "red"
    | "var"
    | "corner"
    | "substitution";
  team: "home" | "away";
  /** Player name when resolvable from the lineups (else null/absent). */
  player?: string | null;
};

/** Per-team stat snapshot for one period (full game, 1st half, 2nd half, …). */
export type PeriodStats = {
  homeGoals: number | null;
  awayGoals: number | null;
  homeYellow: number | null;
  awayYellow: number | null;
  homeRed: number | null;
  awayRed: number | null;
  homeCorners: number | null;
  awayCorners: number | null;
};

/** Aggregated in-play stats for one team (possession/shots/attacks). */
export type TeamStats = {
  shots: number;
  shotsOnTarget: number;
  attacks: number;
  dangerousAttacks: number;
  possessionPct: number | null;
};

export type PlayerLine = "GK" | "DEF" | "MID" | "FWD";

export type LineupPlayer = {
  name: string;
  number: string | null;
  starter: boolean;
  line: PlayerLine;
};

export type TeamLineup = {
  name: string | null;
  players: LineupPlayer[];
  /** Head coach / manager — present only when the feed provides it. */
  coach?: string | null;
  /** Formation string (e.g. "4-3-3") — present only when the feed provides it. */
  formation?: string | null;
};

/** Pressure per ~5-min bucket (minute = bucket start), home vs away. */
export type MomentumPoint = { minute: number; home: number; away: number };

export type WorldCupLiveScore = {
  startTimeMs: number | null;
  /** Home/away team names from the feed — used to disambiguate matches that
   *  kick off at the same minute (final group matchday plays in pairs). */
  homeName: string | null;
  awayName: string | null;
  homeGoals: number | null;
  awayGoals: number | null;
  minute: number | null;
  statusSoccerId: number | null;
  gameState: string | null;
  isLive: boolean;
  /** Human phase label ("1st Half" / "Half-time" / "2nd Half" / "Full-time" …). */
  phase: string;
  // Per-team counters from TxOdds scoreSoccer (null until a live feed populates).
  homeCorners: number | null;
  awayCorners: number | null;
  homeYellow: number | null;
  awayYellow: number | null;
  homeRed: number | null;
  awayRed: number | null;
  /** Per-half breakdown (TxOdds +1000/+2000 period keys); null if unavailable. */
  periods: { h1: PeriodStats; h2: PeriodStats } | null;
  /** Aggregated possession/shots/attacks per team; null until live. */
  stats: { home: TeamStats; away: TeamStats } | null;
  /** Starting XI + bench per team; null until lineups arrive. */
  lineups: { home: TeamLineup; away: TeamLineup } | null;
  /** Weather conditions (e.g. ["Overcast","Day"]); null if unavailable. */
  weather: string[] | null;
  /** Pitch conditions (e.g. ["Dry","Excellent"]); null if unavailable. */
  pitch: string[] | null;
  /** Per-team kit colour from the `jersey` action; null if unavailable. */
  homeJersey: string | null;
  awayJersey: string | null;
  /** Pressure-over-time (per ~5min bucket); null until possession data arrives. */
  momentum: MomentumPoint[] | null;
  /** Chronological events derived from the TxOdds score-update sequence. */
  events: WorldCupMatchEvent[];
};

export type ScorePayload = {
  startTimeMs: number | null;
  homeName?: string | null;
  awayName?: string | null;
  homeGoals: number | null;
  awayGoals: number | null;
  minute: number | null;
  statusSoccerId: number | null;
  gameState: string | null;
  homeCorners?: number | null;
  awayCorners?: number | null;
  homeYellow?: number | null;
  awayYellow?: number | null;
  homeRed?: number | null;
  awayRed?: number | null;
  periods?: { h1: PeriodStats; h2: PeriodStats } | null;
  stats?: { home: TeamStats; away: TeamStats } | null;
  lineups?: { home: TeamLineup; away: TeamLineup } | null;
  weather?: string[] | null;
  pitch?: string[] | null;
  homeJersey?: string | null;
  awayJersey?: string | null;
  momentum?: MomentumPoint[] | null;
  events?: WorldCupMatchEvent[];
};

/** Map a TxOdds statusSoccerId (1..19) to a short phase label. */
export function phaseLabel(id: number | null, minute: number | null): string {
  switch (id) {
    case 1:
      return "Not started";
    case 2:
      return "1st Half";
    case 3:
      return "Half-time";
    case 4:
      return "2nd Half";
    case 5:
      return "Full-time";
    case 6:
    case 7:
    case 9:
      return "Extra Time";
    case 8:
      return "ET Half-time";
    case 10:
      return "Full-time (AET)";
    case 11:
    case 12:
      return "Penalties";
    case 13:
      return "Full-time (Pens)";
    case 14:
      return "Interrupted";
    case 15:
      return "Abandoned";
    case 16:
      return "Cancelled";
    case 17:
    case 18:
      return "Suspended";
    case 19:
      return "Postponed";
    default:
      return minute != null ? `${minute}'` : "Live";
  }
}

/** "2026-06-11T19:00" — minute-resolution kickoff key shared by both sources. */
export function kickoffMinuteKey(
  startTime: string | number | null | undefined,
): string | null {
  if (startTime == null) return null;
  const ms = typeof startTime === "number" ? startTime : Date.parse(startTime);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 16);
}

// Cross-source team-name matching. TxOdds and Polymarket spell some teams
// differently; strip accents/punctuation, lowercase, then alias to a canonical.
const TEAM_ALIASES: Record<string, string> = {
  southkorea: "korea",
  korearepublic: "korea",
  czechia: "czech",
  czechrepublic: "czech",
  turkiye: "turkey",
  cotedivoire: "ivorycoast",
  caboverde: "capeverde",
  drcongo: "congodr",
  unitedstates: "usa",
  iriran: "iran",
};
function teamToken(name: string | null | undefined): string {
  // NFD decomposes accents (é → e + combining mark); the final [^a-z] strip
  // then removes the marks, so "Côte d'Ivoire" → "cotedivoire". Fold "&"/"and"
  // so "Bosnia and Herzegovina" (Polymarket) == "Bosnia & Herzegovina" (TxOdds).
  const n = (name ?? "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\band\b/g, " ")
    .replace(/[^a-z]/g, "");
  return TEAM_ALIASES[n] ?? n;
}
/** Order-independent key for a match's two teams. */
export function teamPairKey(
  a: string | null | undefined,
  b: string | null | undefined,
): string {
  return [teamToken(a), teamToken(b)].sort().join("|");
}

/**
 * Resolve a fixture's live score from a `minuteKey → scores[]` map. Most minutes
 * hold one match; when two kick off at the same minute (final group matchday),
 * disambiguate by team pair (falling back to the first if names don't resolve).
 */
export function resolveScore(
  scores: Map<string, WorldCupLiveScore[]>,
  startTime: string | number | null | undefined,
  homeName?: string | null,
  awayName?: string | null,
): WorldCupLiveScore | undefined {
  // Primary: match by team pair. A pair is unique per match, so this attaches
  // even when TxOdds and Polymarket disagree on the kickoff minute — e.g. a late
  // kickoff where TxOdds reports the actual start (19:05) but Polymarket keeps
  // the scheduled time (19:00).
  if (homeName && awayName) {
    const byPair = scores.get(`pair:${teamPairKey(homeName, awayName)}`);
    if (byPair && byPair.length > 0) return byPair[0];
  }
  // Fallback: kickoff minute (nameless feed / legacy mock keys).
  const key = kickoffMinuteKey(startTime);
  if (!key) return undefined;
  const list = scores.get(key);
  if (!list || list.length === 0) return undefined;
  if (list.length === 1) return list[0];
  const want = teamPairKey(homeName, awayName);
  return (
    list.find((s) => teamPairKey(s.homeName, s.awayName) === want) ?? list[0]
  );
}

// ── DEV-ONLY live simulation ──
// Drive the mocked-live matches off a wall-clock so the UI visibly evolves
// (minute ticks, stats grow, events pop, score/momentum change). 1 match-minute
// per `SIM_SPEED_MS`; loops every `SIM_TOTAL` match-minutes.
const SIM_SPEED_MS = 2000;
const SIM_TOTAL = 100;

// One full-match event script (shared by the live mocks at different offsets).
const SIM_EVENTS: WorldCupMatchEvent[] = [
  { minute: 8, type: "corner", team: "home", player: null },
  { minute: 12, type: "goal", team: "home", player: "S. Triker" },
  { minute: 19, type: "corner", team: "away", player: null },
  { minute: 23, type: "yellow", team: "away", player: "L. Back" },
  { minute: 28, type: "penalty", team: "away", player: "F. Ward" },
  { minute: 31, type: "corner", team: "home", player: null },
  { minute: 38, type: "corner", team: "home", player: null },
  { minute: 40, type: "var", team: "home", player: null },
  { minute: 44, type: "yellow", team: "home", player: "D. Mid" },
  { minute: 52, type: "corner", team: "away", player: null },
  { minute: 55, type: "red", team: "away", player: "L. Back" },
  { minute: 58, type: "substitution", team: "home", player: "P. Maker" },
  { minute: 63, type: "corner", team: "home", player: null },
  { minute: 67, type: "goal", team: "home", player: "P. Maker" },
  { minute: 70, type: "corner", team: "away", player: null },
  { minute: 74, type: "goal", team: "away", player: "W. Inger" },
  { minute: 81, type: "corner", team: "home", player: null },
  { minute: 87, type: "yellow", team: "away", player: "S. Top" },
];

/** Map wall-clock → simulated match minute/phase for a given start offset. */
function simClock(
  offset: number,
  nowMs: number,
): { gate: number; minute: number | null; status: number; phase: string } {
  const cycle = (nowMs / SIM_SPEED_MS + offset) % SIM_TOTAL;
  if (cycle < 45) {
    const m = Math.floor(cycle);
    return { gate: m, minute: m, status: 2, phase: "1st Half" };
  }
  if (cycle < 50)
    return { gate: 45, minute: null, status: 3, phase: "Half-time" };
  if (cycle < 95) {
    const m = Math.floor(cycle) - 5; // 45..89
    return { gate: m, minute: m, status: 4, phase: "2nd Half" };
  }
  return { gate: 90, minute: 90, status: 4, phase: "2nd Half" };
}

/**
 * DEV-ONLY mock: mark the first N fixtures (sorted by kickoff) as live so the
 * live UI can be previewed before the tournament. Keyed by `kickoffMinuteKey`
 * so the list and the detail page agree on exactly which matches are "live" —
 * any fixture NOT in this map is treated as not-live. Remove callers + the
 * WC_MOCK_* flags to go fully live. `nowMs` drives the live simulation clock.
 */
export function buildMockScores(
  clusters: Array<{
    startTimeISO?: string | null;
    wcHome?: { name?: string | null } | null;
    wcAway?: { name?: string | null } | null;
  }>,
  nowMs: number = Date.now(),
): Map<string, WorldCupLiveScore[]> {
  const base = {
    phase: "1st Half",
    homeCorners: 4,
    awayCorners: 2,
    homeYellow: 1,
    awayYellow: 0,
    homeRed: 0,
    awayRed: 0,
    periods: {
      h1: {
        homeGoals: 1,
        awayGoals: 0,
        homeYellow: 0,
        awayYellow: 0,
        homeRed: 0,
        awayRed: 0,
        homeCorners: 3,
        awayCorners: 1,
      },
      h2: {
        homeGoals: 1,
        awayGoals: 1,
        homeYellow: 1,
        awayYellow: 0,
        homeRed: 0,
        awayRed: 0,
        homeCorners: 1,
        awayCorners: 1,
      },
    },
    stats: {
      home: {
        shots: 11,
        shotsOnTarget: 4,
        attacks: 88,
        dangerousAttacks: 41,
        possessionPct: 57,
      },
      away: {
        shots: 6,
        shotsOnTarget: 2,
        attacks: 72,
        dangerousAttacks: 28,
        possessionPct: 43,
      },
    },
    lineups: {
      home: {
        name: "Home",
        players: [
          { name: "G. Keeper", number: "1", starter: true, line: "GK" },
          { name: "R. Back", number: "2", starter: true, line: "DEF" },
          { name: "C. Half", number: "4", starter: true, line: "DEF" },
          { name: "L. Back", number: "3", starter: true, line: "DEF" },
          { name: "D. Mid", number: "6", starter: true, line: "MID" },
          { name: "P. Maker", number: "8", starter: true, line: "MID" },
          { name: "A. Mid", number: "17", starter: true, line: "MID" },
          { name: "S. Triker", number: "9", starter: true, line: "FWD" },
          { name: "W. Inger", number: "11", starter: true, line: "FWD" },
          { name: "B. Ench", number: "14", starter: false, line: "MID" },
          { name: "R. Eserve", number: "22", starter: false, line: "GK" },
        ],
      },
      away: {
        name: "Away",
        players: [
          { name: "A. Keeper", number: "1", starter: true, line: "GK" },
          { name: "F. Back", number: "3", starter: true, line: "DEF" },
          { name: "S. Top", number: "5", starter: true, line: "DEF" },
          { name: "M. Field", number: "6", starter: true, line: "MID" },
          { name: "P. Lay", number: "10", starter: true, line: "MID" },
          { name: "F. Inisher", number: "7", starter: true, line: "FWD" },
          { name: "T. Arget", number: "9", starter: true, line: "FWD" },
        ],
      },
    },
    weather: ["Clear", "Night"],
    pitch: ["Dry", "Good"],
    homeJersey: "white",
    awayJersey: "red",
    momentum: [
      { minute: 0, home: 4, away: 9 },
      { minute: 5, home: 6, away: 14 },
      { minute: 10, home: 18, away: 5 },
      { minute: 15, home: 22, away: 8 },
      { minute: 20, home: 7, away: 12 },
      { minute: 25, home: 10, away: 16 },
      { minute: 30, home: 24, away: 6 },
      { minute: 35, home: 15, away: 9 },
      { minute: 40, home: 8, away: 11 },
      { minute: 45, home: 5, away: 4 },
      { minute: 50, home: 20, away: 7 },
      { minute: 55, home: 26, away: 10 },
      { minute: 60, home: 12, away: 18 },
      { minute: 65, home: 9, away: 22 },
      { minute: 70, home: 14, away: 13 },
      { minute: 75, home: 19, away: 8 },
      { minute: 80, home: 11, away: 21 },
      { minute: 85, home: 6, away: 15 },
    ],
    events: [
      { minute: 12, type: "goal", team: "home", player: "S. Triker" },
      { minute: 23, type: "yellow", team: "away", player: "L. Back" },
      { minute: 31, type: "corner", team: "home", player: null },
      { minute: 58, type: "substitution", team: "home", player: "P. Maker" },
      { minute: 67, type: "goal", team: "home", player: "P. Maker" },
      { minute: 74, type: "goal", team: "away", player: "W. Inger" },
    ],
  } satisfies Partial<WorldCupLiveScore>;
  // Live samples are SIMULATED from the wall-clock so the UI evolves over time.
  // Each starts at a different offset so the 3 live matches sit in different
  // phases; all advance + loop. Score/cards/corners come from SIM_EVENTS as the
  // clock passes them; stats scale with the elapsed minute; momentum extends.
  const simulateLive = (
    offset: number,
  ): Omit<WorldCupLiveScore, "startTimeMs"> => {
    const { gate, minute, status, phase } = simClock(offset, nowMs);
    const ev = SIM_EVENTS.filter((e) => (e.minute ?? 0) <= gate);
    const tally = (
      list: WorldCupMatchEvent[],
      team: "home" | "away",
      type: WorldCupMatchEvent["type"],
    ) => list.filter((e) => e.team === team && e.type === type).length;
    const period = (list: WorldCupMatchEvent[]): PeriodStats => ({
      homeGoals: tally(list, "home", "goal"),
      awayGoals: tally(list, "away", "goal"),
      homeYellow: tally(list, "home", "yellow"),
      awayYellow: tally(list, "away", "yellow"),
      homeRed: tally(list, "home", "red"),
      awayRed: tally(list, "away", "red"),
      homeCorners: tally(list, "home", "corner"),
      awayCorners: tally(list, "away", "corner"),
    });
    const ev1 = ev.filter((e) => (e.minute ?? 0) <= 45);
    const ev2 = ev.filter((e) => (e.minute ?? 0) > 45);
    const frac = gate / 90;
    const sc = (per90: number) => Math.round(per90 * frac);
    const homePoss = 53 + Math.round(4 * Math.sin(gate / 9 + offset));
    const buckets = Math.max(1, Math.floor(gate / 5) + 1);
    const momentum: MomentumPoint[] = [];
    for (let b = 0; b < buckets; b++) {
      momentum.push({
        minute: b * 5,
        home: Math.round(5 + Math.abs(Math.sin(b * 1.3 + offset)) * 22),
        away: Math.round(5 + Math.abs(Math.cos(b * 1.1 + offset * 0.7)) * 20),
      });
    }
    return {
      homeName: null, // set per-cluster at assignment
      awayName: null,
      homeGoals: tally(ev, "home", "goal"),
      awayGoals: tally(ev, "away", "goal"),
      minute,
      statusSoccerId: status,
      gameState: "InProgress",
      isLive: true,
      phase,
      homeCorners: tally(ev, "home", "corner"),
      awayCorners: tally(ev, "away", "corner"),
      homeYellow: tally(ev, "home", "yellow"),
      awayYellow: tally(ev, "away", "yellow"),
      homeRed: tally(ev, "home", "red"),
      awayRed: tally(ev, "away", "red"),
      periods: { h1: period(ev1), h2: period(ev2) },
      stats: {
        home: {
          shots: sc(15),
          shotsOnTarget: sc(6),
          attacks: sc(118),
          dangerousAttacks: sc(55),
          possessionPct: homePoss,
        },
        away: {
          shots: sc(9),
          shotsOnTarget: sc(3),
          attacks: sc(95),
          dangerousAttacks: sc(38),
          possessionPct: 100 - homePoss,
        },
      },
      lineups: base.lineups,
      weather: base.weather,
      pitch: base.pitch,
      homeJersey: base.homeJersey,
      awayJersey: base.awayJersey,
      momentum,
      events: ev,
    };
  };
  const samples: Array<Omit<WorldCupLiveScore, "startTimeMs">> = [
    simulateLive(40),
    simulateLive(8),
    simulateLive(47),
  ];
  // Finished (full-time) mocks for past fixtures — varied scorelines.
  const finals: Array<[number, number]> = [
    [2, 1],
    [0, 0],
    [3, 2],
    [1, 0],
    [2, 2],
  ];
  const finishedSample = (
    i: number,
  ): Omit<WorldCupLiveScore, "startTimeMs"> => {
    const [h, a] = finals[i % finals.length];
    return {
      ...base,
      homeName: null, // set per-cluster at assignment
      awayName: null,
      homeGoals: h,
      awayGoals: a,
      minute: null,
      statusSoccerId: 5, // Full-time
      gameState: "Ended",
      isLive: false,
      phase: "Full-time",
    };
  };

  // Append to the list at a minute key (matches share a minute → simultaneous).
  const out = new Map<string, WorldCupLiveScore[]>();
  const push = (key: string, score: WorldCupLiveScore) => {
    const list = out.get(key) ?? [];
    list.push(score);
    out.set(key, list);
  };
  const now = Date.now();
  type Up = {
    key: string;
    ms: number | null;
    home: string | null;
    away: string | null;
  };
  const upcoming: Up[] = [];
  let pastIdx = 0;
  for (const c of clusters) {
    const key = kickoffMinuteKey(c.startTimeISO);
    if (!key) continue;
    const home = c.wcHome?.name ?? null;
    const away = c.wcAway?.name ?? null;
    const ms = c.startTimeISO ? Date.parse(c.startTimeISO) : Number.NaN;
    if (Number.isFinite(ms) && ms < now) {
      push(key, {
        startTimeMs: ms,
        ...finishedSample(pastIdx++),
        homeName: home,
        awayName: away,
      }); // real past
    } else {
      upcoming.push({ key, ms: Number.isFinite(ms) ? ms : null, home, away });
    }
  }
  // DEV preview: first N upcoming → in-play; the next M → finished (so the Past
  // tab isn't empty before the tournament). Drop this once real data flows.
  const PREVIEW_PAST = 4;
  upcoming.slice(0, samples.length).forEach((u, i) => {
    push(u.key, {
      startTimeMs: u.ms,
      ...samples[i],
      homeName: u.home,
      awayName: u.away,
    });
  });
  upcoming.slice(samples.length, samples.length + PREVIEW_PAST).forEach((u) => {
    push(u.key, {
      startTimeMs: u.ms,
      ...finishedSample(pastIdx++),
      homeName: u.home,
      awayName: u.away,
    });
  });
  return out;
}

function deriveIsLive(s: ScorePayload): boolean {
  const id = s.statusSoccerId;
  if (id == null) return s.minute != null;
  return LIVE_PHASES.has(id);
}

/**
 * DEV-ONLY ticking clock for the live mock: returns `Date.now()` and re-renders
 * every `periodMs` so `buildMockScores(clusters, now)` re-evaluates and the UI
 * evolves. Pass `periodMs = 0` to disable the interval (static snapshot).
 */
export function useMockClock(periodMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!periodMs) return;
    const id = setInterval(() => setNow(Date.now()), periodMs);
    return () => clearInterval(id);
  }, [periodMs]);
  return now;
}

function toLiveScore(s: ScorePayload): WorldCupLiveScore {
  return {
    startTimeMs: s.startTimeMs,
    homeName: s.homeName ?? null,
    awayName: s.awayName ?? null,
    homeGoals: s.homeGoals,
    awayGoals: s.awayGoals,
    minute: s.minute,
    statusSoccerId: s.statusSoccerId,
    gameState: s.gameState,
    isLive: deriveIsLive(s),
    phase: phaseLabel(s.statusSoccerId, s.minute),
    homeCorners: s.homeCorners ?? null,
    awayCorners: s.awayCorners ?? null,
    homeYellow: s.homeYellow ?? null,
    awayYellow: s.awayYellow ?? null,
    homeRed: s.homeRed ?? null,
    awayRed: s.awayRed ?? null,
    periods: s.periods ?? null,
    stats: s.stats ?? null,
    lineups: s.lineups ?? null,
    weather: s.weather ?? null,
    pitch: s.pitch ?? null,
    homeJersey: s.homeJersey ?? null,
    awayJersey: s.awayJersey ?? null,
    momentum: s.momentum ?? null,
    events: s.events ?? [],
  };
}

/**
 * Subscribe to the backend World Cup scores SSE (`/world-cup/scores`) and return
 * a map of `kickoffMinuteKey -> live score`. The view joins these to its
 * Polymarket fixtures by kickoff minute (TxOdds has no team names, only ids).
 *
 * Hits the backend directly (like the crypto live-odds SSE) because the dev
 * `/api` proxy buffers SSE responses.
 */
export function useWorldCupScores(): Map<string, WorldCupLiveScore[]> {
  const [scores, setScores] = useState<Map<string, WorldCupLiveScore[]>>(
    () => new Map(),
  );

  useEffect(() => {
    // Real feed is OPT-IN. The public worldcup26.ir /get/games endpoint is
    // currently unreliable, so by default SolFA uses the simulated live scores
    // (WC_MOCK_SCORES in WorldCupView). Enable the real poll of the local
    // `/api/world-cup/scores` route by setting NEXT_PUBLIC_WC_SCORES_ENABLED=true
    // (ideally with WORLDCUP_API_BASE pointed at a self-hosted copy).
    if (process.env.NEXT_PUBLIC_WC_SCORES_ENABLED !== "true") return;

    let disposed = false;
    let timer: number | null = null;

    const poll = async () => {
      try {
        const resp = await fetch("/api/world-cup/scores", {
          signal: AbortSignal.timeout(10_000),
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { scores?: ScorePayload[] };
        if (disposed) return;
        const next = new Map<string, WorldCupLiveScore[]>();
        for (const payload of data.scores ?? []) {
          const score = toLiveScore(payload);
          if (!score.homeName || !score.awayName) continue;
          // One match per team-pair key (unique, order-independent).
          next.set(`pair:${teamPairKey(score.homeName, score.awayName)}`, [
            score,
          ]);
        }
        setScores(next);
      } catch {
        // best-effort; rows fall back to the Kalshi snapshot price/state.
      }
    };

    void poll();
    timer = window.setInterval(() => void poll(), 20_000);

    return () => {
      disposed = true;
      if (timer != null) window.clearInterval(timer);
    };
  }, []);

  return scores;
}
