-- Existing cards keep their status until the creator reviews them again.
ALTER TABLE cards ADD COLUMN identity_key TEXT
  CHECK(identity_key IS NULL OR length(trim(identity_key)) BETWEEN 1 AND 64);
CREATE UNIQUE INDEX one_identity ON cards(creator_id,identity_key COLLATE NOCASE);
CREATE UNIQUE INDEX one_contact ON cards(creator_id,channel,contact COLLATE NOCASE);
-- 0002 already ignores account case, but custom platform names can also differ in case.
DROP INDEX one_account;
CREATE UNIQUE INDEX one_account ON cards(creator_id,platform COLLATE NOCASE,fan COLLATE NOCASE);

CREATE TRIGGER require_identity BEFORE UPDATE OF status,identity_key ON cards
WHEN NEW.status='active' AND NEW.identity_key IS NULL
BEGIN
 SELECT RAISE(ABORT,'Missing member identity');
END;
