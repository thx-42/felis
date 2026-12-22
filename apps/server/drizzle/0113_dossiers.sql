ALTER TABLE document_text ADD COLUMN fingerprint TEXT;
--> statement-breakpoint
ALTER TABLE document_text ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX document_fingerprint ON document_text(library_key, fingerprint);
--> statement-breakpoint
CREATE TABLE document_lookup (
 library_key TEXT NOT NULL, path TEXT NOT NULL, term TEXT NOT NULL,
 PRIMARY KEY (library_key,term,path),
 FOREIGN KEY (library_key,path) REFERENCES document_entities(library_key,path) ON DELETE CASCADE
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX document_lookup_source ON document_lookup(library_key,path);
--> statement-breakpoint
INSERT OR IGNORE INTO document_lookup
 SELECT d.library_key,d.path,(j.value->>'kind')||':'||(j.value->>'value')
 FROM document_entities d, json_each(d.entities) j
 WHERE j.value->>'kind' NOT IN ('money','date');
--> statement-breakpoint
INSERT OR IGNORE INTO document_lookup
 SELECT d.library_key,d.path,'word:' || substr(j.value->>'value',1,instr((j.value->>'value') || ' ',' ')-1)
 FROM document_entities d, json_each(d.entities) j
 WHERE j.value->>'kind' IN ('reference','company','name');
--> statement-breakpoint
CREATE TABLE dossier_event (
 id TEXT PRIMARY KEY NOT NULL, library_key TEXT NOT NULL, path TEXT NOT NULL,
 payload TEXT NOT NULL, confirmed INTEGER NOT NULL, decision TEXT, decided_by TEXT, decided_at INTEGER, observed_at INTEGER NOT NULL,
 FOREIGN KEY (library_key,path) REFERENCES document_text(library_key,path) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX dossier_source ON dossier_event(library_key,path);
--> statement-breakpoint
CREATE TABLE intake (
 workspace_id TEXT PRIMARY KEY REFERENCES workspace(id) ON DELETE CASCADE,
 config TEXT NOT NULL, enabled_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE intake_source (
 workspace_id TEXT NOT NULL REFERENCES intake(workspace_id) ON DELETE CASCADE,
 origin TEXT NOT NULL, external_id TEXT NOT NULL, path TEXT NOT NULL,
 fingerprint TEXT NOT NULL, label TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY (workspace_id,origin,external_id),
 UNIQUE (workspace_id,path)
);
--> statement-breakpoint
CREATE TRIGGER intake_delete AFTER DELETE ON intake_source BEGIN
 DELETE FROM document_text WHERE library_key = 'feed:' || OLD.workspace_id AND path = OLD.path;
END;
--> statement-breakpoint
CREATE TRIGGER intake_room AFTER UPDATE OF restricted,project_id,kind ON channel
 WHEN NEW.restricted=1 OR NEW.project_id IS NOT NULL OR NEW.kind!='room' BEGIN
 UPDATE intake SET config=json_set(config,'$.roomId',NULL) WHERE config->>'roomId'=NEW.id;
 DELETE FROM intake_source WHERE origin = 'room:' || NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER intake_room_deleted AFTER DELETE ON channel BEGIN
 UPDATE intake SET config=json_set(config,'$.roomId',NULL) WHERE config->>'roomId'=OLD.id;
 DELETE FROM intake_source WHERE origin='room:' || OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER intake_thread AFTER UPDATE OF hidden,temporary,channel_id ON thread BEGIN
 DELETE FROM intake_source WHERE origin='room:' || OLD.channel_id AND external_id IN
 (SELECT id FROM message WHERE thread_id=OLD.id);
END;
--> statement-breakpoint
CREATE TRIGGER intake_message AFTER DELETE ON message BEGIN
 DELETE FROM intake_source WHERE origin LIKE 'room:%' AND external_id = OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER intake_edit AFTER UPDATE OF body_md,hidden ON message BEGIN
 DELETE FROM intake_source WHERE origin LIKE 'room:%' AND external_id = OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER intake_sensor AFTER DELETE ON sensor BEGIN
 UPDATE intake SET config=json_set(config,'$.mail','off','$.sensorId',NULL) WHERE config->>'sensorId'=OLD.id;
 DELETE FROM intake_source WHERE origin = 'mail:' || OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER intake_sensor_changed AFTER UPDATE OF config_json ON sensor WHEN OLD.config_json != NEW.config_json BEGIN
 UPDATE intake SET config=json_set(config,'$.mail','off','$.sensorId',NULL) WHERE config->>'sensorId'=OLD.id;
 DELETE FROM intake_source WHERE origin='mail:' || OLD.id;
END;
--> statement-breakpoint
CREATE TABLE reading_part (
 library_key TEXT NOT NULL, path TEXT NOT NULL, part INTEGER NOT NULL,
 digest TEXT NOT NULL, outcome TEXT NOT NULL,
 PRIMARY KEY (library_key,path,part),
 FOREIGN KEY (library_key,path) REFERENCES document_text(library_key,path) ON DELETE CASCADE
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE dossier_history (
 seq INTEGER PRIMARY KEY, library_key TEXT NOT NULL, path TEXT NOT NULL, id TEXT NOT NULL,
 payload TEXT NOT NULL, confirmed INTEGER NOT NULL, decision TEXT, recorded_at INTEGER NOT NULL,
 FOREIGN KEY (library_key,path) REFERENCES document_text(library_key,path) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX dossier_history_time ON dossier_history(library_key,recorded_at);
--> statement-breakpoint
CREATE TRIGGER dossier_added AFTER INSERT ON dossier_event BEGIN
 INSERT INTO dossier_history(library_key,path,id,payload,confirmed,decision,recorded_at)
 VALUES(NEW.library_key,NEW.path,NEW.id,NEW.payload,NEW.confirmed,NEW.decision,NEW.observed_at);
END;
--> statement-breakpoint
CREATE TRIGGER dossier_reviewed AFTER UPDATE ON dossier_event BEGIN
 INSERT INTO dossier_history(library_key,path,id,payload,confirmed,decision,recorded_at)
 VALUES(NEW.library_key,NEW.path,NEW.id,NEW.payload,NEW.confirmed,NEW.decision,NEW.decided_at);
END;
--> statement-breakpoint
CREATE TRIGGER dossier_retired AFTER DELETE ON dossier_event
 WHEN EXISTS(SELECT 1 FROM document_text WHERE library_key=OLD.library_key AND path=OLD.path) BEGIN
 INSERT INTO dossier_history(library_key,path,id,payload,confirmed,decision,recorded_at)
 VALUES(OLD.library_key,OLD.path,OLD.id,'{}',0,'reject',CAST(unixepoch('subsec')*1000 AS INTEGER));
END;
