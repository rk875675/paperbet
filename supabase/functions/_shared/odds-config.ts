// All supported sport keys and allowed bookmakers.
// Edit here — no other files need changing when adding a sport.

export const SPORT_KEYS = [
  "basketball_nba",
  "icehockey_nhl",
  "basketball_ncaab",
  "mma_mixed_martial_arts",
] as const;

export type SportKey = (typeof SPORT_KEYS)[number];

export const ALLOWED_BOOKMAKERS = [
  "fanduel",
  "draftkings",
  "betmgm",
  "caesars_sportsbook",
  "pointsbet_us",
  "bet365",
  "wynnbet",
  "betrivers",
  "unibet_us",
] as const;

/** Markets supported per sport. UFC only gets h2h. */
export const SPORT_MARKETS: Record<SportKey, string[]> = {
  basketball_nba: ["h2h", "spreads", "totals"],
  icehockey_nhl: ["h2h", "spreads", "totals"],
  basketball_ncaab: ["h2h", "spreads", "totals"],
  mma_mixed_martial_arts: ["h2h"],
};

/** Snapshot age (ms) before we re-fetch from The Odds API. */
export const SNAPSHOT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/** Events cache age (ms) before we re-fetch the event list. */
export const EVENTS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export const ODDS_API_BASE = "https://api.the-odds-api.com/v4";
