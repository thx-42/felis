ALTER TABLE `goal` ADD `after_goal_id` text REFERENCES goal(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `goal_after` ON `goal` (`after_goal_id`);