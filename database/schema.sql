-- geometry-board EdgeOne 版 · PostgreSQL 全量建表(幂等,可重复执行)
-- 应用方式:makers db sql <db> -f database/schema.sql

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  name text,
  image text,
  password_hash text,
  email_verified timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider text NOT NULL,
  provider_account_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_account_id)
);

CREATE TABLE IF NOT EXISTS verification_codes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  identifier text NOT NULL,          -- "<purpose>:<email>"
  code_hash text NOT NULL,           -- sha256(code)
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vc_identifier_idx ON verification_codes (identifier, expires_at);

CREATE TABLE IF NOT EXISTS points_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount integer NOT NULL,           -- 正=获得,负=消耗
  reason text NOT NULL,              -- register_bonus | daily_login | draw_spend | admin_adjust
  day date NOT NULL,                 -- UTC 日期(奖励去重)
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS points_earn_unique
  ON points_ledger (user_id, reason, day)
  WHERE reason IN ('register_bonus', 'daily_login');
CREATE INDEX IF NOT EXISTS points_user_idx ON points_ledger (user_id, id DESC);

CREATE TABLE IF NOT EXISTS points_config (
  key text PRIMARY KEY,
  value integer NOT NULL
);
INSERT INTO points_config (key, value) VALUES ('register_bonus', 100), ('daily_login', 10)
  ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS drawings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '未命名作品',
  ggb_data text NOT NULL,
  thumb text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS drawings_user_idx ON drawings (user_id, updated_at DESC);

-- ── RPC 函数 ──

-- 幂等发放奖励:重复调用返回 0
CREATE OR REPLACE FUNCTION grant_once(p_user uuid, p_reason text, p_amount int, p_desc text)
RETURNS int AS $$
DECLARE v int;
BEGIN
  INSERT INTO points_ledger (user_id, amount, reason, day, description)
  VALUES (p_user, p_amount, p_reason, CURRENT_DATE, p_desc)
  -- points_earn_unique 是部分唯一索引(WHERE reason IN ...),PG 要求
  -- conflict target 带上相同谓词才能匹配,否则报
  -- "no unique or exclusion constraint matching the ON CONFLICT specification"
  ON CONFLICT (user_id, reason, day) WHERE reason IN ('register_bonus', 'daily_login') DO NOTHING
  RETURNING amount INTO v;
  IF v IS NULL THEN RETURN 0; END IF;
  RETURN p_amount;
END;
$$ LANGUAGE plpgsql;

-- 原子扣减(余额不足 spent=false)
CREATE OR REPLACE FUNCTION spend_points(p_user uuid, p_amount int, p_desc text)
RETURNS TABLE(balance int, spent boolean) AS $$
DECLARE b int;
BEGIN
  SELECT coalesce(sum(amount), 0)::int INTO b FROM points_ledger WHERE user_id = p_user;
  IF b < p_amount THEN
    RETURN QUERY SELECT b, false;
    RETURN;
  END IF;
  INSERT INTO points_ledger (user_id, amount, reason, day, description)
  VALUES (p_user, -p_amount, 'draw_spend', CURRENT_DATE, p_desc);
  b := b - p_amount;
  RETURN QUERY SELECT b, true;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION user_balance(p_user uuid)
RETURNS int AS $$
  SELECT coalesce(sum(amount), 0)::int FROM points_ledger WHERE user_id = p_user;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION public_user_count()
RETURNS int AS $$
  SELECT count(*)::int FROM users;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION admin_stats(p_day date)
RETURNS json AS $$
  SELECT json_build_object(
    'totalUsers', (SELECT count(*) FROM users),
    'todaySpends', (SELECT count(*) FROM points_ledger WHERE reason = 'draw_spend' AND day = p_day),
    'todayActiveUsers', (SELECT count(DISTINCT user_id) FROM points_ledger WHERE reason = 'draw_spend' AND day = p_day)
  );
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION draw_stats(p_day date)
RETURNS json AS $$
  SELECT json_build_object(
    'draws', (SELECT count(*) FROM points_ledger WHERE reason = 'draw_spend' AND day = p_day),
    'activeUsers', (SELECT count(DISTINCT user_id) FROM points_ledger WHERE reason = 'draw_spend' AND day = p_day)
  );
$$ LANGUAGE sql;
