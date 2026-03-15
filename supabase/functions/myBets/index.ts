import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";

const Schema = z
  .object({
    status: z
      .enum(["open", "won", "lost", "push", "settled"])
      .optional(),
    portfolioId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

type Input = z.infer<typeof Schema>;

Deno.serve(
  createHandler<Input>({
    method: "GET",
    rateCategory: "read",
    schema: Schema,
    handler: async ({ body, user, admin }) => {
      let query = admin
        .from("bets")
        .select(
          "id, event_id, market_key, selection, point, odds, stake, mode, status, placed_at, settled_at, profit, payout, portfolio_id",
        )
        .eq("user_id", user.id)
        .order("placed_at", { ascending: false })
        .range(body.offset, body.offset + body.limit - 1);

      if (body.status === "settled") {
        query = query.in("status", ["won", "lost", "push", "cancelled"]);
      } else if (body.status) {
        query = query.eq("status", body.status);
      }

      if (body.portfolioId) {
        query = query.eq("portfolio_id", body.portfolioId);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      // Enrich with event info
      const eventIds = [...new Set((data ?? []).map((b) => b.event_id))];
      const { data: events } = await admin
        .from("events")
        .select("id, sport_key, home_team, away_team, commence_time")
        .in("id", eventIds.length > 0 ? eventIds : ["__none__"]);

      const eventMap = new Map(
        (events ?? []).map((e) => [e.id, e]),
      );

      const bets = (data ?? []).map((b) => {
        const evt = eventMap.get(b.event_id);
        return {
          ...b,
          event: evt
            ? {
                sportKey: evt.sport_key,
                homeTeam: evt.home_team,
                awayTeam: evt.away_team,
                commenceTime: evt.commence_time,
              }
            : null,
        };
      });

      return { bets, total: bets.length };
    },
  }),
);
