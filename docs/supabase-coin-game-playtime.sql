-- Apply with the existing administrative member-database connection before release.
-- This starts independent coin-game totals; it never copies global or wanted time.
BEGIN;
CREATE TABLE IF NOT EXISTS public.coin_game_playtime_totals (
  member_id TEXT PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0)
);
CREATE TABLE IF NOT EXISTS public.coin_game_playtime_intervals (
  member_id TEXT NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  start_ms BIGINT NOT NULL,
  end_ms BIGINT NOT NULL CHECK(end_ms > start_ms),
  PRIMARY KEY(member_id,start_ms)
);
CREATE TABLE IF NOT EXISTS public.coin_game_playtime_daily (
  member_id TEXT NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  day_key TEXT NOT NULL,
  total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0),
  PRIMARY KEY(member_id,day_key)
);
CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_end ON public.coin_game_playtime_intervals(member_id,end_ms);
CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_total ON public.coin_game_playtime_totals(total_ms DESC,member_id);
CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_daily ON public.coin_game_playtime_daily(day_key,total_ms DESC,member_id);
CREATE TABLE IF NOT EXISTS public.coin_game_playtime_settlements (
  day_key TEXT PRIMARY KEY,
  member_id TEXT,
  display_name TEXT,
  player_number BIGINT,
  total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0),
  coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
  settled_ms BIGINT NOT NULL,
  paid_ms BIGINT
);
CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_unpaid ON public.coin_game_playtime_settlements(paid_ms,day_key);
ALTER TABLE public.coin_game_playtime_totals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_game_playtime_intervals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_game_playtime_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_game_playtime_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coin_game_playtime_totals, public.coin_game_playtime_intervals, public.coin_game_playtime_daily, public.coin_game_playtime_settlements FROM anon, authenticated;
COMMIT;
