-- No invitation means the shared fan entry. Old single-use invitations retain
-- their original default tier and are not attributed to either new group.
ALTER TABLE invitations ADD COLUMN kind TEXT NOT NULL DEFAULT 'legacy'
 CHECK(kind IN ('legacy','contributor','colleague'));
ALTER TABLE invitations ADD COLUMN initial INTEGER NOT NULL DEFAULT 0
 CHECK(initial BETWEEN 0 AND 5);
ALTER TABLE invitations ADD COLUMN title TEXT NOT NULL DEFAULT ''
 CHECK(length(title)<=40);
