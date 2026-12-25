CREATE TABLE `workspace_ai` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`settings_json` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
