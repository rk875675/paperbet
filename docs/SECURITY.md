# PaperBet — Security Controls

## Threat Model Summary

PaperBet is a paper-trading app with no real money, but we still enforce
defense-in-depth to prevent abuse, data leakage, and cheating on leaderboards.

| Threat                          | Impact        | Mitigation Layer(s)            |
| ------------------------------- | ------------- | ------------------------------ |
| Odds API key leaked to client   | API bill abuse| Edge proxy (key server-only)   |
| Balance manipulation            | Leaderboard   | Server-only writes + RLS       |
| IDOR (access other user's data) | Privacy       | RLS + Edge auth checks         |
| Replay / double-spend           | Economy abuse | Idempotency keys + DB unique   |
| Brute force / spam              | Availability  | Rate limiting (IP + user)      |
| Injection via input             | Data integrity| Zod strict + parameterized SQL |

---

## Control → Implementation Map

### C1: No Secrets on Client

| Control                              | Implementation                                     |
| ------------------------------------ | -------------------------------------------------- |
| Odds API key never in mobile app     | Key is only in Edge Function env vars (`Deno.env`)  |
| Service role key never in mobile app | `SERVICE_ROLE_KEY` only in Edge env, never in mobile |
| Mobile app only has `SUPABASE_URL` + `SUPABASE_ANON_KEY` | Hardcoded in Expo config (safe: anon key is public) |
| No `.env` files committed            | `.gitignore` excludes all `.env*` files             |

### C2: Authentication

| Control                         | Implementation                                          |
| ------------------------------- | ------------------------------------------------------- |
| Every endpoint requires JWT     | Edge middleware verifies `Authorization: Bearer` header  |
| Anonymous auth supported        | Supabase Auth anonymous sign-in enabled                  |
| JWT decoded server-side         | `supabase.auth.getUser(token)` in every Edge function    |
| No endpoint is unauthenticated  | Middleware rejects missing/invalid token before handler   |

### C3: Authorization & IDOR Prevention

| Control                                     | Implementation                                       |
| ------------------------------------------- | ---------------------------------------------------- |
| Users can only read their own data          | RLS policies: `auth.uid() = user_id` on SELECT       |
| Users cannot write directly to tables       | No INSERT/UPDATE/DELETE RLS policies for `anon` role  |
| All writes go through Edge Functions        | Edge functions use `service_role` key for DB writes   |
| Edge functions verify `user_id` matches JWT | `req.user.id` compared to target resource owner       |
| Events/odds not directly readable           | No SELECT RLS policies on `events` / `odds_*` tables  |

### C4: Input Validation

| Control                              | Implementation                                       |
| ------------------------------------ | ---------------------------------------------------- |
| Every endpoint has a Zod schema      | Strict schemas (unknown keys rejected) per endpoint  |
| Max request body size enforced       | Middleware rejects bodies > 10 KB                    |
| SQL injection prevented              | Supabase client uses parameterized queries only      |
| Numeric bounds validated             | Stake > 0; odds range checked; point precision capped|
| String length/format validated       | Portfolio names: 1–50 chars, `[a-zA-Z0-9 \-]`       |

### C5: Rate Limiting

| Control                           | Implementation                                        |
| --------------------------------- | ----------------------------------------------------- |
| IP-based rate limit on all public | Upstash Redis sliding window, keyed by `ip:{address}` |
| User-based rate limit on all auth | Upstash Redis sliding window, keyed by `user:{id}`    |
| Wallet ops have tighter limits    | Additional per-endpoint limits (see DECISIONS.md §6c) |
| 429 responses include Retry-After | `Retry-After` header + `retryAfter` in error body     |
| Stable error code                 | Always `RATE_LIMITED` for rate limit violations        |

### C6: Idempotency

| Control                                       | Implementation                                   |
| ---------------------------------------------- | ------------------------------------------------ |
| Wallet ops require `idempotencyKey`            | Client sends UUID; server checks uniqueness      |
| Duplicate key returns original result          | `transactions.idempotency_key` has UNIQUE per user constraint |
| Prevents double daily claims / ad credits      | Insert fails on conflict → return existing txn   |

### C7: Data Integrity (Server as Source of Truth)

| Control                              | Implementation                                        |
| ------------------------------------ | ----------------------------------------------------- |
| Balance computed server-side only    | Edge function reads + updates `wallets.balance`       |
| Odds locked at bet time             | `bets.odds` / `bets.point` set from `odds_snapshots`  |
| Settlement is automatic             | Cron calls `/settle`; no manual override endpoint     |
| Pregame-only enforced server-side   | Edge function checks `now < commence_time`            |
| Mode copied to bet at placement     | `bets.mode` = `wallets.mode` at insert time           |

### C8: Logging & Observability

| Control                        | Implementation                                         |
| ------------------------------ | ------------------------------------------------------ |
| Request IDs on every response  | Middleware generates `req_{nanoid}` per request         |
| No PII in logs                 | Logs contain user_id (UUID) but no email/IP/tokens     |
| No secrets in logs             | Env vars accessed via `Deno.env.get()`, never logged   |
| Error details limited in prod  | `INTERNAL` errors return generic message to client     |

### C9: Network & Transport

| Control                   | Implementation                                          |
| ------------------------- | ------------------------------------------------------- |
| HTTPS only                | Supabase Edge Functions enforce HTTPS by default        |
| CORS restricted           | Allow origin set to Expo dev + production bundle URLs   |
| No direct DB access       | Supabase anon key + RLS; no direct Postgres exposure    |

---

## RLS Policy Summary

| Table                  | SELECT (anon)         | INSERT/UPDATE/DELETE (anon) |
| ---------------------- | --------------------- | --------------------------- |
| `profiles`             | Own row only          | Denied (no policy)          |
| `wallets`              | Own row only          | Denied (no policy)          |
| `portfolios`           | Own rows only         | Denied (no policy)          |
| `bets`                 | Own rows only         | Denied (no policy)          |
| `transactions`         | Own rows only         | Denied (no policy)          |
| `events`               | Denied (no policy)    | Denied (no policy)          |
| `odds_snapshots`       | Denied (no policy)    | Denied (no policy)          |
| `odds_snapshot_outcomes`| Denied (no policy)   | Denied (no policy)          |

Edge Functions use the `service_role` key which bypasses RLS for all writes.

---

## Secrets Inventory

| Secret                      | Where Used            | Stored In                   |
| --------------------------- | --------------------- | --------------------------- |
| `SUPABASE_URL`              | Mobile + Edge         | Expo config + Edge env      |
| `SUPABASE_ANON_KEY`         | Mobile + Edge         | Expo config + Edge env      |
| `SERVICE_ROLE_KEY`          | Edge only             | Edge env (never in mobile)  |
| `ODDS_API_KEY`              | Edge only             | Edge env                    |
| `UPSTASH_REDIS_REST_URL`    | Edge only             | Edge env                    |
| `UPSTASH_REDIS_REST_TOKEN`  | Edge only             | Edge env                    |
| `ADMIN_SECRET`              | Cron / admin scripts  | Edge env                    |
