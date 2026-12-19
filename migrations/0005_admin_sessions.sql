-- A single short-lived browser session per creator. Never export sessions.
CREATE TABLE admin_sessions (
 creator_id TEXT PRIMARY KEY NOT NULL REFERENCES creators(id),
 digest TEXT NOT NULL,
 expires INTEGER NOT NULL
);
