-- ClickFrame AI Studio — Permanent Supabase (PostgreSQL) Schema
-- Run once in Supabase SQL Editor, then set on Render:
--   DB=supabase
--   SUPABASE_URL=https://<your-project>.supabase.co
--   SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
-- Row Level Security is enabled with NO public policies so only the server's
-- service_role key can read or write these tables.

CREATE TABLE IF NOT EXISTS app_users           (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_sessions        (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_identities      (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_oauth_states    (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_orders          (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_events          (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_guest_credits   (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_guest_ip_usage  (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_daily_free_ai   (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_library         (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_collections     (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_brand_kits      (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_style_dna       (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS app_waitlist        (id text PRIMARY KEY, data jsonb NOT NULL);

ALTER TABLE app_users          ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_sessions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_identities     ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_oauth_states   ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_orders         ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_events         ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_guest_credits  ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_guest_ip_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_daily_free_ai  ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_library        ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_collections    ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_brand_kits     ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_style_dna      ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_waitlist       ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON app_users          FROM PUBLIC;
REVOKE ALL ON app_sessions       FROM PUBLIC;
REVOKE ALL ON app_identities     FROM PUBLIC;
REVOKE ALL ON app_oauth_states   FROM PUBLIC;
REVOKE ALL ON app_orders         FROM PUBLIC;
REVOKE ALL ON app_events         FROM PUBLIC;
REVOKE ALL ON app_guest_credits  FROM PUBLIC;
REVOKE ALL ON app_guest_ip_usage FROM PUBLIC;
REVOKE ALL ON app_daily_free_ai  FROM PUBLIC;
REVOKE ALL ON app_library        FROM PUBLIC;
REVOKE ALL ON app_collections    FROM PUBLIC;
REVOKE ALL ON app_brand_kits     FROM PUBLIC;
REVOKE ALL ON app_style_dna      FROM PUBLIC;
REVOKE ALL ON app_waitlist       FROM PUBLIC;
