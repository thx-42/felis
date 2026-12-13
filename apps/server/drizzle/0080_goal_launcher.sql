ALTER TABLE `thread` ADD `for_goal` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `goal` ADD `launcher_member_id` text;--> statement-breakpoint
UPDATE `thread` SET `for_goal` = true WHERE `id` IN (SELECT `thread_id` FROM `goal` WHERE `thread_id` IS NOT NULL);
