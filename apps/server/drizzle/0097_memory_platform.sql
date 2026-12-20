ALTER TABLE `memory` ADD `platform` text;--> statement-breakpoint
ALTER TABLE `memory` ADD `platform_only` integer DEFAULT false NOT NULL;