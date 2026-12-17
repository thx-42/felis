CREATE TABLE `devtools_blob` (
	`hash` text PRIMARY KEY NOT NULL,
	`body` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `devtools_step` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`first_token_at` integer,
	`ended_at` integer,
	`instructions_hash` text NOT NULL,
	`pieces_hash` text NOT NULL,
	`tools_hash` text NOT NULL,
	`message_hashes` text NOT NULL,
	`response_hashes` text DEFAULT '[]' NOT NULL,
	`reasoning` text,
	`input_tokens` integer,
	`cached_input_tokens` integer,
	`output_tokens` integer,
	`reasoning_tokens` integer,
	`finish_reason` text,
	`error` text,
	FOREIGN KEY (`run_id`) REFERENCES `run`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `devtools_step_thread_index` ON `devtools_step` (`thread_id`,`started_at`);