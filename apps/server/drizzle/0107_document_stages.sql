ALTER TABLE `document_text` ADD `stage` text DEFAULT 'queued' NOT NULL;--> statement-breakpoint
ALTER TABLE `document_text` ADD `problem` text;--> statement-breakpoint
UPDATE `document_text` SET `stage` = CASE `status` WHEN 'read' THEN 'done' WHEN 'failed' THEN 'failed' ELSE 'queued' END;
