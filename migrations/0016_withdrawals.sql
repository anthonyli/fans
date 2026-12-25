-- A request refers to the locked bill. Its amount and transfer status stay on payouts.
CREATE TABLE withdrawals (
 id INTEGER PRIMARY KEY,
 creator_id TEXT NOT NULL,
 year INTEGER NOT NULL,
 code TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','returned')),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided TEXT,
 comment TEXT,
 FOREIGN KEY(creator_id,year,code) REFERENCES payouts(creator_id,year,code)
);
CREATE UNIQUE INDEX one_open_withdrawal ON withdrawals(creator_id,year,code) WHERE state!='returned';
CREATE INDEX withdrawal_history ON withdrawals(creator_id,year,code,id DESC);
