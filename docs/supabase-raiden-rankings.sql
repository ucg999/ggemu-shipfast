BEGIN;
CREATE TABLE IF NOT EXISTS public.raiden_players(actor_key TEXT PRIMARY KEY, member_id TEXT REFERENCES public.members(id) ON DELETE CASCADE, display_name TEXT NOT NULL, best_score INTEGER NOT NULL DEFAULT 0, total_ms BIGINT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS public.raiden_devices(actor_key TEXT NOT NULL REFERENCES public.raiden_players(actor_key) ON DELETE CASCADE, device TEXT NOT NULL, elapsed_ms BIGINT NOT NULL DEFAULT 0, PRIMARY KEY(actor_key,device));
CREATE INDEX IF NOT EXISTS idx_raiden_best ON public.raiden_players(best_score DESC,actor_key);
CREATE INDEX IF NOT EXISTS idx_raiden_time ON public.raiden_players(total_ms DESC,actor_key);
ALTER TABLE public.raiden_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raiden_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raiden_players,public.raiden_devices FROM anon,authenticated;
COMMIT;
