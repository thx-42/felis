CREATE TABLE `project_sample` (
	`project_id` text NOT NULL,
	`at` integer NOT NULL,
	`cpu_percent` real,
	`memory_bytes` integer,
	`disk_used_bytes` integer,
	PRIMARY KEY(`project_id`, `at`),
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
