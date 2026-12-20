CREATE TABLE `document_text` (
	`library_key` text NOT NULL,
	`path` text NOT NULL,
	`status` text NOT NULL,
	`text` text,
	`method` text,
	`pages` integer DEFAULT 0 NOT NULL,
	`added_at` integer NOT NULL,
	`read_at` integer,
	PRIMARY KEY(`library_key`, `path`)
);
--> statement-breakpoint
CREATE INDEX `document_text_status` ON `document_text` (`status`);