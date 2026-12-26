-- 0018 left the old ten-minute windows in place. Move every *undrawn*
-- one to the Monday of its original Beijing week. Keep completed draws,
-- budgets, week numbers and each member's single entry intact.
CREATE TABLE calendar_moves (
 creator_id TEXT NOT NULL, old_start INTEGER NOT NULL, monday INTEGER NOT NULL,
 PRIMARY KEY(creator_id,old_start)
);
INSERT INTO calendar_moves
 SELECT creator_id,starts,starts-(starts-316800)%604800
 FROM draw_rounds WHERE drawn IS NULL AND closes=starts+600;

-- The round key is also the foreign key on entries. Update the pair in
-- the same migration before enforcing the lock again.
PRAGMA defer_foreign_keys=ON;
DROP TRIGGER lock_draw_calendar;
ALTER TABLE draw_entries ADD COLUMN legacy_joined INTEGER;
UPDATE draw_rounds AS r SET starts=m.monday,closes=m.monday+518400,draw_at=m.monday+586800
 FROM calendar_moves AS m WHERE r.creator_id=m.creator_id AND r.starts=m.old_start;

-- An old Sunday signup would fall outside the new window. Carry it over at
-- the cutoff while retaining its actual timestamp for reconciliation.
UPDATE draw_entries AS e SET starts=m.monday,
 legacy_joined=CASE WHEN e.joined>=m.monday+518400 THEN e.joined END,
 joined=min(e.joined,m.monday+518399)
 FROM calendar_moves AS m WHERE e.creator_id=m.creator_id AND e.starts=m.old_start;
DROP TABLE calendar_moves;
CREATE TRIGGER lock_draw_calendar BEFORE UPDATE OF starts,closes,draw_at ON draw_rounds
WHEN NEW.starts!=OLD.starts OR NEW.closes!=OLD.closes OR NEW.draw_at!=OLD.draw_at
BEGIN
 SELECT RAISE(ABORT,'Draw calendar locked');
END;
CREATE TRIGGER require_weekly_calendar BEFORE INSERT ON draw_rounds
WHEN NEW.drawn IS NULL AND NEW.closes=NEW.starts+600
BEGIN
 SELECT RAISE(ABORT,'Weekly calendar required');
END;
