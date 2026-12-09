BEGIN;

CREATE TABLE IF NOT EXISTS public.member_account_reclamations (
  username TEXT PRIMARY KEY,
  member_id TEXT NOT NULL UNIQUE,
  player_number INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason = 'inactive_one_month'),
  reclaimed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.member_account_reclamations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_account_reclamations FROM anon, authenticated;

COMMIT;
