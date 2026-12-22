-- Existing receipts and new receipts participate unless the owner opts out.
ALTER TABLE revenue ADD COLUMN dividend INTEGER NOT NULL DEFAULT 1 CHECK(dividend IN (0,1));
