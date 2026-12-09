CREATE INDEX IF NOT EXISTS idx_wanted_fair_members_rank ON wanted_weekly_fair_time(period_key, weighted_minutes DESC, updated_at ASC) WHERE member_id IS NOT NULL AND weighted_minutes > 0;
CREATE INDEX IF NOT EXISTS idx_wanted_online_members_rank ON wanted_weekly_online_time(period_key, seconds DESC, updated_at ASC) WHERE member_id IS NOT NULL AND seconds > 0;
CREATE INDEX IF NOT EXISTS idx_wanted_submission_participant ON wanted_playtime_submissions(participant_key);
