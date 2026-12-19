ALTER TABLE creators ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER member_added AFTER INSERT ON cards BEGIN
 UPDATE creators SET revision=revision+1 WHERE id=new.creator_id;
END;
CREATE TRIGGER member_updated AFTER UPDATE OF status,initial,title ON cards BEGIN
 UPDATE creators SET revision=revision+1 WHERE id=new.creator_id;
END;
CREATE TRIGGER score_added AFTER INSERT ON points BEGIN
 UPDATE creators SET revision=revision+1 WHERE id=new.creator_id;
END;
CREATE TRIGGER waiver_updated AFTER UPDATE OF state ON waivers BEGIN
 UPDATE creators SET revision=revision+1 WHERE id=new.creator_id;
END;
