PRAGMA foreign_keys = OFF;--> statement-breakpoint
CREATE TABLE `__new_agent` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`handle` text NOT NULL,
	`file_path` text NOT NULL,
	`owner_user_id` text,
	`retired_at` integer,
	`banner_path` text,
	`answers_others` integer DEFAULT true NOT NULL,
	`works_in` text,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`handle`) REFERENCES `handle`(`handle`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_agent` (`id`, `workspace_id`, `handle`, `file_path`, `owner_user_id`, `retired_at`, `banner_path`, `answers_others`, `works_in`)
SELECT `id`, `workspace_id`, `handle`, `file_path`, `owner_user_id`, `retired_at`, `banner_path`, `answers_others`, `works_in` FROM `agent`;--> statement-breakpoint
DROP TABLE `agent`;--> statement-breakpoint
ALTER TABLE `__new_agent` RENAME TO `agent`;--> statement-breakpoint
CREATE UNIQUE INDEX `agent_handle_unique` ON `agent` (`handle`);--> statement-breakpoint
CREATE TABLE `__new_workspace` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`color` text DEFAULT '#7b93ff' NOT NULL,
	`cat` text,
	`avatar_path` text,
	`locale` text NOT NULL,
	`timezone` text NOT NULL,
	`owner_user_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_workspace` (`id`, `name`, `icon`, `color`, `cat`, `avatar_path`, `locale`, `timezone`, `owner_user_id`, `created_at`)
SELECT `id`, `name`, `icon`, `color`, `cat`, `avatar_path`, `locale`, `timezone`, `owner_user_id`, `created_at` FROM `workspace`;--> statement-breakpoint
DROP TABLE `workspace`;--> statement-breakpoint
ALTER TABLE `__new_workspace` RENAME TO `workspace`;--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_owner_user_id_unique` ON `workspace` (`owner_user_id`);--> statement-breakpoint
CREATE TABLE `__new_memory` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`owner_member_id` text,
	`type` text NOT NULL,
	`confidence` text,
	`pinned` integer DEFAULT false NOT NULL,
	`text` text NOT NULL,
	`about_user_id` text,
	`travels` integer DEFAULT false NOT NULL,
	`author_member_id` text NOT NULL,
	`source_thread_id` text,
	`room_id` text,
	`source_message_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`expires_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`about_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_thread_id`) REFERENCES `thread`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`room_id`) REFERENCES `channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_message_id`) REFERENCES `message`(`id`) ON UPDATE no action ON DELETE set null
);--> statement-breakpoint
INSERT INTO `__new_memory` (`id`, `workspace_id`, `owner_member_id`, `type`, `confidence`, `pinned`, `text`, `about_user_id`, `travels`, `author_member_id`, `source_thread_id`, `room_id`, `source_message_id`, `created_at`, `updated_at`, `expires_at`)
SELECT `id`, `workspace_id`, `owner_member_id`, `type`, `confidence`, `pinned`, `text`, `about_user_id`, `travels`, `author_member_id`, `source_thread_id`, `room_id`, `source_message_id`, `created_at`, `updated_at`, `expires_at` FROM `memory`;--> statement-breakpoint
DROP TABLE `memory`;--> statement-breakpoint
ALTER TABLE `__new_memory` RENAME TO `memory`;--> statement-breakpoint
CREATE INDEX `memory_scope` ON `memory` (`workspace_id`,`owner_member_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `calendar_entry_sensor_starts_index` ON `calendar_entry` (`sensor_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `calendar_entry_workspace_starts_index` ON `calendar_entry` (`workspace_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `event_run_index` ON `event` (`run_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `run_thread_index` ON `run` (`thread_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `thread_channel_index` ON `thread` (`channel_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `project_session_card_index` ON `project_session` (`card_id`);--> statement-breakpoint
PRAGMA foreign_keys = ON;
