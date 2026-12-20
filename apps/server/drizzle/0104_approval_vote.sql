CREATE TABLE `approval_vote` (
	`tool_call_id` text NOT NULL,
	`member_id` text NOT NULL,
	`decision` text NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`tool_call_id`, `member_id`),
	FOREIGN KEY (`tool_call_id`) REFERENCES `tool_call`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
