import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";

const Schema = z
  .object({
    eventId: z.string().min(1).max(100),
    marketKey: z.enum(["h2h", "spreads", "totals"]),
    selection: z.string().min(1).max(100),
    point: z.number().optional(),
    stake: z.number().int().positive().max(1_000_000),
    portfolioId: z.string().uuid(),
    displayMode: z.enum(["consensus", "best"]).default("consensus"),
  })
  .strict()
  .refine(
    (d) => d.marketKey === "h2h" || d.point !== undefined,
    { message: "point is required for spreads and totals", path: ["point"] },
  );

type Input = z.infer<typeof Schema>;

Deno.serve(
  createHandler<Input>({
    method: "POST",
    rateCategory: "write",
    schema: Schema,
    handler: async ({ body, user, admin }) => {
      const {
        eventId,
        marketKey,
        selection,
        point,
        stake,
        portfolioId,
        displayMode,
      } = body;

      // 1. Load event — must exist and be pregame
      const { data: event } = await admin
        .from("events")
        .select("id, commence_time, sport_key")
        .eq("id", eventId)
        .single();

      if (!event) {
        throw AppError.notFound(
          "Event not found. Call GET /events first to load it.",
        );
      }

      if (new Date() >= new Date(event.commence_time)) {
        throw AppError.conflict("Event has already started (pregame only).");
      }

      // 2. Find latest odds snapshot for this event+market+displayMode
      const { data: snapshots } = await admin
        .from("odds_snapshots")
        .select("id")
        .eq("event_id", eventId)
        .eq("market_key", marketKey)
        .eq("display_mode", displayMode)
        .order("captured_at", { ascending: false })
        .limit(1);

      const snapshotId = snapshots?.[0]?.id ?? null;

      // 3. Get locked odds from snapshot outcomes
      let lockedOdds: number | null = null;
      let lockedPoint: number | null = point ?? null;

      if (snapshotId) {
        const { data: outcomes } = await admin
          .from("odds_snapshot_outcomes")
          .select("outcome_name, price, point")
          .eq("snapshot_id", snapshotId);

        const match = outcomes?.find(
          (o) => o.outcome_name.toLowerCase() === selection.toLowerCase(),
        );

        if (match) {
          lockedOdds = match.price;
          if (match.point !== null && marketKey !== "h2h") {
            lockedPoint = match.point;
          }
        }
      }

      if (lockedOdds === null) {
        throw AppError.conflict(
          "No odds snapshot found. Call GET /eventOdds first.",
        );
      }

      // 4. Call atomic RPC
      const { data, error } = await admin.rpc("place_bet", {
        p_user_id: user.id,
        p_event_id: eventId,
        p_market_key: marketKey,
        p_selection: selection,
        p_point: lockedPoint,
        p_odds: lockedOdds,
        p_stake: stake,
        p_portfolio_id: portfolioId,
        p_snapshot_id: snapshotId,
      });

      if (error) {
        const msg = error.message;
        if (msg.includes("PORTFOLIO_NOT_FOUND"))
          throw AppError.notFound("Portfolio not found or archived.");
        if (msg.includes("WALLET_NOT_FOUND"))
          throw AppError.notFound("Wallet not found. Call /bootstrap first.");
        if (msg.includes("INSUFFICIENT_BALANCE"))
          throw AppError.conflict("Insufficient balance for this stake.");
        throw AppError.internal(msg);
      }

      return {
        bet: {
          id: data.betId,
          eventId,
          marketKey,
          selection,
          point: lockedPoint,
          odds: data.odds,
          stake: data.stake,
          mode: data.mode,
          status: "open",
        },
        wallet: { balance: data.balance },
      };
    },
  }),
);
