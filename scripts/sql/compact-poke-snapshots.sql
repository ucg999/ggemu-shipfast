UPDATE poke_arena_operations
SET next_state_json = '{}'
WHERE (member_id, operation_id) IN (
  SELECT o.member_id, o.operation_id
  FROM poke_arena_operations o
  WHERE o.status IN ('done', 'failed') AND o.next_state_json <> '{}'
    AND NOT EXISTS (
      SELECT 1 FROM poke_arena_profiles p
      WHERE p.member_id = o.member_id AND p.busy_operation_id = o.operation_id
    )
  ORDER BY o.member_id, o.operation_id
  LIMIT 50
)
AND status IN ('done', 'failed')
AND NOT EXISTS (
  SELECT 1 FROM poke_arena_profiles p
  WHERE p.member_id = poke_arena_operations.member_id
    AND p.busy_operation_id = poke_arena_operations.operation_id
);
