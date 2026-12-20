CREATE TABLE `follow_up` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`library_key` text NOT NULL,
	`doc_path` text NOT NULL,
	`for_member_id` text NOT NULL,
	`agent_member_id` text NOT NULL,
	`title` text NOT NULL,
	`due_date` text,
	`due_confidence` integer NOT NULL,
	`reply_to` text,
	`reply_confidence` integer NOT NULL,
	`status` text NOT NULL,
	`done_json` text NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`for_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `follow_up_for` ON `follow_up` (`for_member_id`,`status`);