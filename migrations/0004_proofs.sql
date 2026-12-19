-- Images are private, compressed JPEGs. Only fetch the payload for an individual review.
CREATE TABLE proofs (
 creator_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 code TEXT NOT NULL,
 description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 400),
 images TEXT NOT NULL CHECK(length(images)<=920000),
 fingerprint TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','returned')),
 score INTEGER CHECK(score BETWEEN 1 AND 100000),
 comment TEXT,
 decided TEXT,
 PRIMARY KEY(creator_id,request_id),
 FOREIGN KEY(creator_id,code) REFERENCES cards(creator_id,code),
 CHECK ((state='approved')=(score IS NOT NULL))
);
CREATE INDEX proof_member ON proofs(creator_id,code,created);
CREATE UNIQUE INDEX proof_once ON proofs(creator_id,code,fingerprint) WHERE state!='returned';
-- An approval and the corresponding ledger entry succeed or fail together.
-- Restoring a backup INSERTs both tables and does not award points again.
CREATE TRIGGER proof_approved AFTER UPDATE OF state ON proofs
WHEN old.state='pending' AND new.state='approved' BEGIN
 INSERT INTO points(creator_id,code,event,reason,score)
 VALUES(new.creator_id,new.code,'proof:'||new.request_id,substr(new.description,1,120),new.score);
END;
