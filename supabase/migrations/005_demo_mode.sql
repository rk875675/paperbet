-- PaperBet — Demo-mode support: refund all open bets atomically
-- Paste into Supabase Dashboard → SQL Editor → New Query → Run

CREATE OR REPLACE FUNCTION refund_open_bets(p_user_id uuid)
RETURNS jsonb AS $$
DECLARE
  v_refunded    integer := 0;
  v_total_refund bigint := 0;
  v_new_balance bigint;
  v_bet         RECORD;
BEGIN
  SELECT balance INTO v_new_balance
    FROM wallets
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('refunded', 0, 'balance', 0);
  END IF;

  FOR v_bet IN
    SELECT id, stake
      FROM bets
     WHERE user_id = p_user_id AND status = 'open'
       FOR UPDATE
  LOOP
    UPDATE bets
       SET status     = 'cancelled',
           settled_at = now(),
           profit     = 0,
           payout     = v_bet.stake
     WHERE id = v_bet.id;

    INSERT INTO transactions (user_id, kind, amount, bet_id)
    VALUES (p_user_id, 'bet_refund', v_bet.stake, v_bet.id);

    v_total_refund := v_total_refund + v_bet.stake;
    v_refunded     := v_refunded + 1;
  END LOOP;

  IF v_total_refund > 0 THEN
    v_new_balance := v_new_balance + v_total_refund;
    UPDATE wallets SET balance = v_new_balance WHERE user_id = p_user_id;
  END IF;

  RETURN jsonb_build_object(
    'refunded', v_refunded,
    'balance',  v_new_balance
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION refund_open_bets(uuid) FROM public;
GRANT  EXECUTE ON FUNCTION refund_open_bets(uuid) TO service_role;
