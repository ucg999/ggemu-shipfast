BEGIN;
CREATE TABLE IF NOT EXISTS public.member_playtime_totals (
  member_id TEXT PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0)
);
CREATE TABLE IF NOT EXISTS public.member_playtime_intervals (
  member_id TEXT NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  start_ms BIGINT NOT NULL,
  end_ms BIGINT NOT NULL CHECK(end_ms > start_ms),
  PRIMARY KEY(member_id,start_ms)
);
CREATE INDEX IF NOT EXISTS idx_member_playtime_end ON public.member_playtime_intervals(member_id,end_ms);
ALTER TABLE public.member_playtime_totals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_playtime_intervals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_playtime_totals, public.member_playtime_intervals FROM anon, authenticated;
COMMIT;
