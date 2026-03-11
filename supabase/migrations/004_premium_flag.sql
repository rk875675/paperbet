-- PaperBet v1 — Premium flag on profiles
-- Paste into Supabase Dashboard → SQL Editor → New Query → Run

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_premium boolean NOT NULL DEFAULT false;
