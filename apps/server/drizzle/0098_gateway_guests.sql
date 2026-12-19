CREATE TABLE `gateway_guest` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`agent_member_id` text NOT NULL,
	`code_hash` text,
	`expires_at` integer NOT NULL,
	`external_user_id` text,
	`external_label` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `gateway_connection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gateway_guest_code_hash_unique` ON `gateway_guest` (`code_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `gateway_guest_identity` ON `gateway_guest` (`connection_id`,`external_user_id`);