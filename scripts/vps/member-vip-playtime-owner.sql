-- Apply once before enabling double playtime. Keep expired periods for delayed uploads.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.member_playtime_totals ADD COLUMN IF NOT EXISTS vip_bonus_ms BIGINT NOT NULL DEFAULT 0 CHECK (vip_bonus_ms >= 0);
CREATE TABLE IF NOT EXISTS public.member_vip_playtime_periods (
  member_id TEXT NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  start_ms BIGINT NOT NULL, end_ms BIGINT CHECK (end_ms >= start_ms),
  PRIMARY KEY (member_id, start_ms)
);
ALTER TABLE public.member_vip_playtime_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_vip_playtime_periods FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.member_vip_playtime_periods TO ggemu_vps;
DROP POLICY IF EXISTS vip_playtime_backend ON public.member_vip_playtime_periods;
CREATE POLICY vip_playtime_backend ON public.member_vip_playtime_periods TO ggemu_vps
  USING (true) WITH CHECK (true);

-- Cover manual changes, monthly grants and expiry in the same transaction as the account.
CREATE OR REPLACE FUNCTION public.track_vip_playtime() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  at_ms bigint := floor(extract(epoch FROM clock_timestamp()) * 1000);
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.is_vip = NEW.is_vip AND
     OLD.vip_until_ms IS NOT DISTINCT FROM NEW.vip_until_ms THEN
    RETURN NEW;
  END IF;
  UPDATE public.member_vip_playtime_periods SET end_ms = at_ms
    WHERE member_id = NEW.id AND (end_ms IS NULL OR end_ms > at_ms);
  IF NEW.is_vip = 1 AND (NEW.vip_until_ms IS NULL OR NEW.vip_until_ms > at_ms) THEN
    INSERT INTO public.member_vip_playtime_periods(member_id,start_ms,end_ms)
      VALUES (NEW.id,at_ms,NEW.vip_until_ms)
      ON CONFLICT (member_id,start_ms) DO UPDATE SET end_ms = excluded.end_ms;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vip_playtime_change ON public.members;
CREATE TRIGGER vip_playtime_change AFTER INSERT OR UPDATE OF is_vip,vip_until_ms
  ON public.members FOR EACH ROW EXECUTE FUNCTION public.track_vip_playtime();

-- Existing VIPs start at rollout. Never multiply old playtime or reset a live period on retry.
WITH rollout AS (SELECT floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint AS ms)
INSERT INTO public.member_vip_playtime_periods(member_id,start_ms,end_ms)
  SELECT m.id, rollout.ms, m.vip_until_ms FROM public.members m CROSS JOIN rollout
  WHERE m.is_vip = 1 AND (m.vip_until_ms IS NULL OR m.vip_until_ms > rollout.ms)
    AND NOT EXISTS (SELECT 1 FROM public.member_vip_playtime_periods p
      WHERE p.member_id = m.id AND (p.end_ms IS NULL OR p.end_ms > rollout.ms));
COMMIT;
