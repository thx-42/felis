CREATE TABLE dossier_alert (
 member_id TEXT NOT NULL, alert_key TEXT NOT NULL, sent_at INTEGER NOT NULL,
 PRIMARY KEY (member_id, alert_key),
 FOREIGN KEY (member_id) REFERENCES member(id) ON DELETE CASCADE
) WITHOUT ROWID;
