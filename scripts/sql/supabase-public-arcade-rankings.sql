BEGIN;
CREATE OR REPLACE FUNCTION public.ucg_public_arcade_ranking(requested_game text, requested_board text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE result_scores jsonb; result_times jsonb; score_prefix text;
BEGIN
  IF requested_game IS NULL OR requested_board IS NULL OR requested_game NOT IN ('tarzanc','ougonhaib1','tswxp','klxyj104cn','sdmg2p','chessc2','xypmd','jbell','mahjongways','emojiriches','wlcc','wildbandito','mgdh','lthyp')
    OR requested_board NOT IN ('scores-times','payout','time') THEN
    RAISE EXCEPTION 'Unsupported ranking selector';
  END IF;

  score_prefix := 'arcade:' || requested_game || ':' ||
    CASE WHEN requested_game IN ('tarzanc','ougonhaib1','wlcc') THEN 'wins-v1:member:%' ELSE 'member:%' END;

    SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO result_scores
    FROM (SELECT m.display_name AS name,p.best_score AS value
      FROM public.raiden_players p JOIN public.members m ON m.id=p.member_id
      WHERE p.actor_key LIKE score_prefix AND p.best_score>0
      ORDER BY p.best_score DESC,p.actor_key LIMIT 20) r;


    SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO result_times
    FROM (SELECT m.display_name AS name,p.total_ms AS value
      FROM public.raiden_players p JOIN public.members m ON m.id=p.member_id
      WHERE p.actor_key LIKE 'arcade:' || requested_game || ':member:%' AND p.total_ms>0
      ORDER BY p.total_ms DESC,p.actor_key LIMIT 20) r;

  RETURN jsonb_build_object('scores',result_scores,'times',result_times);
END $;
REVOKE ALL ON FUNCTION public.ucg_public_arcade_ranking(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ucg_public_arcade_ranking(text,text) TO anon, authenticated;
COMMIT;
