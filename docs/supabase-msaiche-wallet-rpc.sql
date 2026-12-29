BEGIN;

CREATE OR REPLACE FUNCTION public.msaiche_wallet_v1(
  p_session text, p_action text, p_member text DEFAULT NULL,
  p_request text DEFAULT NULL, p_count integer DEFAULT NULL, p_tickets text[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  account_id public.members.id%TYPE;
  nickname text;
  balance bigint;
  vip smallint;
  amount integer;
  ledger_key text;
  prior public.member_coin_transactions%ROWTYPE;
  ticket_keys text[];
  matched integer;
BEGIN
  IF p_session IS NULL OR p_session !~ '^[a-f0-9]{64}$' THEN
    RETURN jsonb_build_object('member', NULL);
  END IF;
  IF p_action = 'balance' THEN
    SELECT m.id, m.display_name, m.coin_balance, m.is_vip INTO account_id, nickname, balance, vip
    FROM public.members m JOIN public.member_sessions s ON s.member_id = m.id
    WHERE s.id = p_session AND s.expires_at > CURRENT_TIMESTAMP;
    IF NOT FOUND THEN RETURN jsonb_build_object('member', NULL); END IF;
    RETURN jsonb_build_object('member', jsonb_build_object('id', account_id, 'displayName', nickname, 'coinBalance', balance, 'isVip', vip = 1));
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('deposit', 'cashout') OR p_request IS NULL OR p_request !~ '^[a-f0-9-]{36}$' THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = '请求标识无效';
  END IF;
  SELECT m.id, m.coin_balance, m.is_vip INTO account_id, balance, vip
  FROM public.members m JOIN public.member_sessions s ON s.member_id = m.id
  WHERE s.id = p_session AND s.expires_at > CURRENT_TIMESTAMP FOR UPDATE OF m;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT401' USING MESSAGE = '请先登录账号'; END IF;
  IF account_id::text IS DISTINCT FROM p_member THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = '账号已切换，请恢复原账号后重试';
  END IF;

  IF p_action = 'deposit' THEN
    p_count := coalesce(p_count, 999);
    IF p_count NOT BETWEEN 1 AND 999 THEN RAISE SQLSTATE 'PT409' USING MESSAGE = '投币档位无效'; END IF;
    ledger_key := 'msaiche:deposit:' || p_request;
    SELECT * INTO prior FROM public.member_coin_transactions
    WHERE member_id = account_id AND idempotency_key = ledger_key;
    IF FOUND THEN
      IF prior.reason <> 'msaiche_deposit' THEN RAISE SQLSTATE 'PT409' USING MESSAGE = '投币记录已结清'; END IF;
      RETURN jsonb_build_object('receipt', p_request, 'amount', -prior.amount, 'balance', balance, 'duplicate', true);
    END IF;
    IF balance < 1 THEN RAISE SQLSTATE 'PT409' USING MESSAGE = '游戏币不足'; END IF;
    amount := least(p_count, balance);
    balance := balance - amount;
    UPDATE public.members SET coin_balance = balance WHERE id = account_id;
    INSERT INTO public.member_coin_transactions(member_id, amount, balance_after, reason, idempotency_key)
    VALUES (account_id, -amount, balance, 'msaiche_deposit', ledger_key);
    RETURN jsonb_build_object('receipt', p_request, 'amount', amount, 'balance', balance, 'duplicate', false);
  END IF;

  IF p_count IS NULL OR p_count NOT BETWEEN 0 AND 65535 OR p_tickets IS NULL
    OR cardinality(p_tickets) NOT BETWEEN 1 AND 256
    OR EXISTS (SELECT 1 FROM unnest(p_tickets) AS t(id) WHERE id IS NULL OR id !~ '^[a-f0-9-]{36}$')
    OR (SELECT count(DISTINCT id) FROM unnest(p_tickets) AS t(id)) <> cardinality(p_tickets) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = '退币数据无效';
  END IF;
  ledger_key := 'msaiche:return:' || p_request;
  SELECT * INTO prior FROM public.member_coin_transactions
  WHERE member_id = account_id AND idempotency_key = ledger_key;
  IF FOUND THEN
    RETURN jsonb_build_object('amount', prior.amount, 'balance', balance, 'duplicate', true);
  END IF;
  SELECT array_agg('msaiche:deposit:' || id) INTO ticket_keys FROM unnest(p_tickets) AS t(id);
  SELECT count(*) INTO matched FROM public.member_coin_transactions AS ledger
  WHERE member_id = account_id AND reason IN ('msaiche_deposit', 'msaiche_reserved')
    AND ledger.amount < 0 AND idempotency_key = ANY(ticket_keys);
  IF matched <> cardinality(ticket_keys) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = '投币记录不匹配或已退币';
  END IF;
  balance := balance + p_count;
  IF balance > (CASE WHEN vip = 1 THEN 9999999 ELSE 999999 END) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = '账号游戏币空间不足，请先使用游戏币后再重试';
  END IF;
  UPDATE public.members SET coin_balance = balance WHERE id = account_id;
  INSERT INTO public.member_coin_transactions(member_id, amount, balance_after, reason, idempotency_key)
  VALUES (account_id, p_count, balance, 'msaiche_return', ledger_key);
  UPDATE public.member_coin_transactions SET reason = 'msaiche_deposit_returned'
  WHERE member_id = account_id AND idempotency_key = ANY(ticket_keys);
  RETURN jsonb_build_object('amount', p_count, 'balance', balance, 'duplicate', false);
END;
$$;

REVOKE ALL ON FUNCTION public.msaiche_wallet_v1(text,text,text,text,integer,text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.msaiche_wallet_v1(text,text,text,text,integer,text[]) TO service_role;
COMMIT;
