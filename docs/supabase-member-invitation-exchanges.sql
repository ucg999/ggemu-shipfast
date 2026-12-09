BEGIN;

CREATE TABLE IF NOT EXISTS public.member_invitation_code_pool (
  invitation_hash TEXT PRIMARY KEY,
  invitation_code TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS public.member_invitation_exchanges (
  request_hash TEXT PRIMARY KEY,
  invitation_hash TEXT NOT NULL UNIQUE,
  invitation_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'active')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invitation_hash) REFERENCES public.member_invitation_code_pool(invitation_hash)
);

ALTER TABLE public.member_invitation_exchanges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_invitation_exchanges FROM anon, authenticated;
ALTER TABLE public.member_invitation_code_pool ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_invitation_code_pool FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_member_invitation_exchange()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.member_invitation_code_pool
    WHERE invitation_hash = NEW.invitation_hash FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.member_auth_limits WHERE key = 'invite:' || NEW.invitation_hash)
    OR EXISTS (SELECT 1 FROM public.member_invitation_registrations WHERE invitation_hash = NEW.invitation_hash) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS member_invitation_exchange_unused ON public.member_invitation_exchanges;
CREATE TRIGGER member_invitation_exchange_unused BEFORE INSERT ON public.member_invitation_exchanges
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_invitation_exchange();

CREATE OR REPLACE FUNCTION public.guard_member_invitation_registration()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF left(NEW.key, 7) = 'invite:' THEN
    PERFORM 1 FROM public.member_invitation_code_pool
      WHERE invitation_hash = substring(NEW.key FROM 8) FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.member_invitation_exchanges
      WHERE invitation_hash = substring(NEW.key FROM 8) AND status = 'reserved') THEN
      RAISE EXCEPTION 'invitation_reserved';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS member_invitation_registration_not_reserved ON public.member_auth_limits;
CREATE TRIGGER member_invitation_registration_not_reserved BEFORE INSERT ON public.member_auth_limits
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_invitation_registration();

REVOKE ALL ON FUNCTION public.guard_member_invitation_exchange() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_member_invitation_registration() FROM PUBLIC, anon, authenticated;

COMMIT;
