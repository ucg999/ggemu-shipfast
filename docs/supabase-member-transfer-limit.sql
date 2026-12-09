BEGIN;

ALTER TABLE public.member_daily_transfers
  DROP CONSTRAINT IF EXISTS member_daily_transfers_browser_to_member_check;
ALTER TABLE public.member_daily_transfers
  ADD CONSTRAINT member_daily_transfers_browser_to_member_check
  CHECK (browser_to_member BETWEEN 0 AND 9999);

COMMIT;
