CREATE TABLE IF NOT EXISTS `gateway_chat` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`external_chat_id` text NOT NULL,
	`external_thread_id` text DEFAULT '' NOT NULL,
	`channel_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`is_group` integer DEFAULT false NOT NULL,
	`override_agent_member_id` text,
	`last_external_message_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `gateway_connection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`thread_id`) REFERENCES `thread`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`override_agent_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `gateway_chat_external_unique` ON `gateway_chat` (`connection_id`,`external_chat_id`,`external_thread_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `gateway_chat_thread_index` ON `gateway_chat` (`thread_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `gateway_connection` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`network` text NOT NULL,
	`mode` text DEFAULT 'default' NOT NULL,
	`name` text NOT NULL,
	`account_label` text DEFAULT '' NOT NULL,
	`agent_member_id` text,
	`owner_member_id` text,
	`group_policy` text DEFAULT 'mention' NOT NULL,
	`paused` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'disconnected' NOT NULL,
	`last_error` text,
	`config_json` text DEFAULT '{}' NOT NULL,
	`secret_refs_json` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `gateway_connection_workspace_index` ON `gateway_connection` (`workspace_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `gateway_link` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`member_id` text NOT NULL,
	`external_user_id` text NOT NULL,
	`external_label` text DEFAULT '' NOT NULL,
	`linked_at` integer NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `gateway_connection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `gateway_link_connection_external_unique` ON `gateway_link` (`connection_id`,`external_user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `gateway_link_connection_member_unique` ON `gateway_link` (`connection_id`,`member_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `gateway_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`external_chat_id` text NOT NULL,
	`body_text` text NOT NULL,
	`attachments_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	FOREIGN KEY (`connection_id`) REFERENCES `gateway_connection`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `gateway_outbox_connection_status_index` ON `gateway_outbox` (`connection_id`,`status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `gateway_pairing` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`member_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`code_prefix` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `gateway_connection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `gateway_pairing_connection_code_index` ON `gateway_pairing` (`connection_id`,`code_hash`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `gateway_preference` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`connection_id` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`connection_id`) REFERENCES `gateway_connection`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `gateway_session` (
	`thread_id` text PRIMARY KEY NOT NULL,
	`chat_id` text NOT NULL,
	`number` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `thread`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chat_id`) REFERENCES `gateway_chat`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `gateway_session_number` ON `gateway_session` (`chat_id`,`number`);