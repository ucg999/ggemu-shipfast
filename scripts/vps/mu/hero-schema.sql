-- Apply once as database owner before serving /api/mu/heroes
BEGIN;
CREATE TABLE IF NOT EXISTS mu_hero_names (label TEXT PRIMARY KEY, owner TEXT NOT NULL, hero TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mu_hero_history (seat INTEGER PRIMARY KEY, owner TEXT NOT NULL, hero TEXT NOT NULL, cycle INTEGER NOT NULL, turn INTEGER NOT NULL, title TEXT NOT NULL, next_name TEXT NOT NULL, look TEXT NOT NULL, receipt TEXT NOT NULL, UNIQUE(owner,hero,cycle,turn));
COMMIT;
