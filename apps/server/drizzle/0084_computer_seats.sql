CREATE TABLE `agent_seat` (
	`id` text PRIMARY KEY NOT NULL,
	`computer_id` text NOT NULL,
	`member_id` text,
	`number` integer NOT NULL,
	`name` text NOT NULL,
	`inherits` integer NOT NULL,
	`asleep_at` integer,
	`last_used_at` integer NOT NULL,
	FOREIGN KEY (`computer_id`) REFERENCES `computer`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_seat_number` ON `agent_seat` (`computer_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_seat_member` ON `agent_seat` (`computer_id`,`member_id`);--> statement-breakpoint
CREATE TABLE `computer_usage` (
	`member_id` text NOT NULL,
	`day` text NOT NULL,
	`active_ms` integer NOT NULL,
	`browser_ms` integer NOT NULL,
	`awake_ms` integer NOT NULL,
	`cpu_ms` integer NOT NULL,
	`memory_mb_seconds` integer NOT NULL,
	PRIMARY KEY(`member_id`, `day`),
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `computer` ADD `memory_mb` integer DEFAULT 2048 NOT NULL;--> statement-breakpoint
ALTER TABLE `computer` ADD `sleep_after_minutes` integer DEFAULT 15;--> statement-breakpoint
ALTER TABLE `computer` ADD `asleep_at` integer;--> statement-breakpoint
ALTER TABLE `computer` ADD `seats_pending` integer DEFAULT true NOT NULL;