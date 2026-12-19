-- Additive upgrade: legacy cards lack proof of ownership. Retain their PINs
-- and numbers, but do not publish simulated balances or include them in payouts.
ALTER TABLE cards ADD COLUMN status TEXT NOT NULL DEFAULT 'legacy'
  CHECK(status IN ('legacy','pending','active','left','review'));
ALTER TABLE cards ADD COLUMN platform TEXT;
ALTER TABLE cards ADD COLUMN fan TEXT;
ALTER TABLE cards ADD COLUMN channel TEXT;
ALTER TABLE cards ADD COLUMN contact TEXT;
ALTER TABLE cards ADD COLUMN joined_at TEXT;
ALTER TABLE cards ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE cards ADD COLUMN initial INTEGER NOT NULL DEFAULT 0 CHECK(initial BETWEEN 0 AND 5);
ALTER TABLE cards ADD COLUMN invite TEXT;
CREATE UNIQUE INDEX one_account ON cards(creator_id,platform,fan COLLATE NOCASE);
CREATE UNIQUE INDEX one_claim ON cards(creator_id,invite);

CREATE TABLE invitations (
 creator_id TEXT NOT NULL REFERENCES creators(id),
 token TEXT NOT NULL,
 label TEXT NOT NULL,
 issued TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(creator_id,token)
);
CREATE TABLE points (
 creator_id TEXT NOT NULL,
 code TEXT NOT NULL,
 event TEXT NOT NULL,
 reason TEXT NOT NULL,
 score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 100000),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(creator_id,event),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code)
);
CREATE INDEX points_member ON points(creator_id,code);
CREATE TABLE waivers (
 creator_id TEXT NOT NULL,
 code TEXT NOT NULL,
 tier INTEGER NOT NULL,
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','returned')),
 comment TEXT,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided TEXT,
 request_id TEXT NOT NULL,
 PRIMARY KEY(creator_id,request_id),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code)
);
CREATE UNIQUE INDEX one_open_waiver ON waivers(creator_id,code,tier) WHERE state!='returned';

CREATE TABLE periods (
 creator_id TEXT NOT NULL REFERENCES creators(id),
 year INTEGER NOT NULL,
 income INTEGER NOT NULL CHECK(income>=0),
 bps INTEGER NOT NULL CHECK(bps BETWEEN 0 AND 10000),
 pool INTEGER NOT NULL CHECK(pool>0),
 units INTEGER NOT NULL CHECK(units>0),
 snapshot TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(creator_id,year)
);
CREATE TABLE payouts (
 creator_id TEXT NOT NULL,
 year INTEGER NOT NULL,
 code TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>=0),
 units INTEGER NOT NULL,
 basis TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'due' CHECK(state IN ('due','contacted','sent','confirmed')),
 sent_at TEXT,
 PRIMARY KEY(creator_id,year,code),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code),
 FOREIGN KEY(creator_id,year) REFERENCES periods(creator_id,year)
);
CREATE INDEX payouts_member ON payouts(creator_id,code,year);
