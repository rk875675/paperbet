-- PaperBet v1 — Initial Schema
-- Paste this entire file into Supabase Dashboard → SQL Editor → New Query → Run

-- ============================================================
-- 1. ENUMS
-- ============================================================

CREATE TYPE app_mode AS ENUM ('ranked', 'yolo');

CREATE TYPE bet_status AS ENUM (
  'open', 'won', 'lost', 'push', 'cancelled', 'void'
);

CREATE TYPE txn_type AS ENUM (
  'daily_claim', 'ad_credit', 'bet_stake',
  'bet_settle', 'bet_refund', 'adjustment'
);

-- ============================================================
-- 2. HELPER: updated_at trigger function
-- ============================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- 3. TABLES
-- ============================================================

-- 3a. profiles
CREATE TABLE profiles (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3b. wallets
CREATE TABLE wallets (
  user_id          uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mode             app_mode    NOT NULL DEFAULT 'ranked',
  balance          bigint      NOT NULL DEFAULT 1000,
  last_daily_claim date,
  ad_day           date,
  ad_credits_today smallint    NOT NULL DEFAULT 0,
  last_ad_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_wallets_updated_at
  BEFORE UPDATE ON wallets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3c. portfolios
CREATE TABLE portfolios (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name       text NOT NULL,
  archived   boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_portfolios_updated_at
  BEFORE UPDATE ON portfolios
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3d. events (keyed by Odds API event id)
CREATE TABLE events (
  id                text PRIMARY KEY,
  sport_key         text        NOT NULL,
  commence_time     timestamptz NOT NULL,
  home_team         text,
  away_team         text,
  completed         boolean     NOT NULL DEFAULT false,
  scores            jsonb,
  last_score_update timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3e. odds_snapshots
CREATE TABLE odds_snapshots (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id        text        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  market_key      text        NOT NULL,
  display_mode    text        NOT NULL DEFAULT 'consensus',
  captured_at     timestamptz NOT NULL DEFAULT now(),
  raw_bookmakers  jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- 3f. odds_snapshot_outcomes
CREATE TABLE odds_snapshot_outcomes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id  uuid    NOT NULL REFERENCES odds_snapshots(id) ON DELETE CASCADE,
  outcome_name text    NOT NULL,
  price        integer NOT NULL,
  point        numeric,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- 3g. bets
CREATE TABLE bets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  portfolio_id  uuid        NOT NULL REFERENCES portfolios(id) ON DELETE RESTRICT,
  mode          app_mode    NOT NULL,
  event_id      text        NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  market_key    text        NOT NULL,
  selection     text        NOT NULL,
  point         numeric,
  odds          integer     NOT NULL,
  stake         bigint      NOT NULL CHECK (stake > 0),
  snapshot_id   uuid        REFERENCES odds_snapshots(id) ON DELETE SET NULL,
  status        bet_status  NOT NULL DEFAULT 'open',
  placed_at     timestamptz NOT NULL DEFAULT now(),
  locked_at     timestamptz,
  settled_at    timestamptz,
  profit        bigint,
  payout        bigint,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_bets_updated_at
  BEFORE UPDATE ON bets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3h. transactions
CREATE TABLE transactions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind            txn_type    NOT NULL,
  amount          bigint      NOT NULL,
  bet_id          uuid        REFERENCES bets(id) ON DELETE SET NULL,
  idempotency_key text,
  meta            jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_user_idempotency UNIQUE (user_id, idempotency_key)
);

-- ============================================================
-- 4. INDEXES
-- ============================================================

-- profiles: PK is enough

-- wallets: PK is enough

-- portfolios
CREATE INDEX idx_portfolios_user ON portfolios (user_id, archived);

-- events
CREATE INDEX idx_events_sport_time ON events (sport_key, commence_time);
CREATE INDEX idx_events_completed ON events (completed) WHERE completed = false;

-- odds_snapshots
CREATE INDEX idx_snapshots_event_market ON odds_snapshots (event_id, market_key, display_mode, captured_at DESC);

-- odds_snapshot_outcomes
CREATE INDEX idx_outcomes_snapshot ON odds_snapshot_outcomes (snapshot_id);

-- bets
CREATE INDEX idx_bets_user_status ON bets (user_id, status);
CREATE INDEX idx_bets_user_placed ON bets (user_id, placed_at DESC);
CREATE INDEX idx_bets_event ON bets (event_id, status) WHERE status = 'open';
CREATE INDEX idx_bets_portfolio ON bets (portfolio_id, placed_at DESC);

-- transactions
CREATE INDEX idx_txn_user_created ON transactions (user_id, created_at DESC);
CREATE INDEX idx_txn_bet ON transactions (bet_id) WHERE bet_id IS NOT NULL;

-- ============================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================

-- Enable RLS on every table
ALTER TABLE profiles               ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallets                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE portfolios              ENABLE ROW LEVEL SECURITY;
ALTER TABLE bets                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE events                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE odds_snapshots          ENABLE ROW LEVEL SECURITY;
ALTER TABLE odds_snapshot_outcomes  ENABLE ROW LEVEL SECURITY;

-- 5a. Client can SELECT their own rows only (profiles, wallets, portfolios, bets, transactions)

CREATE POLICY select_own_profile ON profiles
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY select_own_wallet ON wallets
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY select_own_portfolios ON portfolios
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY select_own_bets ON bets
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY select_own_transactions ON transactions
  FOR SELECT USING (auth.uid() = user_id);

-- 5b. NO insert/update/delete policies for anon/authenticated on user tables.
--     All writes go through Edge Functions using service_role (bypasses RLS).

-- 5c. events / odds tables: NO select policies.
--     Client cannot query these directly; data is served via Edge Functions.

-- ============================================================
-- Done. Verify with: SELECT tablename FROM pg_tables WHERE schemaname = 'public';
-- ============================================================
