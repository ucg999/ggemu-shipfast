-- Run as the Supabase project owner when publishing member avatars.
BEGIN;
CREATE TABLE IF NOT EXISTS public.member_avatars (
  member_id TEXT PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  png_base64 TEXT NOT NULL
);
ALTER TABLE public.member_avatars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_avatars FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.member_avatars TO ggemu_vps;
DROP POLICY IF EXISTS member_avatars_backend ON public.member_avatars;
CREATE POLICY member_avatars_backend ON public.member_avatars TO ggemu_vps
USING (true) WITH CHECK (true);
COMMIT;
