CREATE TABLE `workflow_chat` (
	`workflow_id` text NOT NULL,
	`member_id` text NOT NULL,
	`thread_id` text NOT NULL,
	PRIMARY KEY(`workflow_id`, `member_id`),
	FOREIGN KEY (`workflow_id`) REFERENCES `workflow`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`thread_id`) REFERENCES `thread`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_chat_thread_id_unique` ON `workflow_chat` (`thread_id`);