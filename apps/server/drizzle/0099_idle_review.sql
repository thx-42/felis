CREATE TABLE `idle_review_state` (
	`agent_member_id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`last_reviewed_at` integer,
	`last_resumed_thread_id` text,
	`last_resumed_at` integer,
	`offered_at` integer,
	`offers_stopped_at` integer,
	FOREIGN KEY (`agent_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idle_review_state_workspace` ON `idle_review_state` (`workspace_id`);--> statement-breakpoint
ALTER TABLE `thread` ADD `digest_json` text;--> statement-breakpoint
ALTER TABLE `thread` ADD `digested_message_id` text;--> statement-breakpoint
ALTER TABLE `thread` ADD `digested_at` integer;