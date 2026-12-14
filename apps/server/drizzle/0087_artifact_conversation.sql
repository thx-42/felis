ALTER TABLE `artifact` ADD `chat_thread_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `artifact_chat_thread_unique` ON `artifact` (`chat_thread_id`);--> statement-breakpoint
-- Une conversation ouverte pour créer un artefact devient celle du premier qui y est né (D-245).
UPDATE `artifact` SET `chat_thread_id` = `thread_id` WHERE `id` IN (
  SELECT min(`a`.`id`) FROM `artifact` `a`
  INNER JOIN `thread` `t` ON `t`.`id` = `a`.`thread_id`
  WHERE `t`.`for_artifact` = 1
  GROUP BY `a`.`thread_id`
);
