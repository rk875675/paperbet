# PaperBet — API Endpoint Reference

All endpoints are Supabase Edge Functions accessed at:

```
https://uqonkljdixjlvbbjngcn.supabase.co/functions/v1/{endpoint}
```

Every request must include the Supabase anon key header:
```
apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVxb25rbGpkaXhqbHZiYmpuZ2NuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE3Mjc1NDQsImV4cCI6MjA4NzMwMzU0NH0.F0Nj9ZNUDcNBUB6z-QaBT6WQedZBW_X_3hmXmJyQdH0
```

Authenticated endpoints also require the user's JWT:
```
Authorization: Bearer {ACCESS_TOKEN}
```

---

## Response Envelope

All responses follow a standard shape:

**Success:**
```json
{
  "ok": true,
  "data": { ... },
  "requestId": "req_abc123"
}
```

**Error:**
```json
{
  "ok": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "details": { ... }
  },
  "requestId": "req_abc123"
}
```

### Error Codes

| Code            | HTTP Status | Meaning                                 |
| --------------- | ----------- | --------------------------------------- |
| `INVALID_INPUT` | 400         | Zod validation failed / bad request     |
| `UNAUTHORIZED`  | 401         | Missing or invalid JWT                  |
| `FORBIDDEN`     | 403         | Authenticated but not allowed           |
| `NOT_FOUND`     | 404         | Resource does not exist                 |
| `RATE_LIMITED`  | 429         | Rate limit exceeded (see Retry-After)   |
| `CONFLICT`      | 409         | Business rule violation (e.g., insufficient balance, duplicate idempotency key) |
| `INTERNAL`      | 500         | Unexpected server error                 |

---

## Endpoints

### Auth / Bootstrap

| Method | Path         | Auth     | Rate Category | Description                                |
| ------ | ------------ | -------- | ------------- | ------------------------------------------ |
| POST   | `/bootstrap` | Required | write         | Create profile + wallet + default portfolio on first launch |

**Request body:** _(none)_

**Response `data`:**
```json
{
  "wallet": { "balance": 1000, "mode": "ranked", ... },
  "portfolios": [{ "id": "...", "name": "All Bets" }]
}
```

---

### Events & Odds (read-only proxies, no Odds API key on client)

| Method | Path          | Auth     | Rate Category | Description                      |
| ------ | ------------- | -------- | ------------- | -------------------------------- |
| GET    | `/events`     | Required | read          | List upcoming events by sport/date |
| GET    | `/eventOdds`  | Required | read          | Get odds for a single event      |

**GET /events query params:**

| Param      | Type   | Required | Description                       |
| ---------- | ------ | -------- | --------------------------------- |
| `sportKey` | string | Yes      | e.g. `basketball_nba`            |
| `date`     | string | No       | `YYYY-MM-DD`; defaults to today  |

**GET /eventOdds query params:**

| Param         | Type   | Required | Default     | Description                    |
| ------------- | ------ | -------- | ----------- | ------------------------------ |
| `eventId`     | string | Yes      |             | The Odds API event ID          |
| `displayMode` | string | No       | `consensus` | `consensus` or `best`         |

**Response `data` (eventOdds):**
```json
{
  "eventId": "...",
  "commenceTime": "...",
  "homeTeam": "...",
  "awayTeam": "...",
  "markets": [
    {
      "marketKey": "h2h",
      "outcomes": [
        { "name": "Team A", "price": -110 },
        { "name": "Team B", "price": +105 }
      ],
      "capturedAt": "2026-01-15T12:00:00Z"
    }
  ],
  "fallbackBooks": false
}
```

---

### Betting

| Method | Path        | Auth     | Rate Category | Description        |
| ------ | ----------- | -------- | ------------- | ------------------ |
| POST   | `/placeBet` | Required | write         | Place a new bet    |

**Request body (Zod strict):**
```json
{
  "eventId": "string",
  "marketKey": "h2h | spreads | totals",
  "selection": "string (team/fighter name or Over/Under)",
  "point": 5.5,
  "stake": 100,
  "portfolioId": "uuid",
  "displayMode": "consensus | best"
}
```

`point` is required for spreads and totals, omitted for h2h.

**Response `data`:**
```json
{
  "bet": { "id": "...", "status": "open", "odds": -110, ... },
  "wallet": { "balance": 900, ... }
}
```

---

### Wallet

| Method | Path              | Auth     | Rate Category | Description                          |
| ------ | ----------------- | -------- | ------------- | ------------------------------------ |
| POST   | `/dailyClaim`     | Required | wallet        | Claim daily +100 bonus               |
| POST   | `/rewardedCredit` | Required | wallet        | Claim +50 after watching rewarded ad |

**POST /dailyClaim body:**
```json
{
  "idempotencyKey": "string (uuid)"
}
```

**POST /rewardedCredit body:**
```json
{
  "idempotencyKey": "string (uuid)"
}
```

**Response `data` (both):**
```json
{
  "wallet": { "balance": 1100, ... },
  "transaction": { "id": "...", "kind": "daily_claim", "amount": 100, ... }
}
```

---

### Portfolios

| Method | Path                | Auth     | Rate Category | Description               |
| ------ | ------------------- | -------- | ------------- | ------------------------- |
| POST   | `/createPortfolio`  | Required | write         | Create a new portfolio    |
| POST   | `/renamePortfolio`  | Required | write         | Rename a portfolio        |
| POST   | `/archivePortfolio` | Required | write         | Archive (soft-delete)     |

**POST /createPortfolio body:**
```json
{ "name": "string (1-50 chars, alphanumeric + spaces + hyphens)" }
```

**POST /renamePortfolio body:**
```json
{ "portfolioId": "uuid", "name": "string" }
```

**POST /archivePortfolio body:**
```json
{ "portfolioId": "uuid" }
```

---

### User Data (read)

| Method | Path                | Auth     | Rate Category | Description                     |
| ------ | ------------------- | -------- | ------------- | ------------------------------- |
| GET    | `/myBets`           | Required | read          | List user's bets (open/settled) |
| GET    | `/transactions`     | Required | read          | List user's transactions        |
| GET    | `/analyticsSummary` | Required | read          | Profit, ROI, win%, etc.         |

**GET /myBets query params:**

| Param         | Type   | Required | Default | Description                       |
| ------------- | ------ | -------- | ------- | --------------------------------- |
| `status`      | string | No       | all     | `open`, `won`, `lost`, `push`, `settled` (won+lost+push) |
| `portfolioId` | string | No       | all     | Filter by portfolio               |
| `limit`       | number | No       | 50      | Max 100                           |
| `offset`      | number | No       | 0       |                                   |

**GET /transactions query params:**

| Param   | Type   | Required | Default | Description |
| ------- | ------ | -------- | ------- | ----------- |
| `limit` | number | No       | 50      | Max 100     |
| `offset`| number | No       | 0       |             |

**Response `data` (analyticsSummary):**
```json
{
  "totalBets": 42,
  "openBets": 5,
  "wonBets": 20,
  "lostBets": 15,
  "pushBets": 2,
  "totalStaked": 5000,
  "totalProfit": 320,
  "roi": 6.4,
  "winRate": 54.1,
  "avgOdds": -108,
  "currentBalance": 1320,
  "peakBalance": 1500,
  "maxDrawdown": 12.0
}
```

---

### Profile / Settings

| Method | Path          | Auth     | Rate Category | Description              |
| ------ | ------------- | -------- | ------------- | ------------------------ |
| POST   | `/setMode`    | Required | write         | Toggle ranked / yolo     |

**POST /setMode body:**
```json
{ "mode": "ranked | yolo" }
```

---

### Admin / Cron (not called by mobile)

| Method | Path      | Auth                 | Rate Category | Description                              |
| ------ | --------- | -------------------- | ------------- | ---------------------------------------- |
| POST   | `/settle` | Admin secret header  | N/A (admin)   | Fetch scores and settle completed bets   |

**Headers:**
```
x-admin-secret: {ADMIN_SECRET}
```

---

## Notes

- All timestamps are ISO 8601 UTC.
- All monetary amounts are integers (PaperBucks, no decimals).
- Odds are American format integers (e.g., -110, +150).
- `point` is a decimal for spreads/totals (e.g., -3.5, 220.5).
