CREATE TABLE `role_member` (
	`role_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`role_id`, `member_id`),
	FOREIGN KEY (`role_id`) REFERENCES `agent_group`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `role_member_member` ON `role_member` (`member_id`);--> statement-breakpoint
CREATE TABLE `channel_role` (
	`channel_id` text NOT NULL,
	`role_id` text NOT NULL,
	PRIMARY KEY(`channel_id`, `role_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`role_id`) REFERENCES `agent_group`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `agent_group` ADD `is_team` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `locked` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `manages_workspace` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `manages_agents` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `manages_roles` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `manages_rooms` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `chief_creates` text DEFAULT 'no' NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `chief_updates` text DEFAULT 'no' NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_group` ADD `chief_deletes` text DEFAULT 'no' NOT NULL;--> statement-breakpoint
-- Seeing a room now has one place: who is let in. Whoever a rule let see a room
-- or kept out of it keeps exactly that, as the room's list of people.
CREATE TABLE `__room_viewer` AS
SELECT c.`id` AS `channel_id`, m.`id` AS `member_id`
FROM `channel` c
JOIN `member` m ON m.`workspace_id` = c.`workspace_id`
LEFT JOIN `org_place` p ON p.`member_id` = m.`id`
WHERE c.`kind` = 'room' AND c.`project_id` IS NULL
  AND EXISTS (SELECT 1 FROM `room_grant` g WHERE g.`channel_id` = c.`id` AND (c.`restricted` = 1 OR g.`can_view` = 0))
  AND COALESCE(
    (SELECT max(g.`can_view`) FROM `room_grant` g WHERE g.`channel_id` = c.`id` AND g.`subject_kind` = 'member' AND g.`subject_id` = m.`id`),
    (SELECT max(g.`can_view`) FROM `room_grant` g WHERE g.`channel_id` = c.`id` AND g.`subject_kind` = 'group' AND g.`subject_id` = p.`group_id`),
    (SELECT max(g.`can_view`) FROM `room_grant` g WHERE g.`channel_id` = c.`id` AND g.`subject_kind` = 'role' AND g.`subject_id` = m.`role`),
    CASE WHEN c.`restricted` = 0 THEN 1 ELSE EXISTS (SELECT 1 FROM `channel_member` l WHERE l.`channel_id` = c.`id` AND l.`member_id` = m.`id`) END
  ) = 1;--> statement-breakpoint
UPDATE `channel` SET `restricted` = 1 WHERE `kind` = 'room' AND `project_id` IS NULL AND `id` IN (SELECT `channel_id` FROM `room_grant` WHERE `can_view` = 0);--> statement-breakpoint
DELETE FROM `channel_member` WHERE `channel_id` IN (SELECT c.`id` FROM `channel` c JOIN `room_grant` g ON g.`channel_id` = c.`id` WHERE c.`restricted` = 1 AND c.`kind` = 'room' AND c.`project_id` IS NULL);--> statement-breakpoint
INSERT INTO `channel_member` (`channel_id`, `member_id`) SELECT `channel_id`, `member_id` FROM `__room_viewer`;--> statement-breakpoint
DROP TABLE `__room_viewer`;--> statement-breakpoint
UPDATE `room_grant` SET `can_write` = 0, `can_upload` = 0, `can_manage` = 0 WHERE `can_view` = 0;--> statement-breakpoint
DELETE FROM `room_grant` WHERE `subject_kind` = 'role' AND `subject_id` = 'owner';--> statement-breakpoint
ALTER TABLE `room_grant` DROP COLUMN `can_view`;