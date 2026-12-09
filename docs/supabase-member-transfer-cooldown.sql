BEGIN;

CREATE TABLE IF NOT EXISTS public.member_browser_coin_transfer_cooldowns (
  member_id TEXT NOT NULL PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  next_transfer_at_ms BIGINT NOT NULL CHECK (next_transfer_at_ms >= 0)
);

ALTER TABLE public.member_browser_coin_transfer_cooldowns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_browser_coin_transfer_cooldowns FROM anon, authenticated;

INSERT INTO public.member_browser_coin_transfer_cooldowns (member_id, next_transfer_at_ms)
SELECT member_id,
  (EXTRACT(EPOCH FROM (MAX(updated_at)::timestamp AT TIME ZONE 'UTC')) * 1000)::bigint + 43200000
FROM public.member_daily_transfers
GROUP BY member_id
ON CONFLICT (member_id) DO UPDATE SET next_transfer_at_ms = GREATEST(
  member_browser_coin_transfer_cooldowns.next_transfer_at_ms, excluded.next_transfer_at_ms
);

ALTER TABLE public.member_daily_transfers
  DROP CONSTRAINT IF EXISTS member_daily_transfers_browser_to_member_check,
  ADD CONSTRAINT member_daily_transfers_browser_to_member_check CHECK (browser_to_member >= 0);

COMMIT;
