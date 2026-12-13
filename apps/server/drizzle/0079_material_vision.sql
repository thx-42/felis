CREATE TABLE `goal` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`parent_id` text,
	`root_id` text NOT NULL,
	`card_id` text,
	`made_card` integer DEFAULT false NOT NULL,
	`room_id` text,
	`title` text NOT NULL,
	`objective` text NOT NULL,
	`owner_member_id` text NOT NULL,
	`group_id` text,
	`created_by_member_id` text NOT NULL,
	`requester_user_id` text,
	`approved_by` text,
	`status` text NOT NULL,
	`paused` text,
	`error` text,
	`failures` integer DEFAULT 0 NOT NULL,
	`max_turns` integer NOT NULL,
	`turns_used` integer DEFAULT 0 NOT NULL,
	`thread_id` text,
	`run_id` text,
	`due` integer DEFAULT false NOT NULL,
	`news` text DEFAULT '' NOT NULL,
	`report` text,
	`read_message_id` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`ended_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `goal`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`card_id`) REFERENCES `board_card`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`room_id`) REFERENCES `channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`group_id`) REFERENCES `agent_group`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `goal_root` ON `goal` (`root_id`);--> statement-breakpoint
CREATE INDEX `goal_card` ON `goal` (`card_id`);--> statement-breakpoint
CREATE INDEX `goal_thread` ON `goal` (`thread_id`);--> statement-breakpoint
CREATE TABLE `goal_agreement` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`title` text NOT NULL,
	`body_md` text NOT NULL,
	`by_member_id` text NOT NULL,
	`decided` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goal`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goal_agreement_goal` ON `goal_agreement` (`goal_id`);--> statement-breakpoint
CREATE TABLE `goal_agreement_party` (
	`agreement_id` text NOT NULL,
	`member_id` text NOT NULL,
	`accepted` integer NOT NULL,
	PRIMARY KEY(`agreement_id`, `member_id`),
	FOREIGN KEY (`agreement_id`) REFERENCES `goal_agreement`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `goal_criterion` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`text` text NOT NULL,
	`met` integer DEFAULT false NOT NULL,
	`note` text,
	FOREIGN KEY (`goal_id`) REFERENCES `goal`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goal_criterion_goal` ON `goal_criterion` (`goal_id`);--> statement-breakpoint
CREATE TABLE `goal_message` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`author_member_id` text NOT NULL,
	`body_md` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goal`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goal_message_goal` ON `goal_message` (`goal_id`,`id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_event` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`run_id` text,
	`type` text NOT NULL,
	`payload_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "event_type_valid" CHECK("__new_event"."type" IN ('run.started', 'run.text', 'run.waiting', 'run.activity', 'tool.updated', 'computer.updated', 'run.finished', 'run.failed', 'message.created', 'message.deleted', 'goal.changed', 'thread.created'))
);
--> statement-breakpoint
INSERT INTO `__new_event`("seq", "workspace_id", "run_id", "type", "payload_json", "created_at") SELECT "seq", "workspace_id", "run_id", "type", "payload_json", "created_at" FROM `event`;--> statement-breakpoint
DROP TABLE `event`;--> statement-breakpoint
ALTER TABLE `__new_event` RENAME TO `event`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `event_workspace_seq_index` ON `event` (`workspace_id`,`seq`);