ALTER TABLE `thread` ADD `titled` integer DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE `thread` SET `titled` = 1;