-- ClickFrame AI Studio — Growth tables: promo codes, redemptions, referrals, manual credit grants
-- Run once in the Supabase SQL Editor (after 001_clickframe_tables.sql). The live server (DB=supabase)
-- stores every table as app_<name> with (id text primary key, data jsonb).

CREATE TABLE IF NOT EXISTS app_promo_codes       (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_promo_redemptions (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_referrals         (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_credit_grants     (id text PRIMARY KEY, data jsonb NOT NULL);

ALTER TABLE app_promo_codes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_promo_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_referrals         ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_credit_grants     ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON app_promo_codes       FROM PUBLIC;
REVOKE ALL ON app_promo_redemptions FROM PUBLIC;
REVOKE ALL ON app_referrals         FROM PUBLIC;
REVOKE ALL ON app_credit_grants     FROM PUBLIC;

-- Optional indexes for lookups used by /api/promo/redeem and referral summaries
CREATE INDEX IF NOT EXISTS idx_app_promo_redemptions_promo ON app_promo_redemptions ((data->>'promo'));
CREATE INDEX IF NOT EXISTS idx_app_referrals_referrer      ON app_referrals ((data->>'referrer'));
