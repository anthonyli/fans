CREATE TABLE revenue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_id TEXT NOT NULL REFERENCES creators(id),
  source TEXT NOT NULL CHECK(source IN ('coffee','ad','platform','commission','tip','product','other')),
  paid_on TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents>0),
  note TEXT NOT NULL DEFAULT '',
  booking_id INTEGER,
  refunded_on TEXT CHECK(refunded_on>=paid_on),
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(creator_id,booking_id),
  CHECK(booking_id IS NULL OR source='coffee')
);
CREATE INDEX revenue_paid ON revenue(creator_id,paid_on,id);
CREATE INDEX revenue_refunded ON revenue(creator_id,refunded_on,id) WHERE refunded_on IS NOT NULL;

-- Keep the receipt in its original period, even when a later refund offsets it.
CREATE VIEW revenue_events AS
  SELECT creator_id,id,source,paid_on AS day,cents FROM revenue
  UNION ALL
  SELECT creator_id,id,source,refunded_on AS day,-cents FROM revenue WHERE refunded_on IS NOT NULL;
