-- PaperBet — One-Time Dev Reset
-- Run this in Supabase Dashboard → SQL Editor → New Query → Run
--
-- What it does:
--   1. Deletes ALL user data: bets, transactions, wallets, profiles, portfolios
--   2. Clears ALL cached odds/events data
--   3. Removes ALL anonymous auth users
--
-- After running: close the app and reopen (or reinstall).
-- Bootstrap will auto-create a fresh anonymous user + wallet (1000) + default portfolio.

BEGIN;

-- Step 1: User data (order matters due to FK RESTRICT constraints)
DELETE FROM transactions;
DELETE FROM bets;
DELETE FROM portfolios;
DELETE FROM wallets;
DELETE FROM profiles;

-- Step 2: Cached API data
DELETE FROM odds_snapshot_outcomes;
DELETE FROM odds_snapshots;
DELETE FROM events;

-- Step 3: Remove anonymous auth users (forces fresh sign-in on next app open)
DELETE FROM auth.users;

COMMIT;
