CREATE TABLE `card_entities` (
	`card_id` text PRIMARY KEY NOT NULL,
	`entities` text NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `card`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `document_entities` (
	`library_key` text NOT NULL,
	`path` text NOT NULL,
	`entities` text NOT NULL,
	PRIMARY KEY(`library_key`, `path`),
	FOREIGN KEY (`library_key`,`path`) REFERENCES `document_text`(`library_key`,`path`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `document_relation` (
	`id` text PRIMARY KEY NOT NULL,
	`library_key` text NOT NULL,
	`path` text NOT NULL,
	`fact_id` text,
	`question_id` text,
	FOREIGN KEY (`fact_id`) REFERENCES `card_fact`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `person_question`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`library_key`,`path`) REFERENCES `document_text`(`library_key`,`path`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE TRIGGER card_entities_insert AFTER INSERT ON card_fact BEGIN
 DELETE FROM card_entities WHERE card_id = NEW.card_id;
END;
--> statement-breakpoint
CREATE TRIGGER card_entities_update AFTER UPDATE ON card_fact BEGIN
 DELETE FROM card_entities WHERE card_id IN (OLD.card_id, NEW.card_id);
END;
--> statement-breakpoint
CREATE TRIGGER card_entities_delete AFTER DELETE ON card_fact BEGIN
 DELETE FROM card_entities WHERE card_id = OLD.card_id;
END;
--> statement-breakpoint
CREATE TRIGGER card_entities_rename AFTER UPDATE OF name, kind ON card BEGIN
 DELETE FROM card_entities WHERE card_id = NEW.id;
END;
