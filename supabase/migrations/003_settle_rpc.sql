-- PaperBet v1 — Settlement RPC
-- Paste into Supabase Dashboard → SQL Editor → New Query → Run

CREATE OR REPLACE FUNCTION settle_bet(
  p_bet_id  uuid,
  p_status  bet_status,   -- 'won', 'lost', 'push'
  p_profit  bigint,       -- positive for win, 0 for loss/push
  p_payout  bigint        -- stake+profit for win, stake for push, 0 for loss
) RETURNS void AS $$
DECLARE
  v_user_id uuid;
BEGIN
  -- Lock the bet row; skip if already settled
  SELECT user_id INTO v_user_id
    FROM bets
   WHERE id = p_bet_id AND status = 'open'
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE bets
     SET status     = p_status,
         settled_at = now(),
         profit     = p_profit,
         payout     = p_payout
   WHERE id = p_bet_id;

  -- Credit wallet + record transaction only if payout > 0
  IF p_payout > 0 THEN
    INSERT INTO transactions (user_id, kind, amount, bet_id)
    VALUES (v_user_id, 'bet_settle', p_payout, p_bet_id);

    UPDATE wallets
       SET balance = balance + p_payout
     WHERE user_id = v_user_id;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION settle_bet FROM public;
GRANT  EXECUTE ON FUNCTION settle_bet TO service_role;
