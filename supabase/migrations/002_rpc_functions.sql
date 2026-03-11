-- PaperBet v1 — Atomic wallet RPC functions
-- Paste into Supabase Dashboard → SQL Editor → New Query → Run

-- ============================================================
-- 1. place_bet — atomic: debit wallet + insert bet + insert txn
-- ============================================================

CREATE OR REPLACE FUNCTION place_bet(
  p_user_id       uuid,
  p_event_id      text,
  p_market_key    text,
  p_selection     text,
  p_point         numeric,
  p_odds          integer,
  p_stake         bigint,
  p_portfolio_id  uuid,
  p_snapshot_id   uuid
) RETURNS jsonb AS $$
DECLARE
  v_bet_id          uuid;
  v_txn_id          uuid;
  v_new_balance     bigint;
  v_current_balance bigint;
  v_mode            app_mode;
  v_portfolio_owner uuid;
BEGIN
  -- Verify portfolio belongs to user and is not archived
  SELECT user_id INTO v_portfolio_owner
    FROM portfolios
   WHERE id = p_portfolio_id AND archived = false;

  IF NOT FOUND OR v_portfolio_owner != p_user_id THEN
    RAISE EXCEPTION 'PORTFOLIO_NOT_FOUND';
  END IF;

  -- Lock wallet row
  SELECT balance, mode INTO v_current_balance, v_mode
    FROM wallets
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'WALLET_NOT_FOUND';
  END IF;

  IF v_mode = 'ranked' AND v_current_balance < p_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  v_new_balance := v_current_balance - p_stake;
  UPDATE wallets SET balance = v_new_balance WHERE user_id = p_user_id;

  INSERT INTO bets (
    user_id, portfolio_id, mode, event_id, market_key,
    selection, point, odds, stake, snapshot_id,
    status, placed_at, locked_at
  ) VALUES (
    p_user_id, p_portfolio_id, v_mode, p_event_id, p_market_key,
    p_selection, p_point, p_odds, p_stake, p_snapshot_id,
    'open', now(), now()
  ) RETURNING id INTO v_bet_id;

  INSERT INTO transactions (user_id, kind, amount, bet_id)
  VALUES (p_user_id, 'bet_stake', -p_stake, v_bet_id)
  RETURNING id INTO v_txn_id;

  RETURN jsonb_build_object(
    'betId',     v_bet_id,
    'txnId',     v_txn_id,
    'balance',   v_new_balance,
    'mode',      v_mode::text,
    'odds',      p_odds,
    'stake',     p_stake
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- 2. daily_claim — atomic: check 1/day + credit wallet + txn
-- ============================================================

CREATE OR REPLACE FUNCTION daily_claim(
  p_user_id         uuid,
  p_idempotency_key text
) RETURNS jsonb AS $$
DECLARE
  v_last_claim  date;
  v_today       date := (now() AT TIME ZONE 'UTC')::date;
  v_balance     bigint;
  v_new_balance bigint;
  v_txn_id      uuid;
BEGIN
  SELECT last_daily_claim, balance INTO v_last_claim, v_balance
    FROM wallets
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'WALLET_NOT_FOUND';
  END IF;

  IF v_last_claim IS NOT NULL AND v_last_claim >= v_today THEN
    RAISE EXCEPTION 'ALREADY_CLAIMED';
  END IF;

  v_new_balance := v_balance + 100;

  UPDATE wallets
     SET balance = v_new_balance,
         last_daily_claim = v_today
   WHERE user_id = p_user_id;

  INSERT INTO transactions (user_id, kind, amount, idempotency_key)
  VALUES (p_user_id, 'daily_claim', 100, p_idempotency_key)
  RETURNING id INTO v_txn_id;

  RETURN jsonb_build_object(
    'txnId',   v_txn_id,
    'balance', v_new_balance,
    'amount',  100
  );

EXCEPTION WHEN unique_violation THEN
  -- Idempotent replay — return existing result without modifying data
  SELECT id INTO v_txn_id
    FROM transactions
   WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  SELECT balance INTO v_new_balance FROM wallets WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'txnId',      v_txn_id,
    'balance',    v_new_balance,
    'amount',     100,
    'idempotent', true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- 3. rewarded_credit — atomic: 5/day + 60 s cooldown + credit
-- ============================================================

CREATE OR REPLACE FUNCTION rewarded_credit(
  p_user_id         uuid,
  p_idempotency_key text
) RETURNS jsonb AS $$
DECLARE
  v_ad_day        date;
  v_credits_today smallint;
  v_last_ad       timestamptz;
  v_balance       bigint;
  v_today         date := (now() AT TIME ZONE 'UTC')::date;
  v_now           timestamptz := now();
  v_new_balance   bigint;
  v_txn_id        uuid;
BEGIN
  SELECT ad_day, ad_credits_today, last_ad_at, balance
    INTO v_ad_day, v_credits_today, v_last_ad, v_balance
    FROM wallets
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'WALLET_NOT_FOUND';
  END IF;

  -- Reset counter on new UTC day
  IF v_ad_day IS NULL OR v_ad_day < v_today THEN
    v_credits_today := 0;
  END IF;

  IF v_credits_today >= 5 THEN
    RAISE EXCEPTION 'DAILY_AD_LIMIT';
  END IF;

  IF v_last_ad IS NOT NULL AND (v_now - v_last_ad) < interval '60 seconds' THEN
    RAISE EXCEPTION 'AD_COOLDOWN';
  END IF;

  v_new_balance := v_balance + 50;

  UPDATE wallets
     SET balance          = v_new_balance,
         ad_day           = v_today,
         ad_credits_today = v_credits_today + 1,
         last_ad_at       = v_now
   WHERE user_id = p_user_id;

  INSERT INTO transactions (user_id, kind, amount, idempotency_key)
  VALUES (p_user_id, 'ad_credit', 50, p_idempotency_key)
  RETURNING id INTO v_txn_id;

  RETURN jsonb_build_object(
    'txnId',        v_txn_id,
    'balance',      v_new_balance,
    'amount',       50,
    'creditsToday', v_credits_today + 1
  );

EXCEPTION WHEN unique_violation THEN
  SELECT id INTO v_txn_id
    FROM transactions
   WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  SELECT balance, ad_credits_today INTO v_new_balance, v_credits_today
    FROM wallets WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'txnId',        v_txn_id,
    'balance',      v_new_balance,
    'amount',       50,
    'creditsToday', v_credits_today,
    'idempotent',   true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- 4. Lock down RPC access — only service_role may call these
-- ============================================================

REVOKE EXECUTE ON FUNCTION place_bet      FROM public;
REVOKE EXECUTE ON FUNCTION daily_claim    FROM public;
REVOKE EXECUTE ON FUNCTION rewarded_credit FROM public;

GRANT EXECUTE ON FUNCTION place_bet       TO service_role;
GRANT EXECUTE ON FUNCTION daily_claim     TO service_role;
GRANT EXECUTE ON FUNCTION rewarded_credit TO service_role;
