BEGIN;

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_coin_balance_check,
  ADD CONSTRAINT members_coin_balance_check CHECK (coin_balance BETWEEN 0 AND 999999);

ALTER TABLE public.member_coin_transactions
  DROP CONSTRAINT IF EXISTS member_coin_transactions_balance_after_check,
  ADD CONSTRAINT member_coin_transactions_balance_after_check CHECK (balance_after BETWEEN 0 AND 999999);

COMMIT;
