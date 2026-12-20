ALTER TABLE `thread` ADD `summarized_at` integer;--> statement-breakpoint
ALTER TABLE `thread` ADD `summarized_through` text;--> statement-breakpoint
-- Older summaries have no reliable date. Count only messages added after upgrade.
UPDATE thread SET summarized_through = (
  SELECT max(id) FROM message WHERE thread_id = thread.id
) WHERE summary IS NOT NULL;
