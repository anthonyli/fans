-- One invitation occupies one seat, including after the card is claimed.
CREATE TABLE invite_limits (
 creator_id TEXT PRIMARY KEY REFERENCES creators(id),
 seats INTEGER NOT NULL CHECK(typeof(seats)='integer' AND seats BETWEEN 0 AND 1000)
);
CREATE VIEW invitation_capacity AS
SELECT c.id AS creator_id,coalesce(l.seats,30) AS seats,
 (SELECT count(*) FROM invitations i WHERE i.creator_id=c.id) AS issued,
 (SELECT count(*) FROM cards k WHERE k.creator_id=c.id AND k.invite IS NULL) AS ordinary
FROM creators c LEFT JOIN invite_limits l ON l.creator_id=c.id;
-- Preserve all invitations issued before limits existed.
INSERT INTO invite_limits SELECT creator_id,min(issued,1000) FROM invitation_capacity WHERE issued>30;
