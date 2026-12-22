CREATE TABLE intake_backfill (
 workspace_id TEXT PRIMARY KEY NOT NULL, sensor_id TEXT NOT NULL, since TEXT NOT NULL,
 cursor TEXT, seen INTEGER NOT NULL DEFAULT 0, done_at INTEGER,
 FOREIGN KEY (workspace_id) REFERENCES intake(workspace_id) ON DELETE CASCADE
);
