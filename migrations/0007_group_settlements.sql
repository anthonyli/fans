-- NULL marks a historical, unsplit bill. Never reclassify a paid bill.
ALTER TABLE periods ADD COLUMN invite_bps INTEGER CHECK(invite_bps BETWEEN 0 AND 10000);
ALTER TABLE periods ADD COLUMN invite_pool INTEGER CHECK(invite_pool BETWEEN 0 AND pool);
ALTER TABLE periods ADD COLUMN invite_units INTEGER CHECK(invite_units BETWEEN 0 AND units);
ALTER TABLE payouts ADD COLUMN audience TEXT CHECK(audience IN ('invited','public'));
