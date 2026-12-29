import { MEMBER_PLAYTIME_SCHEMA } from '../src/lib/member-playtime.server.ts'

// Local SQLite previews support the manual on/off switch. The production trigger
// additionally handles monthly deadlines (member-vip-playtime-owner.sql).
export function setupPreviewVipPlaytime(db) {
  for (const sql of MEMBER_PLAYTIME_SCHEMA) db.exec(sql)
  if (!db.prepare('PRAGMA table_info(member_playtime_totals)').all().some(row => row.name === 'vip_bonus_ms'))
    db.exec('ALTER TABLE member_playtime_totals ADD COLUMN vip_bonus_ms INTEGER NOT NULL DEFAULT 0')
  const now = "CAST(unixepoch('subsec') * 1000 AS INTEGER)"
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS vip_playtime_change AFTER UPDATE OF is_vip ON members
    WHEN NEW.is_vip <> OLD.is_vip BEGIN
      UPDATE member_vip_playtime_periods SET end_ms=${now}
        WHERE member_id=NEW.id AND end_ms IS NULL;
      INSERT INTO member_vip_playtime_periods(member_id,start_ms)
        SELECT NEW.id,${now} WHERE NEW.is_vip=1
        ON CONFLICT(member_id,start_ms) DO UPDATE SET end_ms=NULL;
    END;
    CREATE TRIGGER IF NOT EXISTS vip_playtime_insert AFTER INSERT ON members
    WHEN NEW.is_vip=1 BEGIN
      INSERT INTO member_vip_playtime_periods(member_id,start_ms) VALUES(NEW.id,${now});
    END;
    INSERT INTO member_vip_playtime_periods(member_id,start_ms)
      SELECT id,${now} FROM members m WHERE is_vip=1 AND NOT EXISTS
        (SELECT 1 FROM member_vip_playtime_periods p WHERE p.member_id=m.id AND end_ms IS NULL);
  `)
}
