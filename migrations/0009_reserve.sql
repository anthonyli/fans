-- Closed periods are the only prize-pool credits. NULL = pre-reserve history.
ALTER TABLE periods ADD COLUMN reserve INTEGER CHECK(reserve BETWEEN 0 AND pool);
ALTER TABLE periods ADD COLUMN seat_limit INTEGER CHECK(seat_limit BETWEEN 0 AND 1000);
ALTER TABLE payouts ADD COLUMN base_amount INTEGER CHECK(base_amount>=0);
ALTER TABLE payouts ADD COLUMN honor_amount INTEGER CHECK(honor_amount>=0);
ALTER TABLE payouts ADD COLUMN seat_amount INTEGER CHECK(seat_amount>=0);
CREATE TRIGGER seats_created AFTER INSERT ON invite_limits BEGIN
 UPDATE creators SET revision=revision+1 WHERE id=new.creator_id;
END;
CREATE TRIGGER seats_changed AFTER UPDATE OF seats ON invite_limits BEGIN
 UPDATE creators SET revision=revision+1 WHERE id=new.creator_id;
END;
