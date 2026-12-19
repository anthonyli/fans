CREATE TABLE creators (id TEXT PRIMARY KEY NOT NULL);
INSERT INTO creators VALUES ('personal');
CREATE TABLE cards (
  creator_id TEXT NOT NULL REFERENCES creators(id),
  code TEXT NOT NULL CHECK(length(code)=16),
  number INTEGER NOT NULL CHECK(number BETWEEN 1 AND 1000),
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(creator_id, code),
  UNIQUE(creator_id, number)
);
