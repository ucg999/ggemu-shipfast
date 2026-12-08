
      CREATE TABLE IF NOT EXISTS site_visitor_daily (
        visitor_key TEXT NOT NULL,
        visit_date TEXT NOT NULL,
        first_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (visitor_key, visit_date)
      )
    ;

      CREATE INDEX IF NOT EXISTS site_visitor_daily_last_seen_idx
      ON site_visitor_daily (last_seen_at)
    ;
CREATE INDEX IF NOT EXISTS idx_site_visitor_date ON site_visitor_daily(visit_date);
