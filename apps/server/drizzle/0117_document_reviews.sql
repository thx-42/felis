DROP TRIGGER intake_sensor_changed;
--> statement-breakpoint
CREATE TRIGGER intake_sensor_changed AFTER UPDATE OF config_json ON sensor WHEN OLD.config_json->>'$.kind' IS NOT NEW.config_json->>'$.kind'
 OR OLD.config_json->>'$.user' IS NOT NEW.config_json->>'$.user'
 OR OLD.config_json->>'$.host' IS NOT NEW.config_json->>'$.host'
 OR OLD.config_json->>'$.port' IS NOT NEW.config_json->>'$.port'
 OR OLD.config_json->>'$.secure' IS NOT NEW.config_json->>'$.secure'
 OR OLD.config_json->>'$.mailbox' IS NOT NEW.config_json->>'$.mailbox'
 OR OLD.config_json->>'$.google.clientId' IS NOT NEW.config_json->>'$.google.clientId' BEGIN
 UPDATE intake SET config=json_set(config,'$.mail','off','$.sensorId',NULL) WHERE config->>'sensorId'=OLD.id;
 DELETE FROM intake_source WHERE origin='mail:' || OLD.id;
END;
--> statement-breakpoint
ALTER TABLE dossier_history ADD COLUMN decided_by TEXT;
--> statement-breakpoint
DROP TRIGGER dossier_reviewed;
--> statement-breakpoint
CREATE TRIGGER dossier_reviewed AFTER UPDATE ON dossier_event BEGIN
 INSERT INTO dossier_history(library_key,path,id,payload,confirmed,decision,recorded_at,decided_by)
 VALUES(NEW.library_key,NEW.path,NEW.id,NEW.payload,NEW.confirmed,NEW.decision,NEW.decided_at,NEW.decided_by);
END;
