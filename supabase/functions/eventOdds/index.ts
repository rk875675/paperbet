import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";
import {
  ALLOWED_BOOKMAKERS,
  ODDS_API_BASE,
  SNAPSHOT_TTL_MS,
} from "../_shared/odds-config.ts";

// ---- Zod schema ----------------------------------------------------------

const Schema = z
  .object({
    eventId: z.string().min(1).max(100),
    displayMode: z.enum(["consensus", "best"]).optional().default("consensus"),
  })
  .strict();

type Input = z.infer<typeof Schema>;

// ---- Odds API shapes -----------------------------------------------------

type OddsApiOutcome = {
  name: string;
  price: number;
  point?: number;
};

type OddsApiMarket = {
  key: string;
  outcomes: OddsApiOutcome[];
};

type OddsApiBookmaker = {
  key: string;
  markets: OddsApiMarket[];
};

type OddsApiEvent = {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: OddsApiBookmaker[];
};

// ---- American <-> implied probability helpers ----------------------------

function americanToImplied(american: number): number {
  if (american > 0) return 100 / (american + 100);
  return Math.abs(american) / (Math.abs(american) + 100);
}

function impliedToAmerican(implied: number): number {
  // clamp to avoid divide-by-zero
  const p = Math.max(0.0001, Math.min(0.9999, implied));
  if (p >= 0.5) {
    return Math.round(-(p / (1 - p)) * 100);
  }
  return Math.round(((1 - p) / p) * 100);
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

// ---- Line computation ----------------------------------------------------

type DisplayOutcome = { name: string; price: number; point?: number };
type DisplayMarket = {
  marketKey: string;
  outcomes: DisplayOutcome[];
  capturedAt: string;
};

function computeConsensus(
  marketKey: string,
  books: OddsApiBookmaker[],
  capturedAt: string,
): DisplayMarket {
  // Gather all outcome names
  const allMarkets = books.flatMap((b) =>
    b.markets.filter((m) => m.key === marketKey)
  );
  if (allMarkets.length === 0) return { marketKey, outcomes: [], capturedAt };

  const outcomeNames = [
    ...new Set(allMarkets.flatMap((m) => m.outcomes.map((o) => o.name))),
  ];

  const outcomes: DisplayOutcome[] = outcomeNames.map((name) => {
    const rows = allMarkets
      .flatMap((m) => m.outcomes)
      .filter((o) => o.name === name);

    if (marketKey === "h2h") {
      // Convert each book's price to implied prob, take median, convert back
      const implieds = rows.map((o) => americanToImplied(o.price));
      const medianImplied = median(implieds);
      return { name, price: impliedToAmerican(medianImplied) };
    } else {
      // spreads / totals: median point, then median price at that point
      const points = rows.map((o) => o.point ?? 0);
      const medianPoint = median(points);
      // Pick rows closest to median point
      const closest = rows.filter(
        (o) => Math.abs((o.point ?? 0) - medianPoint) < 0.26,
      );
      const prices = closest.length > 0
        ? closest.map((o) => o.price)
        : rows.map((o) => o.price);
      const medianImplied = median(prices.map(americanToImplied));
      return {
        name,
        price: impliedToAmerican(medianImplied),
        point: medianPoint,
      };
    }
  });

  return { marketKey, outcomes, capturedAt };
}

function computeBest(
  marketKey: string,
  books: OddsApiBookmaker[],
  capturedAt: string,
): DisplayMarket {
  const allMarkets = books.flatMap((b) =>
    b.markets.filter((m) => m.key === marketKey)
  );
  if (allMarkets.length === 0) return { marketKey, outcomes: [], capturedAt };

  const outcomeNames = [
    ...new Set(allMarkets.flatMap((m) => m.outcomes.map((o) => o.name))),
  ];

  const outcomes: DisplayOutcome[] = outcomeNames.map((name) => {
    const rows = allMarkets
      .flatMap((m) => m.outcomes)
      .filter((o) => o.name === name);

    // Best price = highest American odds (best payout for the bettor)
    const best = rows.reduce((prev, cur) => {
      const prevPayout = prev.price > 0 ? prev.price : 10000 / Math.abs(prev.price);
      const curPayout = cur.price > 0 ? cur.price : 10000 / Math.abs(cur.price);
      return curPayout > prevPayout ? cur : prev;
    });

    return {
      name,
      price: best.price,
      ...(best.point !== undefined ? { point: best.point } : {}),
    };
  });

  return { marketKey, outcomes, capturedAt };
}

// ---- Main handler --------------------------------------------------------

Deno.serve(
  createHandler<Input>({
    method: "GET",
    rateCategory: "read",
    schema: Schema,
    handler: async ({ body, admin }) => {
      const { eventId, displayMode } = body;
      const capturedAt = new Date().toISOString();

      // 1. Check for a fresh cached snapshot
      const { data: snapshots } = await admin
        .from("odds_snapshots")
        .select("id, captured_at, display_mode")
        .eq("event_id", eventId)
        .eq("display_mode", displayMode)
        .order("captured_at", { ascending: false })
        .limit(1);

      const latestSnap = snapshots?.[0];
      const isFresh =
        latestSnap &&
        Date.now() - new Date(latestSnap.captured_at).getTime() <
          SNAPSHOT_TTL_MS;

      if (isFresh) {
        // Return cached outcomes
        const { data: cachedOutcomes } = await admin
          .from("odds_snapshot_outcomes")
          .select("snapshot_id, outcome_name, price, point")
          .eq("snapshot_id", latestSnap.id);

        // Rebuild market groups
        const marketMap = new Map<string, DisplayOutcome[]>();
        for (const row of cachedOutcomes ?? []) {
          // We need market_key per outcome — stored in snapshot, not outcome row.
          // Workaround: group outcomes by snapshot and re-fetch snapshot market_key.
          // Since v1 stores one market per snapshot, we fetch it below.
          void row; // handled via separate query below
        }

        // Re-fetch all snapshots for this event+displayMode within TTL
        const since = new Date(Date.now() - SNAPSHOT_TTL_MS).toISOString();
        const { data: freshSnaps } = await admin
          .from("odds_snapshots")
          .select("id, market_key, captured_at")
          .eq("event_id", eventId)
          .eq("display_mode", displayMode)
          .gte("captured_at", since);

        const markets: DisplayMarket[] = [];
        for (const snap of freshSnaps ?? []) {
          const { data: outs } = await admin
            .from("odds_snapshot_outcomes")
            .select("outcome_name, price, point")
            .eq("snapshot_id", snap.id);

          markets.push({
            marketKey: snap.market_key,
            capturedAt: snap.captured_at,
            outcomes: (outs ?? []).map((o) => ({
              name: o.outcome_name,
              price: o.price,
              ...(o.point !== null ? { point: o.point } : {}),
            })),
          });
        }

        if (markets.length > 0) {
          const { data: evt } = await admin
            .from("events")
            .select("id, commence_time, home_team, away_team, sport_key")
            .eq("id", eventId)
            .single();

          return {
            eventId,
            commenceTime: evt?.commence_time,
            homeTeam: evt?.home_team,
            awayTeam: evt?.away_team,
            markets,
            displayMode,
            fallbackBooks: false,
            fromCache: true,
          };
        }
      }

      // 2. Load event from DB to get sport_key (needed for Odds API call)
      const { data: event } = await admin
        .from("events")
        .select("id, sport_key, commence_time, home_team, away_team")
        .eq("id", eventId)
        .single();

      if (!event) throw AppError.notFound("Event not found");

      // 3. Fetch fresh odds from The Odds API
      const apiKey = Deno.env.get("ODDS_API_KEY");
      if (!apiKey) throw AppError.internal("Odds API key not configured");

      const oddsUrl = new URL(
        `${ODDS_API_BASE}/sports/${event.sport_key}/odds`,
      );
      oddsUrl.searchParams.set("apiKey", apiKey);
      oddsUrl.searchParams.set("eventIds", eventId);
      oddsUrl.searchParams.set("regions", "us");
      oddsUrl.searchParams.set("markets", "h2h,spreads,totals");
      oddsUrl.searchParams.set("oddsFormat", "american");
      oddsUrl.searchParams.set("dateFormat", "iso");

      const oddsRes = await fetch(oddsUrl.toString());

      // Quota exceeded — serve stale cache if available
      if (oddsRes.status === 429 || oddsRes.status === 402) {
        const { data: staleSnaps } = await admin
          .from("odds_snapshots")
          .select("id, market_key, captured_at")
          .eq("event_id", eventId)
          .eq("display_mode", displayMode)
          .order("captured_at", { ascending: false });

        if (staleSnaps && staleSnaps.length > 0) {
          const seen = new Set<string>();
          const uniqueSnaps = staleSnaps.filter((s) => {
            if (seen.has(s.market_key)) return false;
            seen.add(s.market_key);
            return true;
          });
          const markets: DisplayMarket[] = [];
          for (const snap of uniqueSnaps) {
            const { data: outs } = await admin
              .from("odds_snapshot_outcomes")
              .select("outcome_name, price, point")
              .eq("snapshot_id", snap.id);
            markets.push({
              marketKey: snap.market_key,
              capturedAt: snap.captured_at,
              outcomes: (outs ?? []).map((o) => ({
                name: o.outcome_name,
                price: o.price,
                ...(o.point !== null ? { point: o.point } : {}),
              })),
            });
          }
          if (markets.length > 0) {
            return {
              eventId,
              commenceTime: event.commence_time,
              homeTeam: event.home_team,
              awayTeam: event.away_team,
              markets,
              displayMode,
              fallbackBooks: false,
              fromCache: true,
              stale: true,
            };
          }
        }
        throw AppError.quotaExceeded();
      }

      if (!oddsRes.ok) {
        const txt = await oddsRes.text();
        console.error(`Odds API odds error ${oddsRes.status}: ${txt}`);
        throw AppError.internal("Failed to fetch odds");
      }

      const oddsData: OddsApiEvent[] = await oddsRes.json();
      const oddsEvent = oddsData.find((e) => e.id === eventId);
      if (!oddsEvent) throw AppError.notFound("No odds available for event");

      // 4. Filter to allowed bookmakers
      const allowedKeys = new Set<string>(ALLOWED_BOOKMAKERS);
      let filteredBooks = oddsEvent.bookmakers.filter((b) =>
        allowedKeys.has(b.key)
      );
      const fallbackBooks = filteredBooks.length === 0;
      if (fallbackBooks) filteredBooks = oddsEvent.bookmakers;

      // 5. Collect all market keys present
      const marketKeys = [
        ...new Set(
          filteredBooks.flatMap((b) => b.markets.map((m) => m.key)),
        ),
      ];

      // 6. Compute display lines
      const markets: DisplayMarket[] = marketKeys.map((mk) =>
        displayMode === "best"
          ? computeBest(mk, filteredBooks, capturedAt)
          : computeConsensus(mk, filteredBooks, capturedAt)
      );

      // 7. Persist snapshots + outcomes (fire-and-forget, non-fatal)
      try {
        for (const market of markets) {
          const { data: snap, error: snapErr } = await admin
            .from("odds_snapshots")
            .insert({
              event_id: eventId,
              market_key: market.marketKey,
              display_mode: displayMode,
              captured_at: capturedAt,
              raw_bookmakers: filteredBooks,
            })
            .select("id")
            .single();

          if (snapErr || !snap) {
            console.error("Snapshot insert error:", snapErr?.message);
            continue;
          }

          const outcomeRows = market.outcomes.map((o) => ({
            snapshot_id: snap.id,
            outcome_name: o.name,
            price: o.price,
            point: o.point ?? null,
          }));

          if (outcomeRows.length > 0) {
            const { error: outErr } = await admin
              .from("odds_snapshot_outcomes")
              .insert(outcomeRows);
            if (outErr) console.error("Outcomes insert error:", outErr.message);
          }
        }
      } catch (e) {
        console.error("Snapshot persistence error:", e);
      }

      return {
        eventId,
        commenceTime: event.commence_time,
        homeTeam: event.home_team,
        awayTeam: event.away_team,
        markets,
        displayMode,
        fallbackBooks,
        fromCache: false,
      };
    },
  }),
);
