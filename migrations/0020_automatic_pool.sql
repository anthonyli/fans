-- Each creator's annual receipts less refunds, using the same event days as
-- the ledger. Truncate once per year in cents: floor(floor(net*30%)*20%)
-- equals floor(net*6%) for positive amounts. Refunds use the opposite sign.
CREATE VIEW draw_ledger_years AS
 SELECT e.creator_id,CAST(substr(e.day,1,4) AS INTEGER) AS year,
   sum(e.cents) AS income,sum(e.cents)*6/100 AS auto_credit
 FROM revenue_events e JOIN revenue r ON r.creator_id=e.creator_id AND r.id=e.id
 WHERE r.dividend=1 GROUP BY e.creator_id,substr(e.day,1,4);

-- A closed year's reserve already includes its public share. Start from
-- today's ledger when upgrading old bills, without changing a single payout.
ALTER TABLE periods ADD COLUMN auto_credit INTEGER NOT NULL DEFAULT 0 CHECK(typeof(auto_credit)='integer');
UPDATE periods AS p SET auto_credit=coalesce((
 SELECT a.auto_credit FROM draw_ledger_years a
 WHERE a.creator_id=p.creator_id AND a.year=p.year),0);

-- Record funds committed at the start of a series. A later refund can reduce
-- the next available balance but cannot invalidate a funded series or backup.
ALTER TABLE draw_rounds ADD COLUMN funding INTEGER
 CHECK(funding IS NULL OR (week=1 AND typeof(funding)='integer' AND funding>=80));
-- 0019 may have moved the next series from Sunday to the following
-- calendar week's Monday. Count only weeks 1–8 of this series.
UPDATE draw_rounds AS r SET funding=(
 SELECT sum(budget) FROM draw_rounds s WHERE s.creator_id=r.creator_id
 AND s.starts BETWEEN r.starts AND r.starts+7*604800
) + coalesce((
 SELECT sum(e.amount) FROM draw_entries e WHERE e.creator_id=r.creator_id AND e.starts<r.starts
),0) WHERE r.week=1;

DROP VIEW draw_pool;
CREATE VIEW draw_pool AS
 WITH amounts AS (
   SELECT c.id AS creator_id,
     coalesce((SELECT sum(p.reserve) FROM periods p WHERE p.creator_id=c.id),0) AS annual,
     coalesce((SELECT sum(a.auto_credit) FROM draw_ledger_years a WHERE a.creator_id=c.id),0)
      -coalesce((SELECT sum(p.auto_credit) FROM periods p WHERE p.creator_id=c.id),0) AS automatic,
     coalesce((SELECT sum(r.budget) FROM draw_rounds r WHERE r.creator_id=c.id AND r.drawn IS NULL),0) AS reserved,
     coalesce((SELECT sum(e.amount) FROM draw_entries e WHERE e.creator_id=c.id AND e.amount>0),0) AS paid
   FROM creators c
 )
 SELECT creator_id,annual,automatic,annual+automatic AS credited,reserved,paid,
   max(0,annual+automatic-reserved-paid) AS available,
   max(0,reserved+paid-annual-automatic) AS shortfall
 FROM amounts;
