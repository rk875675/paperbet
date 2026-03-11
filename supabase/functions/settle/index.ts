// Settlement endpoint — called by cron, NOT by the mobile app.
// Auth: x-admin-secret header (not JWT).

import { corsResponse } from "../_shared/cors.ts";
import { ErrorCode } from "../_shared/errors.ts";
import {
  generateRequestId,
  okResponse,
  errorResponse,
} from "../_shared/response.ts";
import { adminClient } from "../_shared/supabase.ts";
import { SPORT_KEYS, ODDS_API_BASE } from "../_shared/odds-config.ts";

// ---- Odds API score shapes -----------------------------------------------

type ScoreEntry = { name: string; score: string };
type ScoreEvent = {
  id: string;
  sport_key: string;
  home_team: string;
  away_team: string;
  completed: boolean;
  scores: ScoreEntry[] | null;
};

// ---- Settlement math ------------------------------------------------------

type BetRow = {
  id: string;
  user_id: string;
  market_key: string;
  selection: string;
  point: number | null;
  odds: number;
  stake: number;
};

type SettleResult = {
  status: "won" | "lost" | "push";
  profit: number;
  payout: number;
};

function computeSettlement(
  bet: BetRow,
  homeTeam: string,
  awayTeam: string,
  homeScore: number,
  awayScore: number,
): SettleResult {
  let status: "won" | "lost" | "push";

  if (bet.market_key === "h2h") {
    const selScore =
      bet.selection === homeTeam ? homeScore : awayScore;
    const oppScore =
      bet.selection === homeTeam ? awayScore : homeScore;

    if (selScore > oppScore) status = "won";
    else if (selScore < oppScore) status = "lost";
    else status = "push";
  } else if (bet.market_key === "spreads") {
    const selScore =
      bet.selection === homeTeam ? homeScore : awayScore;
    const oppScore =
      bet.selection === homeTeam ? awayScore : homeScore;
    const adjusted = selScore + (bet.point ?? 0);

    if (adjusted > oppScore) status = "won";
    else if (adjusted < oppScore) status = "lost";
    else status = "push";
  } else {
    // totals
    const total = homeScore + awayScore;
    const line = bet.point ?? 0;
    const isOver = bet.selection.toLowerCase() === "over";

    if (isOver) {
      if (total > line) status = "won";
      else if (total < line) status = "lost";
      else status = "push";
    } else {
      if (total < line) status = "won";
      else if (total > line) status = "lost";
      else status = "push";
    }
  }

  let profit = 0;
  let payout = 0;

  if (status === "won") {
    profit =
      bet.odds > 0
        ? Math.round((bet.stake * bet.odds) / 100)
        : Math.round((bet.stake * 100) / Math.abs(bet.odds));
    payout = bet.stake + profit;
  } else if (status === "push") {
    payout = bet.stake;
  }

  return { status, profit, payout };
}

// ---- Handler (custom — not using createHandler since auth is admin-secret)

Deno.serve(async (req: Request) => {
  const requestId = generateRequestId();

  if (req.method === "OPTIONS") return corsResponse();
  if (req.method !== "POST") {
    return errorResponse(requestId, 405, ErrorCode.INVALID_INPUT, "Expected POST");
  }

  const adminSecret = Deno.env.get("ADMIN_SECRET");
  const provided = req.headers.get("x-admin-secret");
  if (!adminSecret || provided !== adminSecret) {
    return errorResponse(requestId, 401, ErrorCode.UNAUTHORIZED, "Invalid admin secret");
  }

  const admin = adminClient();
  const apiKey = Deno.env.get("ODDS_API_KEY");
  if (!apiKey) {
    return errorResponse(requestId, 500, ErrorCode.INTERNAL, "ODDS_API_KEY not set");
  }

  let totalSettled = 0;
  let totalSkipped = 0;
  const errors: string[] = [];

  try {
    // 1. Fetch scores for each sport (last 3 days)
    for (const sportKey of SPORT_KEYS) {
      const url = new URL(`${ODDS_API_BASE}/sports/${sportKey}/scores`);
      url.searchParams.set("apiKey", apiKey);
      url.searchParams.set("daysFrom", "3");
      url.searchParams.set("dateFormat", "iso");

      const res = await fetch(url.toString());

      // Quota exceeded — skip this sport, try again next cron cycle
      if (res.status === 429 || res.status === 402) {
        errors.push(`Quota exceeded for ${sportKey} scores — skipping`);
        continue;
      }

      if (!res.ok) {
        errors.push(`Scores fetch failed for ${sportKey}: ${res.status}`);
        continue;
      }

      const scoreEvents: ScoreEvent[] = await res.json();
      const completed = scoreEvents.filter(
        (e) => e.completed && e.scores && e.scores.length >= 2,
      );

      if (completed.length === 0) continue;

      // 2. Upsert completed events
      const eventRows = completed.map((e) => ({
        id: e.id,
        sport_key: e.sport_key,
        home_team: e.home_team,
        away_team: e.away_team,
        completed: true,
        scores: e.scores,
        last_score_update: new Date().toISOString(),
      }));

      await admin
        .from("events")
        .upsert(eventRows, { onConflict: "id", ignoreDuplicates: false });

      // 3. Find open bets for these completed events
      const completedIds = completed.map((e) => e.id);

      const { data: openBets } = await admin
        .from("bets")
        .select("id, user_id, event_id, market_key, selection, point, odds, stake")
        .in("event_id", completedIds)
        .eq("status", "open");

      if (!openBets || openBets.length === 0) continue;

      // Build a lookup of event scores
      const scoreMap = new Map<
        string,
        { home: string; away: string; homeScore: number; awayScore: number }
      >();
      for (const e of completed) {
        const homeEntry = e.scores!.find((s) => s.name === e.home_team);
        const awayEntry = e.scores!.find((s) => s.name === e.away_team);
        if (homeEntry && awayEntry) {
          scoreMap.set(e.id, {
            home: e.home_team,
            away: e.away_team,
            homeScore: parseFloat(homeEntry.score),
            awayScore: parseFloat(awayEntry.score),
          });
        }
      }

      // 4. Settle each bet
      for (const bet of openBets) {
        const scores = scoreMap.get(bet.event_id);
        if (!scores) {
          totalSkipped++;
          continue;
        }

        try {
          const result = computeSettlement(
            bet as BetRow,
            scores.home,
            scores.away,
            scores.homeScore,
            scores.awayScore,
          );

          const { error } = await admin.rpc("settle_bet", {
            p_bet_id: bet.id,
            p_status: result.status,
            p_profit: result.profit,
            p_payout: result.payout,
          });

          if (error) {
            errors.push(`settle_bet RPC error for ${bet.id}: ${error.message}`);
          } else {
            totalSettled++;
          }
        } catch (e) {
          errors.push(`Settle error for bet ${bet.id}: ${String(e)}`);
        }
      }
    }
  } catch (e) {
    console.error(`[${requestId}] Settlement crash:`, e);
    return errorResponse(requestId, 500, ErrorCode.INTERNAL, "Settlement failed");
  }

  console.log(
    `[${requestId}] Settlement complete: ${totalSettled} settled, ${totalSkipped} skipped, ${errors.length} errors`,
  );

  return okResponse(requestId, {
    settled: totalSettled,
    skipped: totalSkipped,
    errors: errors.length > 0 ? errors : undefined,
  });
});
