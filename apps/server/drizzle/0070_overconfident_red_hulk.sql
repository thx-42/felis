ALTER TABLE `provider` ADD `lent_from_id` text REFERENCES provider(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `provider` ADD `owner_only` integer DEFAULT false NOT NULL;