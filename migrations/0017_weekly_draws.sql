-- UTC seconds. Scheduling reserves eight budgets in one INSERT. Final draws
-- consume only the packets awarded, even if the winner has yet to cash out.
CREATE TABLE draw_rounds (
 creator_id TEXT NOT NULL REFERENCES creators(id),
 starts INTEGER NOT NULL,
 week INTEGER NOT NULL CHECK(week BETWEEN 1 AND 8),
 budget INTEGER NOT NULL CHECK(typeof(budget)='integer' AND budget>=10),
 drawn INTEGER,
 draw_id TEXT UNIQUE,
 eligible INTEGER CHECK(eligible BETWEEN 0 AND 1000),
 PRIMARY KEY(creator_id,starts),
 CHECK((drawn IS NULL AND draw_id IS NULL AND eligible IS NULL) OR
       (drawn IS NOT NULL AND drawn>=starts+600 AND draw_id IS NOT NULL AND eligible IS NOT NULL))
);
CREATE INDEX pending_rounds ON draw_rounds(creator_id,starts) WHERE drawn IS NULL;
CREATE TABLE draw_entries (
 creator_id TEXT NOT NULL,
 starts INTEGER NOT NULL,
 code TEXT NOT NULL,
 joined INTEGER NOT NULL CHECK(joined>=starts AND joined<starts+600),
 amount INTEGER NOT NULL DEFAULT 0 CHECK(typeof(amount)='integer' AND amount>=0),
 best INTEGER NOT NULL DEFAULT 0 CHECK(best=0 OR (best=1 AND amount>0)),
 PRIMARY KEY(creator_id,starts,code),
 FOREIGN KEY(creator_id,starts) REFERENCES draw_rounds(creator_id,starts),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code)
);
CREATE UNIQUE INDEX best_packet ON draw_entries(creator_id,starts) WHERE best=1;
CREATE INDEX member_packets ON draw_entries(creator_id,code,starts);

CREATE VIEW draw_summary AS
 SELECT r.creator_id,r.starts,r.week,r.budget,r.drawn,r.eligible,
   count(e.code) AS joined,coalesce(sum(e.amount),0) AS paid,
   count(CASE WHEN e.amount>0 THEN 1 END) AS winners,
   max(CASE WHEN e.best=1 THEN c.number END) AS best
 FROM draw_rounds r LEFT JOIN draw_entries e USING(creator_id,starts)
 LEFT JOIN cards c ON c.creator_id=e.creator_id AND c.code=e.code
 GROUP BY r.creator_id,r.starts;

CREATE VIEW draw_pool AS
 SELECT c.id AS creator_id,
   coalesce((SELECT sum(reserve) FROM periods WHERE creator_id=c.id),0) AS credited,
   coalesce((SELECT sum(budget) FROM draw_rounds WHERE creator_id=c.id AND drawn IS NULL),0) AS reserved,
   coalesce((SELECT sum(amount) FROM draw_entries WHERE creator_id=c.id AND amount>0),0) AS paid
 FROM creators c;
CREATE INDEX awarded_packets ON draw_entries(creator_id,amount) WHERE amount>0;

-- Pending and approved requests hold the cash. A return makes it available again.
CREATE TABLE prize_actions (
 id INTEGER PRIMARY KEY,
 creator_id TEXT NOT NULL,
 code TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE,
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>0),
 state TEXT NOT NULL CHECK(state IN ('pending','approved','returned','sent','converted')),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided TEXT,
 sent_at TEXT,
 comment TEXT,
 CHECK(state!='converted' OR (amount%100=0 AND amount<=10000000)),
 CHECK(state!='returned' OR coalesce(trim(comment),'')!=''),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code)
);
CREATE INDEX prize_history ON prize_actions(creator_id,code,id);
CREATE VIEW prize_accounts AS
 SELECT c.creator_id,c.code,c.status,
   coalesce((SELECT sum(e.amount) FROM draw_entries e WHERE e.creator_id=c.creator_id AND e.code=c.code),0)
   - coalesce((SELECT sum(a.amount) FROM prize_actions a WHERE a.creator_id=c.creator_id AND a.code=c.code AND a.state!='returned'),0) AS balance,
   coalesce((SELECT max(a.id) FROM prize_actions a WHERE a.creator_id=c.creator_id AND a.code=c.code),0) AS version
 FROM cards c;
