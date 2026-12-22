-- A room's attached file is kept as '<message id>#<upload id>': it leaves with its message (D-322).
DROP TRIGGER intake_thread;
--> statement-breakpoint
CREATE TRIGGER intake_thread AFTER UPDATE OF hidden,temporary,channel_id ON thread BEGIN
 DELETE FROM intake_source WHERE origin='room:' || OLD.channel_id AND (external_id IN
 (SELECT id FROM message WHERE thread_id=OLD.id) OR substr(external_id,1,instr(external_id,'#')-1) IN
 (SELECT id FROM message WHERE thread_id=OLD.id));
END;
--> statement-breakpoint
DROP TRIGGER intake_message;
--> statement-breakpoint
CREATE TRIGGER intake_message AFTER DELETE ON message BEGIN
 DELETE FROM intake_source WHERE origin LIKE 'room:%' AND (external_id = OLD.id OR external_id LIKE OLD.id || '#%');
END;
--> statement-breakpoint
DROP TRIGGER intake_edit;
--> statement-breakpoint
CREATE TRIGGER intake_edit AFTER UPDATE OF body_md,hidden ON message BEGIN
 DELETE FROM intake_source WHERE origin LIKE 'room:%' AND (external_id = OLD.id OR external_id LIKE OLD.id || '#%');
END;
--> statement-breakpoint
CREATE TRIGGER intake_upload AFTER DELETE ON upload BEGIN
 DELETE FROM intake_source WHERE origin LIKE 'room:%' AND external_id LIKE '%#' || OLD.id;
END;
