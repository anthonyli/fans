-- A receipt is a lookup key, never the barcode printed on a card.
ALTER TABLE cards ADD COLUMN receipt TEXT CHECK(length(receipt)=20);
CREATE UNIQUE INDEX one_receipt ON cards(creator_id,receipt);
ALTER TABLE cards ADD COLUMN issued INTEGER NOT NULL DEFAULT 0 CHECK(issued IN (0,1));
-- Keep previously bound members safe even when moved back to review.
UPDATE cards SET issued=1
 WHERE status IN ('active','left','legacy') OR identity_key IS NOT NULL
 OR EXISTS(SELECT 1 FROM points p WHERE p.creator_id=cards.creator_id AND p.code=cards.code)
 OR EXISTS(SELECT 1 FROM payouts p WHERE p.creator_id=cards.creator_id AND p.code=cards.code)
 OR EXISTS(SELECT 1 FROM waivers w WHERE w.creator_id=cards.creator_id AND w.code=cards.code);

CREATE TABLE rejected_cards (
 creator_id TEXT NOT NULL REFERENCES creators(id),
 code TEXT NOT NULL,
 receipt TEXT,
 number INTEGER NOT NULL,
 platform TEXT, fan TEXT, channel TEXT, contact TEXT,
 kind TEXT NOT NULL, label TEXT, joined_at TEXT,
 rejected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(creator_id,code),
 UNIQUE(creator_id,receipt)
);
-- Legacy applicants could submit proofs before verification. Archive those too.
CREATE TABLE rejected_proofs AS SELECT * FROM proofs WHERE 0;
CREATE TRIGGER archive_card_rejection AFTER DELETE ON cards
WHEN OLD.issued=0 AND OLD.status IN ('pending','review') BEGIN
 INSERT INTO rejected_cards(creator_id,code,receipt,number,platform,fan,channel,contact,kind,label,joined_at)
 SELECT OLD.creator_id,OLD.code,OLD.receipt,OLD.number,OLD.platform,OLD.fan,OLD.channel,OLD.contact,
   COALESCE(i.kind,'public'),COALESCE(OLD.private_label,i.label,''),OLD.joined_at
 FROM (SELECT 1) LEFT JOIN invitations i ON i.creator_id=OLD.creator_id AND i.token=OLD.invite;
 INSERT INTO rejected_proofs SELECT * FROM proofs WHERE creator_id=OLD.creator_id AND code=OLD.code;
 DELETE FROM proofs WHERE creator_id=OLD.creator_id AND code=OLD.code;
 DELETE FROM invitations WHERE creator_id=OLD.creator_id AND token=OLD.invite;
 UPDATE creators SET revision=revision+1 WHERE id=OLD.creator_id;
END;
