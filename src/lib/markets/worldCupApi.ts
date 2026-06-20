/**
 * Client for the open World Cup 2026 data API (github.com/rezarahiminia/worldcup2026,
 * hosted at worldcup26.ir — no auth). Source for the group POINTS TABLE and LIVE
 * MATCH SCORES (replacing the TxOdds feed SolFA never had a backend for).
 *
 * Configurable via WORLDCUP_API_BASE so the repo can be self-hosted and repointed
 * with zero code change. Every fetch degrades gracefully ({} / []) so a slow or
 * down upstream never breaks the fixtures route.
 */
import type { ScorePayload } from "@/components/markets/WorldCupView/useWorldCupScores";
import type {
  WorldCupFixtureCluster,
  WorldCupStanding,
  WorldCupStandings,
  WorldCupTeam,
} from "./worldCup";

const BASE = (process.env.WORLDCUP_API_BASE || "https://worldcup26.ir").replace(
  /\/+$/,
  "",
);
const TIMEOUT_MS = 10_000;

function str(v: unknown): string {
  return String(v ?? "").trim();
}
function toInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}
function toIntOrNull(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

async function getJson(
  path: string,
  attempts = 2,
  timeoutMs = TIMEOUT_MS,
): Promise<Record<string, unknown> | null> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${BASE}${path}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const json = await res.json();
        return json && typeof json === "object"
          ? (json as Record<string, unknown>)
          : null;
      }
      if (res.status !== 429 && res.status < 500) return null;
    } catch {
      // network/timeout → retry
    }
  }
  return null;
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (r): r is Record<string, unknown> =>
          !!r && typeof r === "object" && !Array.isArray(r),
      )
    : [];
}

type ApiTeam = { id?: string; name_en?: string; flag?: string; fifa_code?: string };

// Cross-source team-name folding (Kalshi names vs worldcup26.ir `name_en`).
const TEAM_NAME_ALIASES: Record<string, string> = {
  southkorea: "korea",
  korearepublic: "korea",
  czechia: "czech",
  czechrepublic: "czech",
  turkiye: "turkey",
  cotedivoire: "ivorycoast",
  caboverde: "capeverde",
  drcongo: "congodr",
  democraticrepublicofthecongo: "congodr",
  unitedstates: "usa",
  iriran: "iran",
  bosniaandherzegovina: "bosnia",
  bosniaherzegovina: "bosnia",
};

/** lowercase, strip accents + non-a-z (so "Côte d'Ivoire" → "cotedivoire"). */
function teamKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
}
function canonTeam(name: string): string {
  const k = teamKey(name);
  return TEAM_NAME_ALIASES[k] ?? k;
}

export type WcTeamInfo = { flag: string | null; code: string | null };

async function fetchTeamsById(): Promise<Map<string, ApiTeam>> {
  const doc = await getJson("/get/teams");
  const rows = asArray(doc?.teams ?? doc);
  const map = new Map<string, ApiTeam>();
  for (const t of rows) {
    const id = str(t.id);
    if (id) map.set(id, t as ApiTeam);
  }
  return map;
}

/**
 * Group standings → `WorldCupStandings` (the shape `PointsTable` renders). The
 * upstream already computes mp/w/d/l/pts; we just map team_id→name/flag/code and
 * sort each group by pts, then goal difference, then goals-for.
 */
export async function fetchWorldCupStandings(): Promise<WorldCupStandings> {
  try {
    const [groupsDoc, teams] = await Promise.all([
      getJson("/get/groups"),
      fetchTeamsById(),
    ]);
    const groups = asArray(groupsDoc?.groups ?? groupsDoc);
    if (groups.length === 0) return {};

    // Sort groups A..L so the table tabs are in order.
    groups.sort((a, b) => str(a.name).localeCompare(str(b.name)));

    const out: WorldCupStandings = {};
    for (const g of groups) {
      const name = str(g.name);
      const teamRows = asArray(g.teams);
      if (!name || teamRows.length === 0) continue;

      // Sort on the raw API rows (which carry gd/gf) before mapping to the
      // narrower WorldCupStanding shape.
      teamRows.sort(
        (a, b) =>
          toInt(b.pts) - toInt(a.pts) ||
          toInt(b.gd) - toInt(a.gd) ||
          toInt(b.gf) - toInt(a.gf),
      );

      out[name] = teamRows.map((t): WorldCupStanding => {
        const team = teams.get(str(t.team_id));
        return {
          name: team?.name_en ? str(team.name_en) : `Team ${str(t.team_id)}`,
          logo: team?.flag ? str(team.flag) : null,
          abbreviation: team?.fifa_code ? str(team.fifa_code) : null,
          pl: toInt(t.mp),
          w: toInt(t.w),
          d: toInt(t.d),
          l: toInt(t.l),
          pts: toInt(t.pts),
        };
      });
    }
    return out;
  } catch {
    return {};
  }
}

/** "06/11/2026 13:00" (MM/DD/YYYY HH:MM) → epoch ms (best-effort, UTC). */
function parseLocalDate(value: unknown): number | null {
  const m = str(value).match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  const ms = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Match feed → `ScorePayload[]` (consumed by `useWorldCupScores`→`toLiveScore`).
 * We can't know the exact in-play phase (the API only exposes
 * live/finished/notstarted), so we map: finished→5 (Full-time), live→2 (in-play),
 * notstarted→1. Score join to fixtures is by team-pair name, so `minute` is null.
 */
// Last successful games payload. The hosted /get/games endpoint is currently
// flaky (~1 in 5 succeeds), so once we get a good response we keep serving it for
// a few minutes — otherwise scores would flicker on/off every poll.
let lastScores: { payloads: ScorePayload[]; ts: number } | null = null;
const SCORES_TTL_MS = 3 * 60_000;

export async function fetchWorldCupScorePayloads(): Promise<ScorePayload[]> {
  try {
    // Short timeout, 2 attempts — enough to catch the intermittent good response
    // without stalling the 20s poll when the host is unreachable.
    const doc = await getJson("/get/games", 2, 6_000);
    const games = asArray(doc?.games ?? doc);
    const out: ScorePayload[] = [];
    for (const g of games) {
      const homeName = str(g.home_team_name_en);
      const awayName = str(g.away_team_name_en);
      if (!homeName || !awayName) continue;

      const elapsed = str(g.time_elapsed).toLowerCase();
      const finished = str(g.finished).toUpperCase() === "TRUE" || elapsed === "finished";
      const live = elapsed === "live";
      const statusSoccerId = finished ? 5 : live ? 2 : 1;

      out.push({
        startTimeMs: parseLocalDate(g.local_date),
        homeName,
        awayName,
        homeGoals: toIntOrNull(g.home_score),
        awayGoals: toIntOrNull(g.away_score),
        minute: null,
        statusSoccerId,
        gameState: finished ? "Ended" : live ? "InProgress" : "NotStarted",
        events: [],
      });
    }

    if (out.length > 0) {
      lastScores = { payloads: out, ts: Date.now() };
      return out;
    }
    // Empty/failed this round — serve the last good payload if still fresh.
    if (lastScores && Date.now() - lastScores.ts < SCORES_TTL_MS) {
      return lastScores.payloads;
    }
    return [];
  } catch {
    if (lastScores && Date.now() - lastScores.ts < SCORES_TTL_MS) {
      return lastScores.payloads;
    }
    return [];
  }
}

// Team → flag/code map, keyed by canonical name. Cached briefly in module memory
// (teams are static for the tournament).
let lastTeamMap: { map: Map<string, WcTeamInfo>; ts: number } | null = null;
const TEAM_MAP_TTL_MS = 10 * 60_000;

export async function fetchWorldCupTeamMap(): Promise<Map<string, WcTeamInfo>> {
  if (lastTeamMap && Date.now() - lastTeamMap.ts < TEAM_MAP_TTL_MS) {
    return lastTeamMap.map;
  }
  const teams = await fetchTeamsById();
  const map = new Map<string, WcTeamInfo>();
  for (const t of teams.values()) {
    const name = str(t.name_en);
    if (!name) continue;
    map.set(canonTeam(name), {
      flag: t.flag ? str(t.flag) : null,
      code: t.fifa_code ? str(t.fifa_code) : null,
    });
  }
  if (map.size > 0) lastTeamMap = { map, ts: Date.now() };
  return map;
}

/**
 * Fill in `wcHome`/`wcAway` flag + abbreviation from the World Cup API (Kalshi
 * provides neither). Matched by canonical team name. No-op if the map is empty.
 */
export function enrichClusterTeams(
  cluster: WorldCupFixtureCluster,
  teamMap: Map<string, WcTeamInfo>,
): WorldCupFixtureCluster {
  if (teamMap.size === 0) return cluster;
  const apply = (team: WorldCupTeam): WorldCupTeam => {
    const info = team?.name ? teamMap.get(canonTeam(team.name)) : null;
    if (!info) return team;
    return {
      ...team,
      logo: team.logo ?? info.flag,
      abbreviation: team.abbreviation ?? info.code,
    };
  };
  return {
    ...cluster,
    wcHome: apply(cluster.wcHome),
    wcAway: apply(cluster.wcAway),
  };
}

