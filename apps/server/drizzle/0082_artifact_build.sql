CREATE TABLE `artifact_build` (
	`artifact_id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`script` text,
	`style` text,
	`server` text,
	FOREIGN KEY (`artifact_id`) REFERENCES `artifact`(`id`) ON UPDATE no action ON DELETE cascade
);
