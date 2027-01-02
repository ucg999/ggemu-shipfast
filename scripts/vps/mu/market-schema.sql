BEGIN;
CREATE TABLE IF NOT EXISTS mu_market (id TEXT PRIMARY KEY, seller TEXT NOT NULL, hero TEXT NOT NULL, title TEXT NOT NULL, actor TEXT NOT NULL, item TEXT NOT NULL, serial TEXT NOT NULL, currency TEXT NOT NULL, price INTEGER NOT NULL, created BIGINT NOT NULL, expires BIGINT NOT NULL, state TEXT NOT NULL, buyer TEXT, purchase TEXT UNIQUE, recipient TEXT);
CREATE INDEX IF NOT EXISTS mu_market_open ON mu_market(state,expires,seller);
CREATE INDEX IF NOT EXISTS mu_market_serial ON mu_market(seller,serial);
CREATE TABLE IF NOT EXISTS mu_market_mail (id TEXT PRIMARY KEY, owner TEXT NOT NULL, hero TEXT NOT NULL, item TEXT, currency TEXT, amount INTEGER NOT NULL, reason TEXT NOT NULL, created BIGINT NOT NULL, claim TEXT, delivered INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS mu_market_inbox ON mu_market_mail(owner,hero,delivered,created);
CREATE INDEX IF NOT EXISTS mu_market_pending ON mu_market(buyer,state);
COMMIT;
