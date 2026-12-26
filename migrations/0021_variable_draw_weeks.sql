-- Replace the fixed eight-week CHECKs. Copy the child table as well so its
-- foreign key always points to a populated parent, even with FK checks on.
DROP VIEW draw_summary;
DROP VIEW draw_pool;
DROP VIEW prize_accounts;
ALTER TABLE draw_rounds RENAME TO draw_rounds_v20;
ALTER TABLE draw_entries RENAME TO draw_entries_v20;

CREATE TABLE draw_rounds (
 creator_id TEXT NOT NULL REFERENCES creators(id),
 starts INTEGER NOT NULL CHECK(typeof(starts)='integer'),
 week INTEGER NOT NULL CHECK(typeof(week)='integer' AND week BETWEEN 1 AND weeks),
 budget INTEGER NOT NULL CHECK(typeof(budget)='integer' AND budget>=10),
 drawn INTEGER,
 draw_id TEXT UNIQUE,
 eligible INTEGER CHECK(eligible BETWEEN 0 AND 1000),
 closes INTEGER NOT NULL CHECK(typeof(closes)='integer'),
 draw_at INTEGER NOT NULL CHECK(typeof(draw_at)='integer'),
 funding INTEGER CHECK(funding IS NULL OR (week=1 AND typeof(funding)='integer' AND funding>=weeks*10)),
 weeks INTEGER NOT NULL DEFAULT 8 CHECK(typeof(weeks)='integer' AND weeks BETWEEN 1 AND 52),
 PRIMARY KEY(creator_id,starts),
 CHECK((closes=starts+600 AND draw_at=closes) OR
       ((starts-316800)%604800=0 AND closes=starts+518400 AND draw_at=starts+586800)),
 CHECK((drawn IS NULL AND draw_id IS NULL AND eligible IS NULL) OR
       (drawn IS NOT NULL AND drawn>=draw_at AND draw_id IS NOT NULL AND eligible IS NOT NULL))
);
INSERT INTO draw_rounds(creator_id,starts,week,budget,drawn,draw_id,eligible,closes,draw_at,funding,weeks)
 SELECT creator_id,starts,week,budget,drawn,draw_id,eligible,closes,draw_at,funding,8
 FROM draw_rounds_v20 ORDER BY rowid;

CREATE TABLE draw_entries (
 creator_id TEXT NOT NULL,
 starts INTEGER NOT NULL,
 code TEXT NOT NULL,
 joined INTEGER NOT NULL CHECK(typeof(joined)='integer' AND joined>=starts),
 amount INTEGER NOT NULL DEFAULT 0 CHECK(typeof(amount)='integer' AND amount>=0),
 best INTEGER NOT NULL DEFAULT 0 CHECK(best=0 OR (best=1 AND amount>0)),
 legacy_joined INTEGER,
 PRIMARY KEY(creator_id,starts,code),
 FOREIGN KEY(creator_id,starts) REFERENCES draw_rounds(creator_id,starts),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code)
);
INSERT INTO draw_entries(creator_id,starts,code,joined,amount,best,legacy_joined)
 SELECT creator_id,starts,code,joined,amount,best,legacy_joined FROM draw_entries_v20 ORDER BY rowid;
DROP TABLE draw_entries_v20;
DROP TABLE draw_rounds_v20;

CREATE TRIGGER check_draw_join BEFORE INSERT ON draw_entries
WHEN NEW.joined >= (SELECT closes FROM draw_rounds WHERE creator_id=NEW.creator_id AND starts=NEW.starts)
BEGIN
 SELECT RAISE(ABORT,'Draw registration closed');
END;
CREATE TRIGGER check_draw_join_update BEFORE UPDATE OF creator_id,starts,joined ON draw_entries
WHEN NEW.joined >= (SELECT closes FROM draw_rounds WHERE creator_id=NEW.creator_id AND starts=NEW.starts)
BEGIN
 SELECT RAISE(ABORT,'Draw registration closed');
END;
CREATE TRIGGER lock_draw_calendar BEFORE UPDATE OF starts,closes,draw_at,week,weeks ON draw_rounds
WHEN NEW.starts!=OLD.starts OR NEW.closes!=OLD.closes OR NEW.draw_at!=OLD.draw_at
 OR NEW.week!=OLD.week OR NEW.weeks!=OLD.weeks
BEGIN
 SELECT RAISE(ABORT,'Draw calendar locked');
END;
CREATE TRIGGER require_weekly_calendar BEFORE INSERT ON draw_rounds
WHEN NEW.drawn IS NULL AND NEW.closes=NEW.starts+600
BEGIN
 SELECT RAISE(ABORT,'Weekly calendar required');
END;

CREATE INDEX pending_rounds ON draw_rounds(creator_id,draw_at) WHERE drawn IS NULL;
CREATE UNIQUE INDEX best_packet ON draw_entries(creator_id,starts) WHERE best=1;
CREATE INDEX member_packets ON draw_entries(creator_id,code,starts);
CREATE INDEX awarded_packets ON draw_entries(creator_id,amount) WHERE amount>0;

CREATE VIEW draw_summary AS
 SELECT r.creator_id,r.starts,r.closes,r.draw_at,r.week,r.weeks,r.budget,r.drawn,r.eligible,
   count(e.code) AS joined,coalesce(sum(e.amount),0) AS paid,
   count(CASE WHEN e.amount>0 THEN 1 END) AS winners,
   max(CASE WHEN e.best=1 THEN c.number END) AS best
 FROM draw_rounds r LEFT JOIN draw_entries e USING(creator_id,starts)
 LEFT JOIN cards c ON c.creator_id=e.creator_id AND c.code=e.code
 GROUP BY r.creator_id,r.starts;

CREATE VIEW prize_accounts AS
 SELECT c.creator_id,c.code,c.status,
   coalesce((SELECT sum(e.amount) FROM draw_entries e WHERE e.creator_id=c.creator_id AND e.code=c.code),0)
   - coalesce((SELECT sum(a.amount) FROM prize_actions a WHERE a.creator_id=c.creator_id AND a.code=c.code AND a.state!='returned'),0) AS balance,
   coalesce((SELECT max(a.id) FROM prize_actions a WHERE a.creator_id=c.creator_id AND a.code=c.code),0) AS version
 FROM cards c;

CREATE VIEW draw_pool AS
 WITH amounts AS (
   SELECT c.id AS creator_id,
     coalesce((SELECT sum(p.reserve) FROM periods p WHERE p.creator_id=c.id),0) AS annual,
     coalesce((SELECT sum(a.auto_credit) FROM draw_ledger_years a WHERE a.creator_id=c.id),0)
      -coalesce((SELECT sum(p.auto_credit) FROM periods p WHERE p.creator_id=c.id),0) AS automatic,
     coalesce((SELECT sum(r.budget) FROM draw_rounds r WHERE r.creator_id=c.id AND r.drawn IS NULL),0) AS reserved,
     coalesce((SELECT sum(e.amount) FROM draw_entries e WHERE e.creator_id=c.id AND e.amount>0),0) AS paid
   FROM creators c
 )
 SELECT creator_id,annual,automatic,annual+automatic AS credited,reserved,paid,
   max(0,annual+automatic-reserved-paid) AS available,
   max(0,reserved+paid-annual-automatic) AS shortfall
 FROM amounts;
