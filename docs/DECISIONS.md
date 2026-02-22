# PaperBet — Architecture & Product Decisions

## 1. Supported Sports & Odds API Keys

| Sport        | Odds API `sport_key`           | Season / Notes            |
| ------------ | ------------------------------ | ------------------------- |
| NBA          | `basketball_nba`               | Oct – Jun                 |
| NHL          | `icehockey_nhl`                | Oct – Jun                 |
| NCAAB        | `basketball_ncaab`             | Nov – Apr (March Madness) |
| UFC (MMA)    | `mma_mixed_martial_arts`       | Year-round                |

Additional sports may be added post-v1 by appending to this list and the
`SPORT_KEYS` config array in the Edge function code.

## 2. Markets per Sport

| Sport  | Markets                              |
| ------ | ------------------------------------ |
| NBA    | moneyline (h2h), spreads, totals     |
| NHL    | moneyline (h2h), spreads (puckline), totals |
| NCAAB  | moneyline (h2h), spreads, totals     |
| UFC    | moneyline (h2h) only                 |

Odds API `markets` param mapping:
- moneyline → `h2h`
- spreads → `spreads`
- totals → `totals`

## 3. Display Modes

| Mode        | Default? | Logic                                                                                              |
| ----------- | -------- | -------------------------------------------------------------------------------------------------- |
| `consensus` | Yes      | Median implied probability across allowed books → converted back to American odds                  |
| `best`      | No       | Best price (highest payout) for the selected outcome across allowed books                          |

## 4. Allowed Bookmakers (US-focused)

These bookmaker keys are used as the allowlist when computing consensus / best lines.
If none of these are present in the Odds API response for an event, fall back to all
available books and set `fallbackBooks: true` in the response.

```
fanduel
draftkings
betmgm
caesars_sportsbook
pointsbet_us
bet365
wynnbet
betrivers
unibet_us
```

## 5. Odds Refresh Cadence

| Trigger             | Interval / Rule                                       |
| ------------------- | ----------------------------------------------------- |
| Events list         | Refreshed on request; cached 10 min server-side       |
| Event odds          | Refreshed on request; cached 10 min per event+market+displayMode |
| Settlement scores   | Cron every 2–5 min (configurable)                     |

The 10-minute cache TTL is enforced by checking `odds_snapshots.captured_at`
in the database before calling The Odds API.

## 6. Rate Limit Defaults

All limits are per sliding window (1 minute unless noted).

### 6a. IP-Based Limits (unauthenticated / per IP)

| Category | Limit     | Window |
| -------- | --------- | ------ |
| Read     | 60 req    | 1 min  |
| Write    | 20 req    | 1 min  |
| Auth     | 10 req    | 1 min  |

### 6b. User-Based Limits (authenticated / per user ID)

| Category | Limit     | Window |
| -------- | --------- | ------ |
| Read     | 120 req   | 1 min  |
| Write    | 30 req    | 1 min  |

### 6c. Wallet-Specific Limits (on top of write limits)

| Endpoint         | Rate Limit        | Server-Side Business Rule               |
| ---------------- | ----------------- | ---------------------------------------- |
| `POST /dailyClaim`     | 3 req / min | Max 1 successful claim per calendar day  |
| `POST /rewardedCredit` | 10 req / min | Max 5 credits per calendar day, 60 s cooldown between credits |

### 6d. 429 Response Shape

```json
{
  "ok": false,
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests. Retry after {n} seconds.",
    "retryAfter": 12
  },
  "requestId": "req_abc123"
}
```

`Retry-After` HTTP header is also set (seconds).

## 7. Economy Rules

| Parameter                  | Value   | Notes                                    |
| -------------------------- | ------- | ---------------------------------------- |
| Starting bankroll          | 1,000   | Credited on first bootstrap              |
| Daily claim amount         | +100    | Once per calendar day (UTC)              |
| Rewarded ad credit amount  | +50     | Up to 5 per calendar day (UTC)           |
| Rewarded ad cooldown       | 60 sec  | Minimum gap between ad credits           |
| Max ads per day            | 5       | Enforced server-side via `ad_credits_today` |
| Ranked mode min balance    | 0       | Cannot place bet if balance < stake      |
| Yolo mode min balance      | None    | Negative balances allowed                |

### Calendar day reset

"Calendar day" is defined as UTC date. The `ad_day` column stores the date
of the last ad credit; when the current UTC date differs, `ad_credits_today`
resets to 0.

## 8. Bet Settlement Rules

| Market     | Win                                          | Loss                          | Push                                    |
| ---------- | -------------------------------------------- | ----------------------------- | --------------------------------------- |
| Moneyline  | Selected team/fighter has higher final score  | Opponent has higher score     | Scores equal (rare in these sports)     |
| Spreads    | (team score + spread) > opponent score        | <                             | Equal                                   |
| Totals     | Over: (home + away) > total · Under: < total | Opposite                     | Equal                                   |

Payout formulas (American odds):
- Positive odds (+150): profit = stake × (odds / 100)
- Negative odds (−110): profit = stake × (100 / abs(odds))
- Push: stake returned, profit = 0

## 9. App Modes

| Mode    | Description                                                  |
| ------- | ------------------------------------------------------------ |
| Ranked  | Balance cannot go negative. Leaderboard-eligible (future).   |
| Yolo    | Balance can go negative. Experimental / fun mode.            |

Mode is stored on `wallets.mode` and copied to each bet at placement time.
Users can toggle mode from Profile screen (server endpoint).
