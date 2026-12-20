CREATE TABLE `member_code` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `member_code_hash_index` ON `member_code` (`kind`,`code_hash`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_member` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`user_id` text,
	`agent_id` text,
	`display_name` text,
	`role` text NOT NULL,
	`joined_at` integer,
	`position` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "member_single_identity" CHECK(((`user_id` IS NOT NULL) + (`agent_id` IS NOT NULL)) <= 1 AND (`user_id` IS NOT NULL OR `agent_id` IS NOT NULL OR `display_name` IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_member`("id", "workspace_id", "user_id", "agent_id", "display_name", "role", "joined_at", "position") SELECT "id", "workspace_id", "user_id", "agent_id", NULL, "role", "joined_at", "position" FROM `member`;--> statement-breakpoint
DROP TABLE `member`;--> statement-breakpoint
ALTER TABLE `__new_member` RENAME TO `member`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `member_workspace_user_unique` ON `member` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `member_workspace_agent_unique` ON `member` (`workspace_id`,`agent_id`);--> statement-breakpoint
ALTER TABLE `run` ADD `requester_member_id` text;--> statement-breakpoint
-- Runs already there: the member of the human they worked for, in their workspace.
UPDATE `run` SET `requester_member_id` = (
  SELECT `member`.`id` FROM `member`
  JOIN `thread` ON `thread`.`id` = `run`.`thread_id`
  JOIN `channel` ON `channel`.`id` = `thread`.`channel_id`
  WHERE `member`.`user_id` = `run`.`requester_user_id`
    AND `member`.`workspace_id` = `channel`.`workspace_id`
) WHERE `requester_user_id` IS NOT NULL;
