// Shared "Control Room" — derives the broadcast action state (the reference's
// demo `event`/`mode`/`side`) from the real live feed, so the banner scorebug and
// the angled StadiumPitch stay in sync from a single source of truth.
//
// Reference states: flow | attack | aggressive | possession | goal | foul.
// `block` is intentionally unsupported — TxOdds has no defensive-block / positional
// data, so we never fake it.

import { isFinishedScore, type WorldCupLiveScore } from "./useWorldCupScores";

export type MatchEvent =
  | "flow"
  | "attack"
  | "aggressive"
  | "possession"
  | "goal"
  | "foul";

export type MatchAction = {
  /** idle = pre-match ambient (countdown); live = in play; ended = full-time. */
  mode: "idle" | "live" | "ended";
  event: MatchEvent;
  /** Which team is the momentum leader (live) / the winner (ended). */
  side: "home" | "away";
  /** Home possession share, 0..100 (null source falls back to 50). */
  possessionPct: number;
  /** 0 calm → 1 attack → 2 dangerous → 3 goal. Drives glow / pulse intensity. */
  intensity: 0 | 1 | 2 | 3;
  /** Convenience: a recent goal just fired the one-shot burst. */
  isGoal: boolean;
  /** Human label for chips / status ("ATTACK", "IN CONTROL", "Full-time", …). */
  label: string;
  /** Full-time result (mode === 'ended' only; null otherwise). */
  winner: "home" | "away" | "draw" | null;
};

/** Recency window (match minutes) for treating an event as "just happened". */
const RECENT_MINUTES = 3;

/** Steady momentum scene (no goal/foul one-shot override). */
export type MomentumScene = {
  event: "flow" | "attack" | "aggressive" | "possession";
  side: "home" | "away";
  intensity: 0 | 1 | 2;
};

/** Map momentum pressure weights → a steady scene. Shared by the banner action
 *  and the StadiumPitch steady render so both stay in sync. */
function sceneFromMomentum(hW: number, aW: number): MomentumScene {
  const side: "home" | "away" = hW >= aW ? "home" : "away";
  const totalW = hW + aW;
  if (totalW <= 0) return { event: "flow", side, intensity: 0 };
  const margin = Math.abs(hW - aW);
  if (margin >= 3) return { event: "aggressive", side, intensity: 2 };
  if (margin >= 1) return { event: "attack", side, intensity: 1 };
  return { event: "possession", side, intensity: 0 };
}

/** Latest momentum pressure weights from a score (0/0 when absent). */
function latestWeights(score: WorldCupLiveScore | null): {
  hW: number;
  aW: number;
} {
  const momentum = score?.momentum ?? null;
  const last =
    momentum && momentum.length > 0 ? momentum[momentum.length - 1] : null;
  return { hW: last?.home ?? 0, aW: last?.away ?? 0 };
}

/** Recent dangerous-attack pressure (decayed per-frame deltas), supplied by the
 *  StadiumPitch so the scene reacts to live play, not just the 5-min momentum. */
export type LivePressure = { home: number; away: number };

/** Steady scene for the StadiumPitch. Prefers PER-FRAME live signals (possession
 *  + dangerous-attack pressure, which the feed updates every few seconds) so the
 *  pitch moves in near-real-time; falls back to the 5-min momentum bucket when no
 *  stats exist (pre-match / nameless feed). Discrete events (goal/card/…) are the
 *  pitch's one-shot queue, so this never returns a goal/foul state. */
export function momentumScene(
  score: WorldCupLiveScore | null,
  pressure?: LivePressure | null,
): MomentumScene {
  const stats = score?.stats ?? null;
  // No live stats yet → fall back to the momentum bucket.
  if (!stats) {
    const { hW, aW } = latestWeights(score);
    return sceneFromMomentum(hW, aW);
  }

  const poss = stats.home?.possessionPct ?? 50;
  const ph = pressure?.home ?? 0;
  const pa = pressure?.away ?? 0;
  const peak = Math.max(ph, pa);

  // Side: who's pressing NOW (dangerous-attack rate) wins; else possession lean.
  const side: "home" | "away" =
    ph !== pa ? (ph > pa ? "home" : "away") : poss >= 50 ? "home" : "away";

  // Intensity: live pressure ramps attack→aggressive; quiet spells lean by
  // possession so there's always some drift toward the team on the ball.
  const lean = Math.abs(poss - 50);
  if (peak >= 4) return { event: "aggressive", side, intensity: 2 };
  if (peak >= 1.5 || lean >= 12) return { event: "attack", side, intensity: 1 };
  if (lean >= 5) return { event: "possession", side, intensity: 0 };
  return { event: "flow", side, intensity: 0 };
}

export function deriveMatchAction(
  score: WorldCupLiveScore | null,
  notStarted: boolean,
): MatchAction {
  const momentum = score?.momentum ?? null;
  const events = score?.events ?? [];
  const minute = score?.minute ?? null;
  const isLive = score?.isLive ?? false;

  const last =
    momentum && momentum.length > 0 ? momentum[momentum.length - 1] : null;
  const hW = last?.home ?? 0;
  const aW = last?.away ?? 0;
  const totalW = hW + aW;

  const preMatch = notStarted && totalW === 0 && events.length === 0;

  const possessionPct =
    score?.stats?.home?.possessionPct != null
      ? score.stats.home.possessionPct
      : 50;

  // Most recent goal / card, used for one-shot bursts within the recency window.
  const recent = (type: "goal" | "card") =>
    [...events]
      .reverse()
      .find((e) =>
        type === "goal"
          ? e.type === "goal"
          : e.type === "yellow" || e.type === "red",
      );
  const lastGoal = recent("goal");
  const lastCard = recent("card");
  const isRecent = (m: number | null | undefined) =>
    m != null && minute != null && minute - m <= RECENT_MINUTES;

  const goalRecent = !!lastGoal && isRecent(lastGoal.minute);
  const cardRecent = !!lastCard && isRecent(lastCard.minute);

  let side: "home" | "away" = hW >= aW ? "home" : "away";
  let event: MatchEvent;
  let label: string;

  if (preMatch) {
    return {
      mode: "idle",
      event: "flow",
      side,
      possessionPct,
      intensity: 0,
      isGoal: false,
      label: "Kick-off soon",
      winner: null,
    };
  }

  // Full-time — distinct result state (FT/AET/Pens). Winner from the final score.
  if (isFinishedScore(score)) {
    const hg = score?.homeGoals ?? 0;
    const ag = score?.awayGoals ?? 0;
    const winner: "home" | "away" | "draw" =
      hg > ag ? "home" : ag > hg ? "away" : "draw";
    return {
      mode: "ended",
      event: "flow",
      side: winner === "away" ? "away" : "home",
      possessionPct,
      intensity: 0,
      isGoal: false,
      label: score?.phase ?? "Full-time",
      winner,
    };
  }

  if (goalRecent && lastGoal) {
    side = lastGoal.team;
    event = "goal";
    label = "GOAL!";
  } else if (cardRecent && lastCard) {
    side = lastCard.team;
    event = "foul";
    label = lastCard.type === "red" ? "RED CARD" : "FOUL";
  } else if (!isLive) {
    // Finished match — momentum is frozen; treat as calm flow.
    event = "flow";
    label = score?.phase ?? "Full-time";
  } else if (totalW > 0) {
    const margin = Math.abs(hW - aW);
    if (margin >= 3) {
      event = "aggressive";
      label = "PUSHING HARD";
    } else if (margin >= 1) {
      event = "attack";
      label = "ATTACK";
    } else {
      event = "possession";
      label = "IN CONTROL";
    }
  } else {
    event = "flow";
    label = "BALL IN PLAY";
  }

  const intensity: 0 | 1 | 2 | 3 =
    event === "goal"
      ? 3
      : event === "aggressive"
        ? 2
        : event === "attack"
          ? 1
          : 0;

  return {
    mode: "live",
    event,
    side,
    possessionPct,
    intensity,
    isGoal: event === "goal",
    label,
    winner: null,
  };
}
