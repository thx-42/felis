ALTER TABLE `agent` ADD `answers_others` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `run` ADD `requester_user_id` text;