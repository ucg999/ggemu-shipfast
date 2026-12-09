CREATE INDEX IF NOT EXISTS idx_poke_snapshot_cleanup
ON poke_arena_operations(member_id, operation_id)
WHERE status IN ('done', 'failed') AND next_state_json <> '{}';
