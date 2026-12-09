BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE UNIQUE INDEX IF NOT EXISTS member_login_email_unique
  ON public.member_recovery_emails (lower(trim(email)))
  WHERE email IS NOT NULL AND trim(email) <> '';

CREATE TABLE IF NOT EXISTS public.member_avatars (
  member_id TEXT PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  png_base64 TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public.member_account_checkins (
  member_id TEXT NOT NULL, day TEXT NOT NULL, streak INTEGER NOT NULL, request_id TEXT NOT NULL,
  PRIMARY KEY (member_id, day), UNIQUE (member_id, request_id)
);
CREATE TABLE IF NOT EXISTS public.member_checkin_origins (member_id TEXT PRIMARY KEY);

ALTER TABLE public.member_avatars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_account_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_checkin_origins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_avatars, public.member_account_checkins, public.member_checkin_origins FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.member_avatars TO ggemu_vps;
GRANT SELECT, INSERT ON public.member_account_checkins, public.member_checkin_origins TO ggemu_vps;
CREATE POLICY member_avatars_backend ON public.member_avatars TO ggemu_vps USING (true) WITH CHECK (true);
CREATE POLICY member_checkins_backend ON public.member_account_checkins TO ggemu_vps USING (true) WITH CHECK (true);
CREATE POLICY member_checkin_origins_backend ON public.member_checkin_origins TO ggemu_vps USING (true) WITH CHECK (true);
COMMIT;
