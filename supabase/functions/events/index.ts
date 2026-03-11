import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";
import {
  ODDS_API_BASE,
  SPORT_KEYS,
  EVENTS_TTL_MS,
} from "../_shared/odds-config.ts";

const Schema = z
  .object({
    sportKey: z.enum(SPORT_KEYS),
  })
  .strict();

type Input = z.infer<typeof Schema>;

type OddsApiEvent = {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  completed?: boolean;
};

Deno.serve(
  createHandler<Input>({
    method: "GET",
    rateCategory: "read",
    schema: Schema,
    handler: async ({ body, admin }) => {
      const { sportKey } = body;

      // 1. Try DB cache first — return cached events if fresh enough
      const cutoff = new Date(Date.now() - EVENTS_TTL_MS).toISOString();
      const { data: cached } = await admin
        .from("events")
        .select("id, sport_key, commence_time, home_team, away_team, completed, updated_at")
        .eq("sport_key", sportKey)
        .eq("completed", false)
        .gte("commence_time", new Date().toISOString())
        .gte("updated_at", cutoff)
        .order("commence_time");

      if (cached && cached.length > 0) {
        return {
          sportKey,
          fromCache: true,
          events: cached.map((e) => ({
            eventId: e.id,
            sportKey: e.sport_key,
            commenceTime: e.commence_time,
            homeTeam: e.home_team,
            awayTeam: e.away_team,
            completed: e.completed,
          })),
        };
      }

      // 2. Cache miss or stale — fetch from Odds API
      const apiKey = Deno.env.get("ODDS_API_KEY");
      if (!apiKey) throw AppError.internal("Odds API key not configured");

      const url = new URL(`${ODDS_API_BASE}/sports/${sportKey}/events`);
      url.searchParams.set("apiKey", apiKey);
      url.searchParams.set("dateFormat", "iso");

      const res = await fetch(url.toString());

      if (res.status === 401 || res.status === 403) {
        throw AppError.internal("Odds API key invalid");
      }

      // Quota exceeded — try to serve stale cache
      if (res.status === 429 || res.status === 402) {
        const { data: stale } = await admin
          .from("events")
          .select("id, sport_key, commence_time, home_team, away_team, completed")
          .eq("sport_key", sportKey)
          .eq("completed", false)
          .gte("commence_time", new Date().toISOString())
          .order("commence_time");

        if (stale && stale.length > 0) {
          return {
            sportKey,
            fromCache: true,
            stale: true,
            events: stale.map((e) => ({
              eventId: e.id,
              sportKey: e.sport_key,
              commenceTime: e.commence_time,
              homeTeam: e.home_team,
              awayTeam: e.away_team,
              completed: e.completed,
            })),
          };
        }

        throw AppError.quotaExceeded();
      }

      if (!res.ok) {
        const errBody = await res.text();
        console.error(`Odds API events error ${res.status}: ${errBody}`);
        throw AppError.internal("Failed to fetch events");
      }

      const rawEvents: OddsApiEvent[] = await res.json();
      const upcoming = rawEvents.filter((e) => !e.completed);

      // 3. Upsert into DB cache
      if (upcoming.length > 0) {
        const rows = upcoming.map((e) => ({
          id: e.id,
          sport_key: e.sport_key,
          commence_time: e.commence_time,
          home_team: e.home_team,
          away_team: e.away_team,
          completed: false,
        }));

        const { error } = await admin
          .from("events")
          .upsert(rows, { onConflict: "id", ignoreDuplicates: false });

        if (error) console.error("Events upsert error:", error.message);
      }

      return {
        sportKey,
        fromCache: false,
        events: upcoming.map((e) => ({
          eventId: e.id,
          sportKey: e.sport_key,
          commenceTime: e.commence_time,
          homeTeam: e.home_team,
          awayTeam: e.away_team,
          completed: false,
        })),
      };
    },
  }),
);
