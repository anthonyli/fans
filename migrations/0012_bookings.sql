CREATE TABLE bookings (
  id INTEGER PRIMARY KEY,
  creator_id TEXT NOT NULL DEFAULT 'personal' REFERENCES creators(id) CHECK(creator_id='personal'),
  requested_discount INTEGER NOT NULL DEFAULT 0 CHECK(requested_discount>=0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  mode TEXT NOT NULL CHECK (mode IN ('online','offline')),
  slot TEXT NOT NULL,
  price INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  name TEXT NOT NULL,
  wechat TEXT NOT NULL,
  contact TEXT NOT NULL,
  topic TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled'))
);
-- Both meeting modes share the same host.
CREATE UNIQUE INDEX active_slot ON bookings(slot) WHERE status <> 'cancelled';
CREATE INDEX booking_lookup ON bookings(wechat, slot DESC, id DESC);
CREATE INDEX booking_status_slot ON bookings(status, slot);
