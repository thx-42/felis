CREATE TABLE `room_grant` (
	`channel_id` text NOT NULL,
	`subject_kind` text NOT NULL,
	`subject_id` text NOT NULL,
	`can_view` integer NOT NULL,
	`can_write` integer NOT NULL,
	`can_upload` integer NOT NULL,
	`can_manage` integer NOT NULL,
	PRIMARY KEY(`channel_id`, `subject_kind`, `subject_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `channel`(`id`) ON UPDATE no action ON DELETE cascade
);
