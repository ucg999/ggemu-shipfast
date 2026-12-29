-- Apply before the site release, then refresh supabase-msaiche-wallet-rpc.sql.
BEGIN;
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS is_vip smallint NOT NULL DEFAULT 0 CHECK (is_vip IN (0,1));
-- NULL deadline means no time limit. Retain the first grant receipt across retries.
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS vip_month_started_ms bigint;
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS vip_until_ms bigint;
CREATE INDEX IF NOT EXISTS members_vip_deadline_idx ON public.members(vip_until_ms)
  WHERE is_vip=1 AND vip_until_ms IS NOT NULL;
ALTER TABLE public.member_daily_transfers ADD COLUMN IF NOT EXISTS vip_to_member bigint NOT NULL DEFAULT 0 CHECK (vip_to_member >= 0);
ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_coin_balance_check,
  ADD CONSTRAINT members_coin_balance_check CHECK (coin_balance BETWEEN 0 AND 9999999);
ALTER TABLE public.member_coin_transactions
  DROP CONSTRAINT IF EXISTS member_coin_transactions_balance_after_check,
  ADD CONSTRAINT member_coin_transactions_balance_after_check CHECK (balance_after BETWEEN 0 AND 9999999);

-- Downgrades preserve the previous balance. Until it drops below the ordinary
-- ceiling, only spending and balance-neutral updates can succeed.
CREATE OR REPLACE FUNCTION public.check_member_coin_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.is_vip = 0 AND NEW.coin_balance > 999999 AND
     (TG_OP = 'INSERT' OR NEW.coin_balance > OLD.coin_balance) THEN
    RAISE EXCEPTION '会员币余额空间不足' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS member_coin_limit ON public.members;
CREATE TRIGGER member_coin_limit BEFORE INSERT OR UPDATE OF coin_balance, is_vip
  ON public.members FOR EACH ROW EXECUTE FUNCTION public.check_member_coin_limit();
COMMIT;

-- 仅由管理员按玩家 ID 单独执行，先核对昵称。开通用 1，取消用 0。
-- SELECT player_number, display_name, is_vip FROM public.members WHERE player_number = :player_id;
-- UPDATE public.members SET is_vip = 1, vip_until_ms = NULL, updated_at = CURRENT_TIMESTAMP
-- WHERE player_number = :player_id RETURNING player_number, display_name, is_vip;
-- UPDATE public.members SET is_vip = 0, vip_until_ms = NULL, updated_at = CURRENT_TIMESTAMP
-- WHERE player_number = :player_id RETURNING player_number, display_name, is_vip;
