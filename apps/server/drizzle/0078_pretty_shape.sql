ALTER TABLE `artifact` ADD `room_id` text;--> statement-breakpoint
ALTER TABLE `memory` ADD `room_id` text REFERENCES channel(id) ON DELETE cascade;--> statement-breakpoint
-- What was already made or noted in a closed room goes back to it (D-230).
UPDATE `artifact` SET `room_id` = (
  SELECT `thread`.`channel_id` FROM `thread` WHERE `thread`.`id` = `artifact`.`thread_id`
) WHERE `visibility` = 'workspace' AND `thread_id` IN (
  SELECT `thread`.`id` FROM `thread` INNER JOIN `channel` ON `channel`.`id` = `thread`.`channel_id`
  WHERE `channel`.`kind` = 'room' AND `channel`.`project_id` IS NULL AND (
    `channel`.`restricted` = 1 OR EXISTS (
      SELECT 1 FROM `room_grant` WHERE `room_grant`.`channel_id` = `channel`.`id` AND `room_grant`.`can_view` = 0
    )
  )
);--> statement-breakpoint
UPDATE `memory` SET `room_id` = (
  SELECT `thread`.`channel_id` FROM `thread` WHERE `thread`.`id` = `memory`.`source_thread_id`
) WHERE `about_user_id` IS NULL AND `source_thread_id` IN (
  SELECT `thread`.`id` FROM `thread` INNER JOIN `channel` ON `channel`.`id` = `thread`.`channel_id`
  WHERE `channel`.`kind` = 'room' AND `channel`.`project_id` IS NULL AND (
    `channel`.`restricted` = 1 OR EXISTS (
      SELECT 1 FROM `room_grant` WHERE `room_grant`.`channel_id` = `channel`.`id` AND `room_grant`.`can_view` = 0
    )
  )
);
