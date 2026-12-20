CREATE TABLE `activity_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`at` integer NOT NULL,
	`agent_member_id` text,
	`for_member_id` text,
	`kind` text NOT NULL,
	`object_type` text NOT NULL,
	`object_id` text NOT NULL,
	`summary_key` text NOT NULL,
	`summary_params` text NOT NULL,
	`before_json` text,
	`after_json` text,
	`allowed_by` text,
	`tool_call_id` text,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `activity_entry_workspace_at_index` ON `activity_entry` (`workspace_id`,`at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_entry_tool_call_index` ON `activity_entry` (`tool_call_id`);--> statement-breakpoint
-- The log is append-only: nothing rewrites a line (a workspace's deletion still removes its own).
CREATE TRIGGER `activity_entry_append_only` BEFORE UPDATE ON `activity_entry`
BEGIN SELECT RAISE(ABORT, 'activity_entry is append-only'); END;
